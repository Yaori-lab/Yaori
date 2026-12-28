"""BGE-M3 sparse server for Yaori (v0.8.15.147).

Answers the API of docs/*/SPARSE-EMBEDDING-API.md: POST /embed_sparse with {"model": ..., "input": [texts]} gives
{"model": ..., "data": [{"index": i, "weights": {"<token id>": weight}}]}, the lexical weights of BGE-M3 (FlagEmbedding's
BGEM3FlagModel, return_sparse=True). GET /health answers {"status": "ok", "model": ...} once the model is loaded.
v0.8.19.191 (two keys from one computation): a request with "dense": true is also given each text's dense vector, made by
the same computation as its weights (return_dense=True; BGE-M3's [CLS] vector, of unit length): each row is then
{"index": i, "weights": {...}, "dense": [...]}. Without it, only the weights are made, as before. ColBERT is never made.

setup-bge-m3-sparse (setup/setup-bge-m3-sparse.js of the former LocalServers ZIP) installs it with its own Python environment and starts it; it can
also be run by hand:
    python bge-m3-sparse-server.py [--host 127.0.0.1] [--port 8090] [--model BAAI/bge-m3] [--log FILE] [--pid FILE]
    python bge-m3-sparse-server.py --prefetch     downloads the model (Hugging Face) and ends
When the environment variable BGE_M3_SPARSE_API_KEY is set (or --key-file names a file holding the key), POST
/embed_sparse needs "Authorization: Bearer <it>" (Yaori sends it when the model's apiKeyEnv names a variable holding
the same key).
v0.8.15.149 (SEC148-01 and 4.3 / 4.4 of the security review of v0.8.15.148): connections are served by threads (up to
MAX_CONNECTIONS at once; more get 503), each must send its whole request within REQUEST_SECONDS (a connection that sends
nothing, or half a body, no longer stops every other request), and the model computes one request at a time (a lock), so
one model still uses the GPU's memory. A request from a browser (an Origin header) is refused; without a key, the Host
must be an IP address or localhost (no DNS rebinding); a POST must be application/json. Plain Python 3.10+; English text.
v0.8.15.150 / v0.8.15.156: a request waits for the model MODEL_WAIT_SECONDS at most, looking at its client every
MODEL_POLL_SECONDS; one whose client is gone (its connection reset, or closed: told from a client that only ended its
sending by the probe of Handler.client_gone) is not computed and frees its slot at once.
"""
import argparse
import hmac
import ipaddress
import json
import math
import os
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_INPUTS = 64
MAX_LENGTH = 8192  # BGE-M3 reads up to 8192 tokens; Yaori's queries reach about 6000 characters.
SMALLEST_FLOAT32 = 1.5e-45  # Yaori keeps weights as float32: a weight below this would become 0 there.
LOG_LIMIT_BYTES = 1024 * 1024
MAX_CONNECTIONS = 16  # connections served at once; more are answered 503 at once
REQUEST_SECONDS = 30  # the whole request (line, headers, body) must arrive within this
READ_SECONDS = 10     # and no single read may wait longer
MODEL_WAIT_SECONDS = 300  # v0.8.15.150: a request waits this long for the model at most (the Character gives up after 5 minutes too)
MODEL_POLL_SECONDS = 0.5  # v0.8.15.156 (E151-02): while it waits, its client is looked at this often (one that is gone frees its slot)
PEER_PROBE_SECONDS = 0.25  # v0.8.15.156 (SA151-01): the time a closed client's reset may take to arrive after the probe
STATUS_LINE_START = b"HTTP/1.0 "  # the start of every answer (the protocol_version of Handler and a space): the probe of SA151-01


def peer_state(connection):
    """v0.8.15.150 (E149-02) / v0.8.15.156 (SA151-01): what a look at the connection without reading says of the client:
    "open" (nothing to read yet, or more bytes), "ended" (its sending has ended: it closed, or shut only its sending side
    and still reads), or "gone" (an error: the connection was reset, the client cannot take an answer). A read of a reset
    connection still says "ended", so an empty send (nothing leaves) asks for the error first."""
    try:
        connection.send(b"")
        connection.setblocking(False)
        try:
            return "ended" if connection.recv(1, socket.MSG_PEEK) == b"" else "open"
        finally:
            connection.setblocking(True)
            connection.settimeout(READ_SECONDS)
    except BlockingIOError:
        return "open"
    except OSError:
        return "gone"


def host_is_address(host):
    """The Host header names an IP address or localhost (with or without a port): not a name DNS could rebind."""
    host = (host or "").strip()
    if host.startswith("["):
        name = host[1:host.find("]")] if "]" in host else ""
    else:
        name = host.rsplit(":", 1)[0] if host.count(":") == 1 else host
    if name.lower() == "localhost":
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


def import_torch():
    """torch; v0.8.15.151: on Windows a DLL of PyTorch that cannot start (WinError 1114 on c10.dll: the Microsoft Visual C++
    runtime is older than PyTorch needs) ends the start with what to do instead of a traceback."""
    try:
        import torch
    except OSError as error:
        if out_of_memory(error):
            raise  # memory, not the runtime: --prefetch says it as memory
        if os.name == "nt":
            raise SystemExit("ERROR: PyTorch could not be loaded (%s). Install the latest Microsoft Visual C++ Redistributable "
                             "(https://aka.ms/vc14/vc_redist.x64.exe), then run setup-bge-m3-sparse again." % error)
        raise
    return torch


PREFETCH_NO_MEMORY = 3  # the exit code of --prefetch when the model did not fit in memory (setup-bge-m3-sparse.js says so)


def out_of_memory(error):
    """Whether `error` says that memory ran out: MemoryError, torch's CUDA out-of-memory error, Windows' error 1455, or a RuntimeError of PyTorch's allocators (memory, with alloc… or out of)."""
    if isinstance(error, MemoryError) or type(error).__name__ == "OutOfMemoryError":
        return True
    if isinstance(error, OSError) and (getattr(error, "winerror", None) == 1455 or "os error 1455" in str(error).lower()):  # Windows: the paging file is too small
        return True
    text = str(error).lower()
    return isinstance(error, RuntimeError) and "memory" in text and ("alloc" in text or "out of" in text)


def load_model(name):
    """BGEM3FlagModel of `name`; half precision only on a CUDA GPU (it is slow or unsupported on a CPU)."""
    torch = import_torch()
    from FlagEmbedding import BGEM3FlagModel
    return BGEM3FlagModel(name, use_fp16=bool(torch.cuda.is_available()))


def sparse_weights(model, texts, dense=False):
    """The lexical weights of each text as {"<token id>": weight}, only finite positive weights a float32 keeps;
    v0.8.19.191: with `dense`, each text's dense vector too, from the same computation."""
    out = model.encode(texts, max_length=MAX_LENGTH, return_dense=dense, return_sparse=True, return_colbert_vecs=False)
    result = []
    for index, weights in enumerate(out["lexical_weights"]):
        kept = {}
        for token, weight in weights.items():
            value = float(weight)
            if math.isfinite(value) and SMALLEST_FLOAT32 <= value <= 3.4e38:
                kept[str(int(token))] = value
        result.append({"index": index, "weights": kept})
    if dense:
        for row, vector in zip(result, out["dense_vecs"]):
            row["dense"] = dense_vector(vector)
    return result


def dense_vector(vector):
    """v0.8.19.191: a dense vector as a list of floats (a value a float32 cannot keep is an error of the model)."""
    values = [float(value) for value in vector]
    if not values or not all(math.isfinite(value) and abs(value) <= 3.4e38 for value in values):
        raise ValueError("the model made a dense vector that is empty or not finite")
    return values


def wants_dense(body):
    """v0.8.19.191: whether the request asks for the dense vectors too ("dense": true; absent or false: no)."""
    dense = body.get("dense", False)
    if not isinstance(dense, bool):
        raise ValueError("dense must be true or false")
    return dense


def check_input(body):
    """The texts of a request, or a ValueError saying what is wrong."""
    if not isinstance(body, dict):
        raise ValueError("the body must be a JSON object")
    texts = body.get("input")
    if not isinstance(texts, list) or not 1 <= len(texts) <= MAX_INPUTS:
        raise ValueError("input must be an array of 1 to %d texts" % MAX_INPUTS)
    if not all(isinstance(text, str) and text.strip() for text in texts):
        raise ValueError("every input must be a text that is not empty")
    return texts


class Log:
    """Lines with the time, appended to a file (kept under 1 MB: the old one becomes .1) or written to stderr."""

    def __init__(self, path):
        self.path = path

    def write(self, text):
        line = time.strftime("%Y-%m-%d %H:%M:%S") + " " + text + "\n"
        if not self.path:
            sys.stderr.write(line)
            return
        try:
            if os.path.exists(self.path) and os.path.getsize(self.path) > LOG_LIMIT_BYTES:
                os.replace(self.path, self.path + ".1")
            with open(self.path, "a", encoding="utf-8") as file:
                file.write(line)
        except OSError:
            # the log itself cannot be written (a full disk, a locked file): there is nowhere else to say it; the server goes on
            pass


class ModelSlot:
    """v0.8.22.95 (T81: while the model loaded, nothing listened, and a check from the LAN timed out as if the server had not
    started): the model once it is loaded (None while it loads). The server listens first and loads the model behind."""
    def __init__(self, model=None):
        self.model = model


LOADING = {"error": "the model is loading; try again in a while", "loading": True}


def make_handler(slot, model_id, api_key, log, max_connections=MAX_CONNECTIONS, request_seconds=REQUEST_SECONDS, model_wait_seconds=MODEL_WAIT_SECONDS):
    """The handler of the server; `slot` holds the model (v0.8.22.95: a ModelSlot, empty while the model loads)."""
    slots = threading.BoundedSemaphore(max_connections)
    model_lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        server_version = "AkaneChatBgeM3Sparse/1"
        timeout = READ_SECONDS  # each read of the connection (StreamRequestHandler sets it on the socket)
        probe_at = None  # v0.8.15.156: when STATUS_LINE_START was sent to this client (None: not sent)
        probe_sent = False  # and whether the answer's status line still has to leave it out

        def client_gone(self, settle=False):
            """v0.8.15.156 (SA151-01 of the static analysis of v0.8.15.151): True when the client cannot take an answer any
            more. Until 151 a client whose sending had ended counted as gone and got no answer; but a client that sends its
            whole request and then shuts only its sending side (shutdown(SHUT_WR); some HTTP clients and relays do) reads
            the same as one that closed. So when the sending has ended, the start of the status line, the same for every
            answer, is sent once as a probe: a closed client's system answers it with a reset, which the next look reads as
            an error ("gone"); a client that still reads takes it as the start of its answer (send_response_only leaves it
            out then). With `settle`, the look waits up to PEER_PROBE_SECONDS after the probe for that reset."""
            while True:
                state = peer_state(self.connection)
                if state == "gone":
                    return True
                if state == "open":
                    return False
                if self.probe_at is None:
                    if self.request_version == "HTTP/0.9":  # no status line in its answer: nothing to probe with
                        return False
                    try:
                        self.connection.sendall(STATUS_LINE_START)
                    except OSError:
                        return True
                    self.probe_at = time.monotonic()
                    self.probe_sent = True
                if not settle or time.monotonic() - self.probe_at >= PEER_PROBE_SECONDS:
                    return False
                time.sleep(0.05)

        def send_response_only(self, code, message=None):
            super().send_response_only(code, message)
            if self.probe_sent and self._headers_buffer and self._headers_buffer[-1].startswith(STATUS_LINE_START):
                self._headers_buffer[-1] = self._headers_buffer[-1][len(STATUS_LINE_START):]  # the probe was its start
                self.probe_sent = False

        def handle(self):
            if not slots.acquire(blocking=False):
                try:
                    self.connection.sendall(b"HTTP/1.0 503 Service Unavailable\r\nContent-Type: application/json\r\nContent-Length: 30\r\nConnection: close\r\n\r\n{\"error\": \"too many requests\"}")
                except OSError:
                    # the client has gone already: there is no one to refuse
                    pass
                return
            # The whole request must arrive in time: the connection is shut when it has not (cancelled once it is read).
            self.deadline = threading.Timer(request_seconds, self.expire)
            self.deadline.daemon = True
            self.deadline.start()
            try:
                super().handle()
            except (TimeoutError, OSError):
                # the request did not arrive in time (the deadline shut the connection) or the client went: no answer to give
                pass
            finally:
                self.deadline.cancel()
                slots.release()

        def expire(self):
            try:
                self.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                # the connection is closed already
                pass

        def refused(self):
            """A browser's request, a name for the Host without a key, or a POST that is not JSON: answered and True."""
            if self.headers.get("Origin"):
                self.answer(403, {"error": "requests from a browser are not accepted"})
                return True
            if not api_key and not host_is_address(self.headers.get("Host", "")):
                self.answer(403, {"error": "the Host must be an IP address or localhost (or the server needs a key)"})
                return True
            return False

        def log_message(self, format, *args):  # noqa: A002 - the name BaseHTTPRequestHandler uses
            pass  # no line per request; failures are logged below

        def answer(self, status, payload):
            data = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self.deadline.cancel()
            if self.refused():
                return
            if self.path.rstrip("/") == "/health":
                # v0.8.22.95 (T81): while the model loads, 503 and "loading" (started, not ready)
                self.answer(200, {"status": "ok", "model": model_id}) if slot.model is not None else self.answer(503, {"status": "loading", "model": model_id, **LOADING})
            else:
                self.answer(404, {"error": "not found"})

        def do_POST(self):
            if self.refused():
                return
            if self.path.rstrip("/") != "/embed_sparse":
                self.answer(404, {"error": "not found"})
                return
            if slot.model is None:  # v0.8.22.95 (T81)
                self.answer(503, LOADING)
                return
            raw = self.request_body()
            if raw is None:
                return
            self.deadline.cancel()
            try:
                body = json.loads(raw.decode("utf-8"))
                texts = check_input(body)
                dense = wants_dense(body)  # v0.8.19.191
            except (ValueError, UnicodeDecodeError) as error:
                self.answer(400, {"error": str(error)})
                return
            self.embed(body, texts, dense)

        def request_body(self):
            """v0.8.22.95 (R24: do_POST, 19, by its parts): the request's body once its type, its key and its length are right;
            None when it was answered (or its connection ended)."""
            if not self.headers.get("Content-Type", "").lower().startswith("application/json"):
                self.answer(415, {"error": "the body must be application/json"})
                return None
            if api_key:
                given = self.headers.get("Authorization", "")
                if not hmac.compare_digest(given.encode("utf-8"), ("Bearer " + api_key).encode("utf-8")):
                    self.answer(401, {"error": "a valid Authorization: Bearer key is needed"})
                    return None
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self.answer(411, {"error": "Content-Length is needed"})
                return None
            # v0.8.23.3 (T102; CLAUDE.md "no limit on sizes"): a body of any length (it was refused past 16 MB)
            if length < 0:
                self.answer(400, {"error": "Content-Length must not be negative"})
                return None
            try:
                raw = self.rfile.read(length)
            except (TimeoutError, OSError):
                self.close_connection = True
                return None
            if len(raw) < length:  # the connection ended (or was shut at the deadline) before the whole body came
                self.close_connection = True
                return None
            return raw

        def embed(self, body, texts, dense):
            """v0.8.22.95 (R24: out of do_POST): the weights computed when the model is free, and answered."""
            # v0.8.15.150 (E149-02 of the efficiency review of v0.8.15.149.1): a request does not wait for the model without
            # end (503 after model_wait_seconds), and one whose client has gone while it waited is not computed (until
            # 149.1 it was, delaying the next ones).
            # v0.8.15.156 (E151-02 of the efficiency review of v0.8.15.151): it waits in steps of MODEL_POLL_SECONDS and
            # looks at its client between them, so a client that has gone frees its connection slot then, not when the
            # model is free or the wait ends (until 151 such a request held its slot, its thread and its body that long).
            end = time.monotonic() + model_wait_seconds
            while not model_lock.acquire(timeout=max(0.0, min(MODEL_POLL_SECONDS, end - time.monotonic()))):
                if time.monotonic() >= end:
                    self.answer(503, {"error": "the model is busy; try again"})
                    return
                if self.client_gone():
                    self.close_connection = True
                    return
            try:
                if self.client_gone(settle=True):
                    self.close_connection = True
                    return
                data = sparse_weights(slot.model, texts, dense)
            except Exception as error:  # the model failed (out of memory and the like): said, the server goes on
                log.write("ERROR: the model failed: %s" % error)
                self.answer(500, {"error": "the model failed: %s" % error})
                return
            finally:
                model_lock.release()
            self.answer(200, {"model": body.get("model", model_id) if isinstance(body.get("model"), str) else model_id, "data": data})

    return Handler


class KeyFileError(Exception):
    """v0.8.15.150: the key file named by --key-file cannot give a key."""


def read_key(key_file):
    """The key: BGE_M3_SPARSE_API_KEY, else the first line of --key-file (v0.8.15.149: a start at sign-in has no shell's variables).

    v0.8.15.150 (SA1491-02 / SEC149-01 of the reviews of v0.8.15.149.1): a key file that is named but cannot be read, or
    whose first line is empty, is an error (KeyFileError): the server does not start. Until 149.1 it started without a key.
    """
    key = os.environ.get("BGE_M3_SPARSE_API_KEY", "").strip()
    if key or not key_file:
        return key
    try:
        with open(key_file, "r", encoding="utf-8") as file:
            key = file.readline().strip()
    except OSError as error:
        raise KeyFileError("the key file %s could not be read (%s); the server does not start without its key" % (key_file, error))
    if not key:
        raise KeyFileError("the key file %s has no key on its first line; the server does not start without its key" % key_file)
    return key


def main(argv=None):
    parser = argparse.ArgumentParser(description="BGE-M3 sparse server for Yaori")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--model", default="BAAI/bge-m3")
    parser.add_argument("--log", default="")
    parser.add_argument("--pid", default="")
    parser.add_argument("--key-file", default="", help="a file holding the key (used when BGE_M3_SPARSE_API_KEY is not set)")
    parser.add_argument("--prefetch", action="store_true", help="download the model and end")
    options = parser.parse_args(argv)
    log = Log(options.log)
    if options.prefetch:
        try:
            model = load_model(options.model)
            sparse_weights(model, ["Yaori sparse check"])
        except Exception as error:  # a memory error is said as one (it was said as a download that failed), anything else is raised
            if not out_of_memory(error):
                raise
            sys.stderr.write("ERROR: the model did not fit in memory: " + (str(error).strip().splitlines() or [type(error).__name__])[-1] + "\n")
            return PREFETCH_NO_MEMORY
        print("The model is ready: " + options.model)
        return 0
    try:
        api_key = read_key(options.key_file)  # before the model loads: a broken key file stops the start at once
    except KeyFileError as error:
        log.write("ERROR: " + str(error))
        sys.stderr.write("ERROR: " + str(error) + "\n")
        return 2
    if options.pid:
        with open(options.pid, "w", encoding="ascii") as file:
            file.write(str(os.getpid()))
    log.write("starting: model=%s host=%s port=%d" % (options.model, options.host, options.port))
    slot = ModelSlot()
    try:
        server = ThreadingHTTPServer((options.host, options.port), make_handler(slot, "bge-m3", api_key, log))
        server.daemon_threads = True
    except Exception as error:
        log.write("ERROR: could not start: %s" % error)
        raise
    # v0.8.22.95 (T81): it listens first (answering "loading"), and loads the model behind; a model that cannot be loaded
    # ends the server, as before, with the error in its log
    failed = []
    def load():
        try:
            slot.model = load_model(options.model)
            log.write("the model is loaded: " + options.model)
        except BaseException as error:  # noqa: BLE001 - SystemExit of import_torch too: the server ends with it
            log.write("ERROR: could not start: %s" % error)
            failed.append(error)
            server.shutdown()
    threading.Thread(target=load, daemon=True).start()
    log.write("listening on http://%s:%d (the model loads)" % (options.host, options.port))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        # Ctrl+C in its window: the server stops as asked
        pass
    finally:
        server.server_close()
        log.write("stopped")
    if failed:
        raise failed[0]
    return 0


if __name__ == "__main__":
    sys.exit(main())
