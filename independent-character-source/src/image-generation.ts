/**
 * v0.8.15.171: a Character draws a picture with an image-generation model (models.json
 * imageModels; its card's imageModel) when its utterance holds `[[image name.png generate]]` with a prompt
 * (image-edit.ts). This module asks the model and gives back a PNG; nothing else (no retries across models: an image
 * model has no fallback).
 * v0.8.15.174 (every available model selectable, xAI among them; the model names checked against the
 * providers' documentation on 2026-11-07):
 *   - openai: POST {baseUrl}/images/generations (the Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`;
 *     GPT image models always answer base64; `response_format` is a legacy field of the retired DALL·E models and is not sent);
 *   - google: POST https://generativelanguage.googleapis.com/v1beta/interactions (the Interactions API the Gemini image
 *     models are documented with: `model`, `input` text, `response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio,
 *     image_size }`; the picture is the last `image` block of the `model_output` step, or `output_image`; v0.8.17.6: the API accepts
 *     only "image/jpeg" there (it answers HTTP 400 to "image/png"), and the JPEG is written again as PNG like Grok Imagine's);
 *   - xai: POST {baseUrl}/images/generations (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution`, `response_format: "b64_json"`;
 *     Grok Imagine answers JPEG, which jpeg-image.ts decodes and png-image.ts writes again as PNG);
 *   - meta: T152 (Muse Image 2, checked against Meta's documentation on 2026-12-17): OpenAI's shape at https://api.meta.ai/v1
 *     (`model`, `prompt`, `n: 1`, `size` "WxH" of which the aspect ratio is used, `output_format: "png"`; the answer is `data[].b64_json`);
 *   - T155: an entry's `moderation` ("auto" / "low", models-file.ts) is sent as it is in the Images API's request (generations and
 *     edits) of OpenAI and Meta; absent, it is not sent (the service's own filtering);
 *   - local: the same shape as OpenAI's on the user's own server (LocalServers' image server; an OpenAI-compatible
 *     /v1/images/generations answering `b64_json`); an API key only when the entry names one.
 * The entry's `size` is what the Character asks for: OpenAI takes it as it is; Gemini and xAI take the nearest aspect ratio
 * they offer and a resolution class (1K / 2K) from the longer side. An answer that is neither PNG nor JPEG is an error. The
 * owner: a local server may take a minute; the entry's timeoutSeconds bounds the wait (v0.8.19.64: 1800 s; local 7200 s).
 * v0.8.15.177 (a local image model may need minutes for one picture): the
 * Details' [Draw a test picture] asks a local image model for 512x512 and 8 steps (what it checks is the model, the GPU and the way
 * there, not the picture's quality); a cloud model keeps the entry's size (its API takes fixed sizes, and `steps` is a field
 * only the local server takes). `generateImage` takes those two as an override for that.
 * v0.8.19.12 (a reference image can be given to the image model when talking with it): `override.references`, up to
 * MAX_REFERENCE_IMAGES PNG or JPEG pictures the model draws from (checked against the providers' documentation on 2026-11-12):
 *   - openai: POST {baseUrl}/images/edits as JSON, `images: [{ image_url: <data URL> }]`, `size: "auto"` (the shape follows the pictures);
 *   - google: the same Interactions request with an `image` block (`mime_type`, base64 `data`) after the text for each picture, and no
 *     `aspect_ratio` (the answer follows the first picture's shape);
 *   - xai: POST {baseUrl}/images/edits as JSON, `image: { type: "image_url", url: <data URL> }` for one picture, `images: [...]` for more,
 *     no `aspect_ratio` (the first picture's shape);
 *   - meta: T152: POST {baseUrl}/images/edits as JSON in OpenAI's shape (`images: [{ image_url }]`, 1 to 10), no size (its
 *     documentation has no "auto");
 *   - local: POST {baseUrl}/images/edits as JSON in OpenAI's shape (`images: [{ image_url }]`), no size: the image server (servers/local/setup
 *     image-server.js) draws at the model's own size in the first picture's shape, with the pictures as stable-diffusion.cpp's reference images for a
 *     model that edits from them (FLUX.2 / FLUX.3 klein, Kontext, Qwen Image Edit) and as the starting picture (img2img) for another.
 * The pictures' data is not kept in the record (ImageRequestRecord): only their type, size and bytes.
 * v0.8.19.15 (the pictures did not come out at the size set): the size set for the model (its Details, since 0.8.19.14)
 * is asked with the reference images too (OpenAI: `size`; Gemini and xAI: the nearest `aspect_ratio`; local: `size`); the shape of
 * the pictures is followed only by an entry without a size.
 */
import "./fetch-limits.ts"; // v0.8.19.64: Node's fetch no longer gives up after 300 s by itself (a cloud picture, as a local one since 0.8.19.17)
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import type { ImageDrawingSettings, ImageModelEntry } from "./models-file.ts";
import { defaultImageTimeoutSeconds, IMAGE_BASE_URLS, timerSeconds } from "./models-file.ts"; // v0.8.19.64; T143: the defaults of one place
import { progressLimit, watchedLocalFetch } from "./local-server-watch.ts"; // v0.8.19.209
import { isPng, pngDimensions, encodePng, decodePng } from "./png-image.ts";
import { isJpeg, decodeJpeg, jpegDimensions } from "./jpeg-image.ts";
import { serviceSaid } from "./service-said.ts";

export type GeneratedImage = { png: Buffer; width: number; height: number; model: string; provider: ImageModelEntry["provider"]; converted: "jpeg" | null; request: ImageRequestRecord };
/**
 * v0.8.19.8 (the prompt given to the image model was not shown, so there was no knowing why such a picture came out):
 * what was actually asked of the image model: the prompt exactly as sent, the other fields of the request as sent (no key), and
 * what the answer says of it (a prompt the model rewrote, revised_prompt; the parameters the local image server used).
 */
export type ImageRequestRecord = {
    provider: ImageModelEntry["provider"];
    model: string;
    label: string;
    prompt: string;
    fields: Record<string, unknown>;
    revisedPrompt: string | null;
    serverParameters: Record<string, unknown> | null;
};
export const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
/** The aspect ratios Gemini's and xAI's image models document (the nearest one to the entry's size is asked for). */
export const ASPECT_RATIOS: ReadonlyArray<readonly [string, number]> = [["1:1", 1], ["4:3", 4 / 3], ["3:4", 3 / 4], ["3:2", 3 / 2], ["2:3", 2 / 3], ["16:9", 16 / 9], ["9:16", 9 / 16], ["21:9", 21 / 9]];

export class ImageGenerationError extends Error {
    readonly status: number | null;
    /** v0.8.22.50: what the service answered when it is no success (the whole body, for the line of a refused call); "" otherwise. */
    body = "";
    constructor(message: string, status: number | null = null) { super(message); this.status = status; }
}

/** v0.8.15.176: how a call is recorded (the Character gives llm-call-telemetry's begin / finish; T189: the test pictures of Akane Chat and Heaven's Door give image-chat-activity.ts's). */
export type ImageCallRecorder = { begin(provider: ImageModelEntry["provider"], modelId: string): unknown; finish(callId: unknown, status: "completed" | "failed" | "timeout" | "aborted", usage: { inputTokens: number | null; outputTokens: number | null }): void };
/**
 * `record` (v0.8.15.175: LLM Activity showed no image calls until 175): the call is recorded as the Character's,
 * purpose image_generation. v0.8.15.176: given as functions, so that this file has no telemetry import and Akane Chat,
 * Heaven's Door can ship the same file for their [Draw a test picture] (T189: recorded there too, by the recorder they give).
 */
type Deps = { fetchImpl?: typeof fetch; apiKey: (envName: string) => string | undefined; signal?: AbortSignal; record?: ImageCallRecorder };

/**
 * T200 (Q71-A: asked to stop, a program stopped only once a local image server had finished the picture
 * it waited for, up to the entry's timeout, while the GPU went on drawing): `stopDrawing()`, called once when this program
 * is asked to stop, gives up the picture a local image server is drawing for it and begins no picture any more (none of
 * the image models of a chain is asked after it). A cloud model's picture already asked is waited for (its call is bounded).
 */
const stopping = new AbortController();
const STOPPING = "this program is stopping, so the picture is not drawn.";
export function stopDrawing(): void { stopping.abort(new ImageGenerationError(STOPPING)); }
/** The signal a call waits with: the caller's, and for a local image server also the program's stop. */
function callSignal(entry: ImageModelEntry, signal: AbortSignal | undefined): AbortSignal | undefined {
    if (entry.provider !== "local") return signal;
    return signal ? AbortSignal.any([signal, stopping.signal]) : stopping.signal;
}
/** v0.8.15.177: what the test picture changes of a request: the size (every provider) and the sampling steps (the local server only). */
/** v0.8.19.70: `drawing`, this call's own (the 🎨 dialog), over the entry's drawing field by field (a local image server only). */
export type ImageRequestOverride = { size?: string; steps?: number; references?: ReferenceImage[]; drawing?: ImageDrawingSettings };
/** v0.8.19.12: a picture given to the image model to draw from (a reference image), as PNG or JPEG bytes with its size. */
export type ReferenceImage = { mime: "image/png" | "image/jpeg"; data: Buffer; width: number; height: number };
/** v0.8.19.12: at most this many reference images in one request (xAI takes 5, Gemini 2.5 Flash Image works best with 3, OpenAI 16). */
export const MAX_REFERENCE_IMAGES = 3;
/** v0.8.19.12: one reference image is at most this many bytes. v0.8.19.73: 14,000,000, the one limit of a Character's
 * picture (IC character-picture.ts; Gemini's 20 MB inline request less base64's third and the prompt), was 10 MiB (Akane Chat's attachments'). */
export const MAX_REFERENCE_BYTES = 14_000_000;
/** v0.8.19.12: the bytes of a reference image checked (PNG or JPEG, not empty, not over MAX_REFERENCE_BYTES) with its size; an error says why not. */
export function referenceImage(bytes: Buffer, what = "the reference image"): ReferenceImage {
    if (!bytes.length) throw new ImageGenerationError(`${what} is empty.`);
    if (bytes.length > MAX_REFERENCE_BYTES) throw new ImageGenerationError(`${what} is larger than ${MAX_REFERENCE_BYTES} bytes.`);
    try {
        if (isPng(bytes)) return { mime: "image/png", data: bytes, ...pngDimensions(bytes) };
        if (isJpeg(bytes)) return { mime: "image/jpeg", data: bytes, ...jpegDimensions(bytes) };
    } catch (error) { throw new ImageGenerationError(`${what} could not be read (${error instanceof Error ? error.message : String(error)}).`); }
    throw new ImageGenerationError(`${what} is neither a PNG nor a JPEG.`);
}
function dataUrl(reference: ReferenceImage): string { return `data:${reference.mime};base64,${reference.data.toString("base64")}`; }
/** What the record keeps of the reference images (no data). */
function referenceNotes(references: ReferenceImage[]): Array<Record<string, unknown>> { return references.map((item) => ({ mime_type: item.mime, width: item.width, height: item.height, bytes: item.data.length })); }
/**
 * v0.8.15.177: the test picture of a local image model (enough to check the model, the GPU and the way there).
 * v0.8.18.9 (the 512x512 test picture of Z-Image Turbo was drawn, a Character's 1024x1024 one failed on Vulkan's cap on one buffer: a small picture first, then the full size, both results shown): a small picture
 * (LOCAL_TEST_SIZE) first, then one at the entry's size as the Character draws, both with few steps (sd-server keeps the
 * model loaded since 177, so the full size costs little now). 177 to 0.8.18.8: the small one only.
 */
export const LOCAL_TEST_SIZE = "512x512";
export const LOCAL_TEST_STEPS = 8;

/**
 * The token usage an image model's answer may carry; null when absent. OpenAI's gpt-image models and xAI: usage.input_tokens /
 * output_tokens. v0.8.19.53 (the image models give their tokens too; LLM Activity's usage CSV prices them):
 * Gemini's Interactions API: usage.total_input_tokens / total_output_tokens; an OpenAI-compatible server: prompt_tokens /
 * completion_tokens.
 */
export function imageUsageTokens(json: Record<string, unknown> | null): { inputTokens: number | null; outputTokens: number | null } {
    const usage = json?.usage as Record<string, unknown> | undefined;
    const count = (...values: unknown[]): number | null => { for (const value of values) if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value; return null; };
    return { inputTokens: count(usage?.input_tokens, usage?.total_input_tokens, usage?.prompt_tokens), outputTokens: count(usage?.output_tokens, usage?.total_output_tokens, usage?.completion_tokens) };
}

/** The record's status for an error: timeout (the entry's wait or the caller's signal), aborted, failed. */
function telemetryStatusOf(error: unknown, signal: AbortSignal): "completed" | "failed" | "timeout" | "aborted" {
    if (signal.aborted) return signal.reason instanceof Error && signal.reason.name === "TimeoutError" ? "timeout" : "aborted";
    return error instanceof Error && error.name === "TimeoutError" ? "timeout" : "failed";
}

/**
 * v0.8.19.17 ("Could not draw: fetch failed"; the image server's log: a picture took more than five minutes): Node's fetch gives
 * up on an answer that has not begun within 5 minutes (its own headersTimeout), whatever the image model's timeoutSeconds (a local
 * one: 7200 s by default since v0.8.19.64). A local image server is asked by node:http / node:https, which have no such limit: only timeoutSeconds ends it.
 */
/** v0.8.19.17: Node's own fetch as it was when this module loaded (a test that puts its own in globalThis keeps its own). */
const NODE_FETCH = globalThis.fetch;
/**
 * v0.8.19.180 (every place that fetches was to be dealt with; this way had been used for the local image servers only): for
 * any caller. The body may be anything fetch takes (a text, bytes, a form with files: sent as fetch would send it, with its
 * content type); the headers fetch adds by itself are added (user-agent, accept); an answer that breaks off in the middle
 * ends as fetch ends it (a TypeError "terminated" with its cause, or the signal's reason when the caller ended it), so the
 * callers tell a network failure as before.
 */
async function requestBody(body: RequestInit["body"]): Promise<{ bytes: Buffer | null; type: string | null }> {
    if (body === undefined || body === null) return { bytes: null, type: null };
    if (typeof body === "string") return { bytes: Buffer.from(body), type: null };
    if (body instanceof Uint8Array) return { bytes: Buffer.from(body.buffer, body.byteOffset, body.byteLength), type: null };
    const carrier = new Response(body as BodyInit);
    return { bytes: Buffer.from(await carrier.arrayBuffer()), type: carrier.headers.get("content-type") };
}
function requestHeaders(given: RequestInit["headers"], bytes: Buffer | null, type: string | null): Record<string, string> {
    const headers: Record<string, string> = { accept: "*/*", "user-agent": "node", ...Object.fromEntries(new Headers(given ?? {}).entries()) };
    if (type && !headers["content-type"]) headers["content-type"] = type;
    if (bytes) headers["content-length"] = String(bytes.length);
    return headers;
}
function answerStream(answer: IncomingMessage, signal: AbortSignal | null | undefined): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>({
        start(controller) {
            answer.on("data", (chunk: Buffer) => { controller.enqueue(new Uint8Array(chunk)); if ((controller.desiredSize ?? 1) <= 0) answer.pause(); });
            answer.on("end", () => controller.close());
            answer.on("error", (error: Error) => controller.error(signal?.aborted ? signal.reason : Object.assign(new TypeError("terminated"), { cause: error })));
        },
        pull() { answer.resume(); },
        cancel() { answer.destroy(); },
    });
}
/**
 * v0.8.19.183: `onInformation` (not part of fetch's RequestInit) is called for each 1xx the server sends before its answer: the local
 * LLM's load balancer sends "102 Processing" while the request waits in its queue (llm-balancer.js queueNotice).
 * v0.8.19.209: with the 1xx's headers (`x-yaori-state`: what the server says of the request; local-server-watch.ts).
 */
export type InformedRequestInit = RequestInit & { onInformation?: (status: number, headers?: Record<string, unknown>) => void };
export async function nodeHttpFetch(url: string | URL, init: InformedRequestInit = {}): Promise<Response> {
    const target = new URL(String(url));
    const { bytes, type } = await requestBody(init.body);
    const headers = requestHeaders(init.headers, bytes, type);
    return await new Promise((resolve, reject) => {
        const request = (target.protocol === "https:" ? httpsRequest : httpRequest)(target, { method: init.method ?? "GET", headers, signal: init.signal ?? undefined }, (answer) => {
            const answerHeaders = new Headers();
            for (const [name, value] of Object.entries(answer.headers)) if (value !== undefined) answerHeaders.set(name, Array.isArray(value) ? value.join(", ") : String(value));
            const status = answer.statusCode ?? 502;
            const stream = status === 204 || status === 304 ? null : answerStream(answer, init.signal);
            if (!stream) answer.resume();
            resolve(new Response(stream, { status, statusText: answer.statusMessage ?? "", headers: answerHeaders }));
        });
        request.on("information", (info: { statusCode: number; headers?: Record<string, unknown> }) => { init.onInformation?.(info.statusCode, info.headers); });
        request.on("error", (error: Error) => reject(error.name === "AbortError" && init.signal?.reason ? init.signal.reason : Object.assign(new TypeError("fetch failed"), { cause: error })));
        if (bytes) request.write(bytes);
        request.end();
    });
}
/**
 * v0.8.19.180: what a call that may wait 300 s or more for its answer uses in the place of fetch: node:http / node:https,
 * which end a call only by the caller's own signal. Node's fetch gives up by itself after 300 s without headers or without a
 * byte, and lifting that (fetch-limits.ts) depends on how the running Node builds its fetch. A test that puts its own fetch
 * in globalThis keeps its own.
 */
export const unlimitedFetch: typeof fetch = (input, init) => (globalThis.fetch === NODE_FETCH ? nodeHttpFetch(input as string | URL, init) : globalThis.fetch(input, init));

/**
 * v0.8.19.17 ("Could not draw: fetch failed"): Node's fetch says only "fetch failed" when the connection could not be
 * made or broke before the answer; its cause (`error.cause`: ECONNREFUSED, ECONNRESET, UND_ERR_HEADERS_TIMEOUT after 5 minutes
 * without an answer, ...) and where it went are added, so the window says which it was.
 */
export function explainFetchError(error: unknown, entry: ImageModelEntry): unknown {
    if (!(error instanceof Error) || error instanceof ImageGenerationError || error.message !== "fetch failed") return error;
    const cause = (error as Error & { cause?: unknown }).cause as FetchFailureCause | undefined;
    const code = fetchFailureCode(cause);
    const detail = cause && typeof cause.message === "string" ? cause.message : "";
    return new ImageGenerationError(fetchFailureText(fetchFailureWhere(entry), code, fetchFailureWhy(code), detail));
}

/** What Node's fetch may put in `error.cause` when it says only "fetch failed". */
type FetchFailureCause = { code?: unknown; message?: unknown; name?: unknown };

/** The name of the failure: the cause's code, or else its own name when that is more than plain "Error". */
function fetchFailureCode(cause: FetchFailureCause | undefined): string {
    return cause && typeof cause.code === "string" ? cause.code : cause && typeof cause.name === "string" && cause.name !== "Error" ? cause.name : "";
}

/** Where the call went: a local server's or a set base URL, otherwise the cloud provider's name. */
function fetchFailureWhere(entry: ImageModelEntry): string {
    return entry.provider === "local" || entry.baseUrl ? (entry.baseUrl ?? "") : entry.provider;
}

/** What a known failure code means for a picture, in words; "" for a code without a known meaning. */
function fetchFailureWhy(code: string): string {
    return code === "ECONNREFUSED" ? "nothing answers there (is the image server running?)"
        : code === "UND_ERR_HEADERS_TIMEOUT" || code === "UND_ERR_BODY_TIMEOUT" ? "no answer within 5 minutes (Node's limit for one answer; a large size, many steps or other pictures waiting first)"
        : code === "ECONNRESET" || code === "UND_ERR_SOCKET" ? "the connection was closed before the answer (the server stopped or restarted?)"
        : code === "ENOTFOUND" || code === "EAI_AGAIN" ? "the address could not be found"
        : "";
}

/** The window's message: where the call went, then the meaning (with its code) or else the bare code and the cause's message. */
function fetchFailureText(where: string, code: string, why: string, detail: string): string {
    return `fetch failed${where ? ` (${where})` : ""}: ${why || [code, detail].filter(Boolean).join(" ") || "no reason given"}${why && code ? ` [${code}]` : ""}`;
}

function withTimeout(entry: ImageModelEntry, signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(timerSeconds(entry.timeoutSeconds ?? defaultImageTimeoutSeconds(entry.provider)) * 1000); // v0.8.19.64 (was 300); T143: the default of models-file.ts; at most a timer's longest
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** How one picture is waited for: the signal that ends the wait, the fetch to ask with, and stop() once the call is over. */
type ImageWait = { signal: AbortSignal; fetchImpl: typeof fetch; stop(): void };
/**
 * v0.8.19.209 (a local image server's state can be seen as it works: act on it, not on a clock alone): the wait for a picture.
 * A cloud model: the entry's timeoutSeconds as before (the whole call). A local image server: the call is watched
 * (local-server-watch.ts): timeoutSeconds limits the time without progress (waiting in the server's queue is not counted, and a
 * picture whose steps go on is not cut), and a server that stops answering the status check ends the call at once.
 */
function imageWait(entry: ImageModelEntry, signal: AbortSignal | undefined, fetchImpl: typeof fetch, key: string | undefined): ImageWait {
    if (entry.provider !== "local" || !entry.baseUrl) return { signal: withTimeout(entry, signal), fetchImpl, stop() {} };
    const limit = progressLimit(timerSeconds(entry.timeoutSeconds ?? defaultImageTimeoutSeconds(entry.provider)));
    const call = { liveUrl: `${entry.baseUrl.replace(/\/+$/u, "")}/models`, key, onState: limit.onState };
    return {
        signal: signal ? AbortSignal.any([signal, limit.signal]) : limit.signal,
        fetchImpl: ((url: string, init: InformedRequestInit) => watchedLocalFetch(fetchImpl, url, init, call)) as typeof fetch,
        stop: limit.stop,
    };
}

/** v0.8.22.50: the failure of an answer that is no success, with the status and the whole of what the service answered. */
function answeredError(message: string, status: number, body: string): ImageGenerationError {
    const error = new ImageGenerationError(message, status);
    error.body = body;
    return error;
}
async function readJson(response: Response, what: string): Promise<Record<string, unknown>> {
    // v0.8.23.0: the answer is read whole, however large (CLAUDE.md 4: no limit on size; it was 48 MiB from v0.8.16.5)
    const text = await response.text();
    if (response.status !== 200) throw answeredError([`${what}: HTTP ${response.status}`, serviceSaid(text).slice(0, 300)].filter(Boolean).join(": "), response.status, text); // the service's message, not its JSON
    try { return JSON.parse(text) as Record<string, unknown>; }
    catch { throw new ImageGenerationError(`${what}: the answer is not JSON.`); }
}

/** "WxH" of the entry into width and height. */
export function parseEntrySize(size: string | undefined): { width: number; height: number } {
    const match = /^(\d+)x(\d+)$/u.exec(size ?? "1024x1024");
    if (!match) return { width: 1024, height: 1024 };
    return { width: Number(match[1]), height: Number(match[2]) };
}

/** The documented aspect ratio nearest to the entry's size, and the resolution class ("1K" / "2K") from its longer side. */
export function aspectAndResolution(size: string | undefined, allowed: ReadonlyArray<readonly [string, number]> = ASPECT_RATIOS): { aspectRatio: string; resolution: "1K" | "2K" } {
    const { width, height } = parseEntrySize(size);
    const ratio = width / height;
    let best = allowed[0]!;
    for (const candidate of allowed) if (Math.abs(Math.log(candidate[1] / ratio)) < Math.abs(Math.log(best[1] / ratio))) best = candidate;
    return { aspectRatio: best[0], resolution: Math.max(width, height) > 1024 ? "2K" : "1K" };
}

/** base64 (or data: URL) bytes of an answer as a PNG: a PNG as it is, a JPEG decoded and written as PNG, anything else an error. */
function pngFromAnswer(data: unknown, what: string): { png: Buffer; converted: "jpeg" | null } {
    if (typeof data !== "string" || !data) throw new ImageGenerationError(`${what}: the answer has no image data.`);
    const base64 = data.startsWith("data:") ? data.slice(data.indexOf(",") + 1) : data;
    // v0.8.23.0: no limit on the picture's size (it was 24 MiB from v0.8.16.5)
    const bytes = Buffer.from(base64, "base64");
    if (isPng(bytes)) return { png: bytes, converted: null };
    if (isJpeg(bytes)) {
        let image;
        try { image = decodeJpeg(bytes); }
        catch (error) { throw new ImageGenerationError(`${what}: the JPEG answered could not be read (${error instanceof Error ? error.message : String(error)}).`); }
        return { png: encodePng(image), converted: "jpeg" };
    }
    throw new ImageGenerationError(`${what}: the answer is neither a PNG nor a JPEG (this version reads those two).`);
}

/** v0.8.23.4 (out of generateImage, by role): the call checked before anything is asked: the prompt (any length; was at most 4000 characters), the key, the reference images. */
function imageCallOf(entry: ImageModelEntry, prompt: string, deps: Deps, override: ImageRequestOverride): { text: string; fetchImpl: typeof fetch; key: string | undefined; references: ReferenceImage[]; size: string } {
    const text = prompt.trim();
    if (!text) throw new ImageGenerationError("the prompt is empty.");
    // v0.8.19.17: a local image server without Node fetch's 5-minute limit (a test's own fetchImpl stays); v0.8.19.180: every image model
    const fetchImpl = (deps.fetchImpl ?? globalThis.fetch) === NODE_FETCH ? nodeHttpFetch as typeof fetch : deps.fetchImpl ?? fetch;
    const key = entry.apiKeyEnv ? deps.apiKey(entry.apiKeyEnv) : undefined;
    if (entry.apiKeyEnv && entry.provider !== "local" && !key) throw new ImageGenerationError(`the API key ${entry.apiKeyEnv} is not set.`);
    const references = override.references ?? []; // v0.8.19.12
    if (references.length > MAX_REFERENCE_IMAGES) throw new ImageGenerationError(`at most ${MAX_REFERENCE_IMAGES} reference images can be given.`);
    return { text, fetchImpl, key, references, size: override.size ?? entry.size ?? "1024x1024" };
}

/** v0.8.23.4 (out of generateImage, by role): the picture answered, its size and what was asked of the model. */
function generatedImage(entry: ImageModelEntry, text: string, answer: Awaited<ReturnType<typeof generateWith>>): GeneratedImage {
    const { width, height } = pngDimensions(answer.png);
    const request: ImageRequestRecord = { provider: entry.provider, model: entry.model, label: entry.label, prompt: text, fields: answer.fields,
        revisedPrompt: answer.revisedPrompt, serverParameters: answer.serverParameters };
    return { png: answer.png, width, height, model: entry.model, provider: entry.provider, converted: answer.converted, request };
}

/** Asks the model for one picture of the entry's size (or `override.size`; `override.steps` goes to a local server only). */
export async function generateImage(entry: ImageModelEntry, prompt: string, deps: Deps, override: ImageRequestOverride = {}): Promise<GeneratedImage> {
    if (stopping.signal.aborted) throw new ImageGenerationError(STOPPING); // T200: no picture is begun once the program is stopping
    const call = imageCallOf(entry, prompt, deps, override);
    const wait = imageWait(entry, callSignal(entry, deps.signal), call.fetchImpl, call.key); // v0.8.19.209: a local image server is watched
    const signal = wait.signal;
    // v0.8.15.175: recorded for LLM Activity (the Character, image_generation, the entry's provider and id); the tokens when the answer says them
    const callId = deps.record ? deps.record.begin(entry.provider, entry.id) : null;
    let usage: Record<string, unknown> | null = null;
    try {
        // v0.8.19.70: a local image server's drawing (the entry's [Detailed settings], then this call's own; override.steps, the test picture's, first)
        const drawing: ImageDrawingSettings = entry.provider === "local" ? { ...(entry.drawing ?? {}), ...(override.drawing ?? {}) } : {};
        const answer = await generateWith(entry, call.text, call.size, call.key, signal, wait.fetchImpl, (json) => { usage = json; }, override.steps ?? drawing.steps, call.references, override.size !== undefined || entry.size !== undefined, drawing); // v0.8.19.15: the size set wins
        wait.stop();
        deps.record?.finish(callId, "completed", imageUsageTokens(usage));
        return generatedImage(entry, call.text, answer);
    } catch (error) {
        wait.stop();
        deps.record?.finish(callId, telemetryStatusOf(error, signal), imageUsageTokens(usage));
        throw explainFetchError(error, entry); // v0.8.19.17: why "fetch failed"
    }
}

/** One request to the provider; `sawAnswer` gets the JSON answered (for its usage) before the image is read from it. */
async function generateWith(entry: ImageModelEntry, text: string, size: string, key: string | undefined, signal: AbortSignal, fetchImpl: typeof fetch, sawAnswer: (json: Record<string, unknown>) => void, steps?: number, references: ReferenceImage[] = [], sizeAsked = false, drawing: ImageDrawingSettings = {}): Promise<{ png: Buffer; converted: "jpeg" | null; fields: Record<string, unknown>; revisedPrompt: string | null; serverParameters: Record<string, unknown> | null }> {
    const draw = IMAGE_SERVICES[entry.provider] ?? imagesApiPicture;
    const { answer, fields, said } = await draw({ entry, text, size, key, signal, fetchImpl, sawAnswer, steps, references, sizeAsked, drawing });
    return { ...answer, fields, ...answerNotes(said) };
}
/** What one request for a picture is made of (generateWith's arguments). */
type PictureAsk = { entry: ImageModelEntry; text: string; size: string; key: string | undefined; signal: AbortSignal; fetchImpl: typeof fetch; sawAnswer: (json: Record<string, unknown>) => void; steps: number | undefined; references: ReferenceImage[]; sizeAsked: boolean; drawing: ImageDrawingSettings };
/** The picture answered, the request's fields as sent but the prompt (v0.8.19.8: ImageRequestRecord), and the JSON answered. */
type PictureAnswer = { answer: { png: Buffer; converted: "jpeg" | null }; fields: Record<string, unknown>; said: Record<string, unknown> };
/** v0.8.19.12: the note of the reference images a picture was drawn from (none without them). */
const referenceNote = (references: ReferenceImage[]): Record<string, unknown> => (references.length > 0 ? { reference_images: referenceNotes(references) } : {});

/** Google Gemini (the Interactions API): a picture, in JPEG, converted. */
async function geminiPicture({ entry, text, size, key, signal, fetchImpl, sawAnswer, references, sizeAsked }: PictureAsk): Promise<PictureAnswer> {
    const referred = references.length > 0; // v0.8.19.12: drawn from reference images
    const what = `Gemini ${entry.model}`;
    const { aspectRatio, resolution } = aspectAndResolution(size);
    // v0.8.19.12: with reference images, no aspect ratio: the answer takes the first picture's shape
    const format = { type: "image", mime_type: "image/jpeg", ...(referred && !sizeAsked ? {} : { aspect_ratio: aspectRatio }), image_size: resolution };
    const fields = { model: entry.model, response_format: format, ...referenceNote(references) };
    const input = [{ type: "text", text }, ...references.map((item) => ({ type: "image", mime_type: item.mime, data: item.data.toString("base64") }))];
    const response = await fetchImpl(GOOGLE_INTERACTIONS_URL, {
        method: "POST", signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key ?? "" },
        body: JSON.stringify({ model: entry.model, input, response_format: format }),
    });
    const json = await readJson(response, what);
    sawAnswer(json);
    const data = geminiImageData(json);
    if (!data && geminiImageUri(json)) throw new ImageGenerationError(`${what}: the answer gives the picture only as a link (uri), not as its data; this version reads the data.`);
    return { answer: pngFromAnswer(data, what), fields, said: json };
}

/** xAI (its Images API: an aspect ratio and a resolution in place of a size). */
async function xaiPicture({ entry, text, size, key, signal, fetchImpl, sawAnswer, references, sizeAsked }: PictureAsk): Promise<PictureAnswer> {
    const referred = references.length > 0;
    const base = entry.baseUrl ?? "https://api.x.ai/v1";
    const what = `xAI ${entry.model}`;
    const { aspectRatio, resolution } = aspectAndResolution(size);
    const body: Record<string, unknown> = { model: entry.model, prompt: text, n: 1, aspect_ratio: aspectRatio, resolution: resolution.toLowerCase(), response_format: "b64_json" };
    // v0.8.19.12: an edit (/images/edits) from one picture (`image`) or more (`images`), in the first picture's shape
    if (referred) {
        if (!sizeAsked) delete body.aspect_ratio;
        const pictures = references.map((item) => ({ type: "image_url", url: dataUrl(item) }));
        if (pictures.length === 1) body.image = pictures[0]; else body.images = pictures;
    }
    const fields = { ...Object.fromEntries(Object.entries(body).filter(([name]) => name !== "prompt" && name !== "image" && name !== "images")), ...referenceNote(references) };
    const response = await fetchImpl(`${base}/images/${referred ? "edits" : "generations"}`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
    });
    const json = await readJson(response, what);
    sawAnswer(json);
    return { answer: pngFromAnswer(openAiStyleImageData(json, what), what), fields, said: json };
}

/** Whose Images API an entry is asked at, as a failure names it (v0.8.22.48: a router's). */
const IMAGES_API_NAMES: Readonly<Record<string, string>> = { openai: "OpenAI", meta: "Meta", local: "the local image server", router: "the router" };
/** The fields of a local image server's own (servers/local): nothing for any other provider. */
function localPictureFields({ entry, steps, drawing }: PictureAsk): Record<string, unknown> {
    if (entry.provider !== "local") return {};
    const fields: Record<string, unknown> = { response_format: "b64_json" };
    if (steps !== undefined) fields.steps = steps; // v0.8.15.177: the local server's own field (the test picture)
    // v0.8.19.70: the image server's own fields, as set ([Detailed settings] or the 🎨 dialog); absent, the server's own
    if (drawing.cfgScale !== undefined) fields.cfg_scale = drawing.cfgScale;
    if (drawing.seed !== undefined) fields.seed = drawing.seed;
    if (drawing.negativePrompt) fields.negative_prompt = drawing.negativePrompt;
    // v0.8.19.63 (no 30-minute limit): the local image server waits as long as this entry does (its own may be shorter)
    if (entry.timeoutSeconds !== undefined) fields.timeout_seconds = timerSeconds(entry.timeoutSeconds); // v0.8.19.64: at most a timer's longest
    return fields;
}
/**
 * v0.8.19.12: an edit from the reference images (JSON `images`); the size follows them ("auto"; the local image server and (T152) Meta: none given).
 * v0.8.19.14: a local server's reference strength (its Details), as the image server's `strength`.
 */
function referTo(body: Record<string, unknown>, { entry, references, sizeAsked }: PictureAsk): void {
    const local = entry.provider === "local";
    if (!sizeAsked) { if (SIZE_FROM_PICTURES[entry.provider]) delete body.size; else body.size = "auto"; }
    if (local && entry.referenceStrength !== undefined) body.strength = entry.referenceStrength;
    body.images = references.map((item) => ({ image_url: dataUrl(item) }));
}
/** The providers whose edit takes no size and follows the pictures' shape (the others are sent "auto"). */
const SIZE_FROM_PICTURES: Readonly<Record<string, true>> = { local: true, meta: true };
/** OpenAI's GPT image models by their name, also behind a router's prefix ("openai/gpt-image-2"). */
const GPT_IMAGE_NAME = /(?:^|\/)(?:gpt-image|chatgpt-image)/u;
/**
 * How the picture is asked to be answered. OpenAI's GPT image models take `output_format` and always answer base64 (so do
 * the entries of OpenAI, and a local image server, which is sent both). v0.8.22.48: a router's model that is not one of them
 * is asked for base64 with `response_format: "b64_json"`, the field of the Images API the other models behind a router take
 * (without it they answer a link, which is not read).
 */
function answerFormat(entry: ImageModelEntry): Record<string, unknown> {
    return entry.provider === "router" && !GPT_IMAGE_NAME.test(entry.model) ? { response_format: "b64_json" } : { output_format: "png" };
}
/**
 * OpenAI's Images API, at OpenAI, at Meta (T152), at a local image server, or (v0.8.22.48) at a router: POST {baseUrl}/images/generations, or
 * /images/edits with reference images.
 */
async function imagesApiPicture(ask: PictureAsk): Promise<PictureAnswer> {
    const { entry, text, size, key, signal, fetchImpl, sawAnswer, references } = ask, referred = references.length > 0;
    const base = entry.baseUrl ?? IMAGE_BASE_URLS[entry.provider] ?? "";
    if (!base) throw new ImageGenerationError("the image model has no baseUrl.");
    const what = `${IMAGES_API_NAMES[entry.provider] ?? "OpenAI"} ${entry.model}`;
    const body: Record<string, unknown> = { model: entry.model, prompt: text, n: 1, size, ...answerFormat(entry), ...localPictureFields(ask), ...(entry.moderation ? { moderation: entry.moderation } : {}) /* T155 */ };
    if (referred) referTo(body, ask);
    const fields = { ...Object.fromEntries(Object.entries(body).filter(([name]) => name !== "prompt" && name !== "images" && name !== "timeout_seconds" /* v0.8.19.63: the wait, not the picture */)), ...referenceNote(references) };
    const response = await fetchImpl(`${base}/images/${referred ? "edits" : "generations"}`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify(body),
    });
    const json = await readJson(response, what);
    sawAnswer(json);
    return { answer: pngFromAnswer(openAiStyleImageData(json, what), what), fields, said: json };
}
/** The providers asked in a form of their own; every other is asked by OpenAI's Images API. */
const IMAGE_SERVICES: Readonly<Record<string, (ask: PictureAsk) => Promise<PictureAnswer>>> = { google: geminiPicture, xai: xaiPicture };

/**
 * v0.8.19.8: the PNG notes of a generated picture that say what was asked of the image model (Akane Chat shows them under or
 * beside the picture at full size, to be copied): the prompt as sent, and the rest as JSON. An edit of the picture keeps them
 * and says it was edited (IMAGE_EDITED_KEY).
 */
export const IMAGE_PROMPT_KEY = "AkaneChat Prompt";
export const IMAGE_REQUEST_KEY = "AkaneChat Request";
export const IMAGE_EDITED_KEY = "AkaneChat Edited";
export function imageRequestTexts(request: ImageRequestRecord): Record<string, string> {
    const { prompt, ...rest } = request;
    return { [IMAGE_PROMPT_KEY]: prompt, [IMAGE_REQUEST_KEY]: JSON.stringify(rest) };
}

/**
 * v0.8.19.8: what an answer says of the request: the prompt the model rewrote (the Images API's data[0].revised_prompt) and the
 * parameters the local image server used (its `parameters`: the model, the size, the steps, the negative prompt, the seed ...).
 */
function answerNotes(json: Record<string, unknown>): { revisedPrompt: string | null; serverParameters: Record<string, unknown> | null } {
    const first = Array.isArray(json.data) ? json.data[0] as Record<string, unknown> | undefined : undefined;
    const revised = typeof first?.revised_prompt === "string" && first.revised_prompt.trim() ? first.revised_prompt : null;
    const parameters = json.parameters && typeof json.parameters === "object" && !Array.isArray(json.parameters) ? json.parameters as Record<string, unknown> : null;
    return { revisedPrompt: revised, serverParameters: parameters };
}

/** `data[0].b64_json` (or a data: URL in `url`) of an Images-API answer. */
function openAiStyleImageData(json: Record<string, unknown>, what: string): string {
    const data = json.data as Array<{ b64_json?: string; url?: string }> | undefined;
    const first = data?.[0];
    if (!first) throw new ImageGenerationError(`${what}: no image in the answer.`);
    if (first.b64_json) return first.b64_json;
    if (typeof first.url === "string" && first.url.startsWith("data:image/")) return first.url;
    throw new ImageGenerationError(`${what}: the answer carries no base64 image (b64_json was asked for).`);
}

/** The image of an Interactions-API answer: `output_image.data`, else the last `image` block of the `model_output` step. */
/** v0.8.17.6: the link of an image block answered without its data (the Interactions API documents an image block as `data` or `uri`). */
export function geminiImageUri(json: Record<string, unknown>): string | null {
    const blocks: Array<{ type?: string; uri?: unknown }> = [];
    const direct = json.output_image as { uri?: unknown } | undefined;
    if (direct) blocks.push({ type: "image", uri: direct.uri });
    for (const step of (json.steps as Array<{ type?: string; content?: Array<{ type?: string; uri?: unknown }> }> | undefined) ?? []) if (step.type === "model_output" && Array.isArray(step.content)) blocks.push(...step.content);
    blocks.push(...((json.outputs as Array<{ type?: string; uri?: unknown }> | undefined) ?? []));
    const found = blocks.filter((block) => block.type === "image" && typeof block.uri === "string" && block.uri).at(-1);
    return found ? (found.uri as string) : null;
}

export function geminiImageData(json: Record<string, unknown>): string | null {
    const direct = json.output_image as { data?: unknown } | undefined;
    if (direct && typeof direct.data === "string" && direct.data) return direct.data;
    const steps = json.steps as Array<{ type?: string; content?: Array<{ type?: string; data?: unknown }> }> | undefined;
    let found: string | null = null;
    for (const step of steps ?? []) {
        if (step.type !== "model_output" || !Array.isArray(step.content)) continue;
        found = lastImageData(step.content) ?? found;
    }
    if (found) return found;
    const outputs = json.outputs as Array<{ type?: string; data?: unknown }> | undefined; // an answer that lists blocks at the top
    return outputs ? lastImageData(outputs) : null;
}
/** T54 (out of geminiImageData, R24): the data of the last image block of `blocks` that has any (null: none has). */
function lastImageData(blocks: ReadonlyArray<{ type?: string; data?: unknown }>): string | null {
    let found: string | null = null;
    for (const block of blocks) if (block.type === "image" && typeof block.data === "string" && block.data) found = block.data;
    return found;
}

/** What the Details' [Draw a test picture] answers (v0.8.15.176): the picture as PNG base64 with its size and the time it took, or why not. */
export type ImageModelTest = ({ ok: true; model: string; provider: ImageModelEntry["provider"]; width: number; height: number; seconds: number; png: string; converted: "jpeg" | null } | { ok: false; model: string; provider: ImageModelEntry["provider"]; seconds: number; message: string; size?: string })
    // v0.8.18.9: a local image model's small picture, drawn first (absent for a cloud model, or when the entry's size is the small one)
    & { small?: { ok: true; width: number; height: number; seconds: number; png: string } | { ok: false; size: string; seconds: number; message: string } };
/**
 * The description every test draws (the same everywhere, so that a wrong answer is the server's, not the prompt's).
 * v0.8.18.1 (Gemini refused [Draw a test picture] with "image_recitation", blocked as copyright / recitation): until 0.8.18.0
 * it was a red circle on a plain white background, which is also a national flag; a model that checks its pictures against
 * existing works refused it. Now an ordinary original scene, with no flag, symbol, logo, text, person or character in it.
 */
export const IMAGE_TEST_PROMPT = "An original small illustration for a quick test: three smooth pebbles of different sizes (grey, sandy beige and pale green) resting on wet sand at the edge of a calm sea, soft morning light, simple painterly style. No text, no letters, no logos, no flags, no symbols, no people, no characters.";

/**
 * v0.8.15.176 (a local LLM said it had drawn a picture without writing the block; the test tells the two apart):
 * one picture by `entry` with IMAGE_TEST_PROMPT, through the same generateImage the Character uses, without the LLM. The
 * answer is never thrown: a failure says why (the server down, the key missing, a wrong size ...).
 * v0.8.15.177: a local image model is asked for LOCAL_TEST_SIZE and LOCAL_TEST_STEPS; a cloud model for the entry's size.
 * v0.8.18.9: a local image model draws LOCAL_TEST_SIZE first (`small`) and, when that worked, the entry's size as
 * the Character draws it (the answer's own fields), both with LOCAL_TEST_STEPS. A small picture that failed is the answer's
 * failure too (the full size is not tried). A cloud model draws once at the entry's size (each picture is paid for).
 */
export async function testImageModel(entry: ImageModelEntry, deps: Deps): Promise<ImageModelTest> {
    const seconds = (since: number) => Math.round((Date.now() - since) / 100) / 10;
    const message = (error: unknown) => error instanceof Error ? error.message : String(error);
    const fullSize = entry.size ?? "1024x1024";
    let small: ImageModelTest["small"];
    if (entry.provider === "local" && fullSize !== LOCAL_TEST_SIZE) {
        const started = Date.now();
        try {
            const made = await generateImage(entry, IMAGE_TEST_PROMPT, deps, { size: LOCAL_TEST_SIZE, steps: LOCAL_TEST_STEPS });
            small = { ok: true, width: made.width, height: made.height, seconds: seconds(started), png: made.png.toString("base64") };
        } catch (error) {
            small = { ok: false, size: LOCAL_TEST_SIZE, seconds: seconds(started), message: message(error) };
            return { ok: false, model: entry.model, provider: entry.provider, seconds: small.seconds, message: small.message, size: LOCAL_TEST_SIZE, small };
        }
    }
    const started = Date.now();
    try {
        const made = await generateImage(entry, IMAGE_TEST_PROMPT, deps, entry.provider === "local" ? { steps: LOCAL_TEST_STEPS } : {});
        return { ok: true, model: entry.model, provider: entry.provider, width: made.width, height: made.height, seconds: seconds(started), png: made.png.toString("base64"), converted: made.converted, ...(small ? { small } : {}) };
    } catch (error) {
        return { ok: false, model: entry.model, provider: entry.provider, seconds: seconds(started), message: message(error), size: fullSize, ...(small ? { small } : {}) };
    }
}

/**
 * v0.8.19.8 (a chat window that only talks with the image model: the USER writes the prompt, the image model posts the picture): one picture by `entry` with the USER's prompt, through the same generateImage a Character uses (the entry's own
 * size and settings), as PNG base64 carrying the notes of what was asked (imageRequestTexts), or why not.
 */
export type ImageDrawing = ({ ok: true; width: number; height: number; png: string; request: ImageRequestRecord } | { ok: false; message: string })
    & { model: string; label: string; provider: ImageModelEntry["provider"]; seconds: number };
/** v0.8.19.12: `references`, the reference images the USER gave with the prompt (none: drawn from the prompt alone). */
export async function drawImage(entry: ImageModelEntry, prompt: string, deps: Deps, references: ReferenceImage[] = [], override: ImageRequestOverride = {} /* v0.8.19.70: the 🎨 dialog's */): Promise<ImageDrawing> {
    const started = Date.now();
    const seconds = () => Math.round((Date.now() - started) / 100) / 10;
    const base = { model: entry.model, label: entry.label, provider: entry.provider };
    try {
        const made = await generateImage(entry, prompt, deps, { ...override, ...(references.length ? { references } : {}) });
        const png = encodePng(decodePng(made.png), { Software: "AkaneChat", Comment: `AI-generated image (model: ${made.model}, ${made.provider})`, ...imageRequestTexts(made.request) });
        return { ok: true, ...base, width: made.width, height: made.height, png: png.toString("base64"), request: made.request, seconds: seconds() };
    } catch (error) {
        return { ok: false, ...base, message: error instanceof Error ? error.message : String(error), seconds: seconds() };
    }
}
