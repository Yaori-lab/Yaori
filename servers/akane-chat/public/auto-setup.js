// T305 (the local AI set up with one button: the user presses [Auto setup] and agrees to the licenses, nothing else): the top of
// "Add local AI models". From what the diagnosis of this PC found (/api/admin/local-setup/detect) and what is set now
// (/api/admin/local-current) it chooses what the window would (autoChoices): the first recommended speech model this PC's memory
// takes (local-llm-choice.js, as the window's first pull-down), the balancer when the window would use it, the judge when it fits
// beside it, Qwen3-Embedding and Qwen3-VL-Embedding of the sizes the window offers first (the rules are local-llm-choice.js's, the window's own). A part that is set already is left as it is. Image
// generation and the Web search (Docker) are not in it (chosen under "Choose yourself"). The run is the window's own (the same
// terms, plan and run of /api/admin/local-setup): the llama.cpp build is chosen there (llama-server-setup.js: the build for the
// GPUs found, then the one every GPU runs). Akane Chat and Heaven's Door ship this file byte for byte. Every text is set as text.
import { screenTime } from "./screen-clock.js"; // T330: times in the zone of all chats and the UI language
import { embeddingSizesOf, gpusTaking, judgeFits, judgeSetUp, keptOf, KEEP_LOADED, lastOptions, recommendedCandidates, serversHere, speechNeedOf, SPEECH_STEPS } from "./local-llm-choice.js";
import { deviceName, kindName } from "./llama-build.js";

/** Bytes in the window's words of a size: GB with one decimal ("12.3 GB"), and MB below 0.1 GB ("32 MB", never "0.0 GB" for something). */
export function gbText(w, bytes) {
    if (bytes > 0 && bytes < 1e8) return w("autoMb", { mb: Math.ceil(bytes / 1e6) });
    return w("autoGb", { gb: (Math.round(bytes / 1e8) / 10).toFixed(1) });
}

/** The speech AI's part of the choices: the first recommended candidate, on every GPU when the window would balance, else alone (null: none fits). */
function speechChoices(found, current) {
    const entry = recommendedCandidates(found?.llmCatalog, current?.languages)[0];
    if (!entry) return null;
    const gpus = gpusTaking(found.gpus ?? [], entry.needMiB); // the window's rule of the balancer (every GPU checked, as it starts)
    if (gpus.length >= 2) return { entry, llm: { enabled: true, multiGpu: true, gpus, candidates: [entry.id] }, catalog: { enabled: false, ids: [] } };
    return { entry, llm: { enabled: false }, catalog: { enabled: true, ids: [entry.id] } };
}

/** The Embedding models of the sizes the window offers first ({ embedding, vl }: each with the size and its label). */
function embeddingsOf(found) {
    const sizes = embeddingSizesOf(found.recommended), known = found.sizes ?? {};
    const of = (list, id) => ({ id, label: list?.find((item) => item.id === id)?.label ?? id });
    return { embedding: of(known.embedding, sizes.embedding), vl: of(known.vlEmbedding, sizes.vl) };
}
/** What the screens list of the choices ({ kind, label }), in the order of the run. */
function partsOf(speech, choices, { embedding, vl }, judge) {
    const parts = [];
    if (speech) parts.push({ kind: "llm", label: speech.entry.name });
    if (choices.embedding.enabled) parts.push({ kind: "embedding", label: embedding.label });
    if (choices.vlEmbedding.enabled) parts.push({ kind: "vlEmbedding", label: vl.label });
    if (choices.decision.enabled) parts.push({ kind: "decision", label: judge.label });
    return parts;
}

/** The window's choices for the speech part (`speech`, null: kept as it is), the Embedding models (`models`) and the judge, each role set now (`set`) kept as it is. */
function choicesOf(found, current, speech, models, set) {
    const speechNeed = speech ? speech.entry.needMiB : speechNeedNow(found, current);
    return {
        embedding: { enabled: !set.text, size: models.embedding.id },
        sparse: { enabled: false },
        vlEmbedding: { enabled: !set.vision, size: models.vl.id },
        llm: speech ? speech.llm : { enabled: false },
        catalog: speech ? speech.catalog : { enabled: false, ids: [] },
        image: { enabled: false },
        search: { enabled: false },
        decision: { enabled: !set.decision && judgeFits(found.gpus ?? [], speechNeed, found.sizes?.decision) }, // the window's rule, beside the speech AI chosen or set now
        ...lastOptions(found), keepLoaded: KEEP_LOADED, // T305: the [Detailed settings] of the last run (lan, installer)
        kept: keptOf(found, current), // T309: the local AI set up already, counted on the GPUs before the parts chosen
    };
}
/**
 * T309 (every local AI on a GPU that holds it): the lighter choices [Auto setup] asks for, in turn, when the setup says the parts
 * chosen do not fit on this PC's GPUs with what is set up already (errorGpuRoom): without the judge, then the Embedding models of
 * the smallest sizes, then without the Embedding of pictures. Each with its parts as the screens list them.
 */
function lighterOf(found, speech, models, choices) {
    const smallest = smallestOf(found.sizes ?? {}, models);
    const noJudge = { ...choices, decision: { enabled: false } };
    const small = { ...noJudge, embedding: { ...choices.embedding, size: smallest.embedding.id }, vlEmbedding: { ...choices.vlEmbedding, size: smallest.vl.id } };
    const noVl = { ...small, vlEmbedding: { ...small.vlEmbedding, enabled: false } };
    return [[noJudge, models], [small, smallest], [noVl, smallest]]
        .filter(([lighter]) => JSON.stringify(lighter) !== JSON.stringify(choices))
        .map(([lighter, named]) => ({ choices: lighter, parts: partsOf(speech, lighter, named, found.sizes?.decision) }))
        .filter((item) => item.parts.length);
}
/** lighterOf: the smallest size of each Embedding the diagnosis offers ({ embedding, vl }: id and label), else the one chosen. */
function smallestOf(sizes, models) {
    const first = (list, chosen) => (list?.[0] ? { id: list[0].id, label: list[0].label } : chosen);
    return { embedding: first(sizes.embedding, models.embedding), vl: first(sizes.vlEmbedding, models.vl) };
}

/** The steps of the setup each part is set up by (the plan's terms carry their step). */
const STEPS_OF = Object.freeze({ llm: SPEECH_STEPS, embedding: ["embedding"], vlEmbedding: ["vlEmbedding"], decision: ["decision"] });
/**
 * The rows of the box's table: the programs the plan installs (each once; llama.cpp with its build's download when it was told),
 * then each part with what it is for, its download (`downloads`: { label, bytes }; null: nothing to download, or not known) and the
 * licenses of its step that are not programs.
 */
export function rowsOf(parts, terms, downloads) {
    const programs = [...new Map(terms.filter((item) => item.program).map((item) => [item.url, item])).values()]
        .map((item) => ({ name: item.name.split(" (")[0], use: "autoUse_program", licenses: [item], ifMissing: item.ifMissing === true }))
        .map((row) => ({ ...row, size: downloads.find((item) => item.label === row.name)?.bytes ?? null })); // llama.cpp's build, when its size was told
    const models = parts.map((part) => ({
        name: part.label, part: part.kind, use: `autoUse_${part.kind}`, size: downloads.find((item) => item.label === part.label)?.bytes ?? null,
        licenses: terms.filter((item) => !item.program && STEPS_OF[part.kind].includes(item.step)), ifMissing: false,
    }));
    return [...programs, ...models];
}

/** Whether a part was set up: every step of it in the run's results (`steps`: { id, ok }) ended well (none of it: not known, null). */
export function partOk(part, steps) {
    const mine = steps.filter((step) => STEPS_OF[part.kind].includes(step.id));
    return mine.length ? mine.every((step) => step.ok) : null;
}
/** A build by its name ("CUDA 13 (NVIDIA)", "Vulkan / NPU"): `running` is one of detect's llama.roles ({ kind, device }; kind "auto": the build for any GPU, `anyGpu`). */
export function buildName(running, anyGpu) {
    if (!running) return "";
    return kindName(running.kind === "auto" ? anyGpu : running.kind) + (running.device ? ` / ${deviceName(running.device)}` : "");
}
/** The build each llama-server setup runs by its part (detect's llama.roles: [{ role, kind, device }], role = the part's kind): { llm: "CUDA 13 (NVIDIA)", ... }. */
export function buildsOf(roles, anyGpu) {
    return Object.fromEntries((roles ?? []).map((item) => [item.role, buildName(item, anyGpu)]).filter(([, name]) => name));
}
/** The llama.cpp builds that did not work in the run's log lines ("The llama.cpp build <id> did not work:"), by their ids. */
export function failedBuilds(lines) {
    return lines.map((line) => /The llama\.cpp build (\S+) did not work:/u.exec(line)?.[1]).filter(Boolean);
}
/** How far the progress line says the step is (0 to 1: its first "<n>%", else 0). */
export function fractionOf(progress) {
    const match = /(\d{1,3}(?:\.\d+)?)\s*%/u.exec(String(progress ?? ""));
    return match ? Math.min(Number(match[1]) / 100, 1) : 0;
}

/**
 * What [Auto setup] sets up on this PC (the 0.9.73 audit's A73-01: only the roles not set up, each told apart by setNow): { choices,
 * parts, set, lighter } (parts: what the screens list, { kind, label }; set: the roles set up when it was planned; lighter: T309, the
 * lighter choices asked for in turn when these do not fit on the GPUs, lighterOf), or { unknown: true } when
 * the current settings are not read (A73-02: nothing is planned), or { cannot: true } when the speech AI is not set and this PC's
 * GPU takes no speech model, or { nothing: true } when every role is set already.
 */
export function autoChoices(found, current) {
    const set = setNow(found, current);
    if (!set) return { unknown: true }; // A73-02: what is set now is not known: nothing is planned
    const speech = set.llm ? null : speechChoices(found, current);
    if (!set.llm && !speech) return { cannot: true };
    const models = embeddingsOf(found);
    const choices = choicesOf(found, current, speech, models, set);
    const parts = partsOf(speech, choices, models, found.sizes?.decision);
    return parts.length ? { choices, parts, set, lighter: lighterOf(found, speech, models, choices) } : { nothing: true };
}

/**
 * T329: [Auto setup]'s choices (autoChoices) without the steps that take from a place not reached now (`steps`: their ids): those
 * steps are not chosen, and a part all of whose chosen steps are among them is not listed. The lighter choices alike.
 */
export function withoutSteps(chosen, steps) {
    const off = (asked) => ({
        ...asked,
        choices: { ...asked.choices, ...Object.fromEntries(steps.filter((id) => asked.choices[id]).map((id) => [id, { ...asked.choices[id], enabled: false }])) },
        parts: asked.parts.filter((part) => !STEPS_OF[part.kind].filter((id) => asked.choices[id]?.enabled).every((id) => steps.includes(id))),
    });
    return { ...off(chosen), lighter: (chosen.lighter ?? []).map(off) };
}

/** T329: [Auto setup]'s choices (and its lighter ones) taking the AI model files from another source (`source`: its address; "" for none). */
export function withSource(chosen, source) {
    if (!source) return chosen;
    const from = (asked) => ({ ...asked, choices: { ...asked.choices, otherSource: source } });
    return { ...from(chosen), lighter: (chosen.lighter ?? []).map(from) };
}

/**
 * T305 (the 0.9.73 audit's A73-01): each role set now, by its own source: the speech AI, the Embedding of words, of pictures and
 * the sparse one by models.json (local-current's `roles`), the judge by launch.json (the diagnosis' llama.roles). null: not known
 * (what is set now could not be read): [Auto setup] plans nothing then.
 */
export function setNow(found, current) {
    if (!current?.roles || !found) return null;
    return { ...current.roles, decision: judgeSetUp(found) };
}
/** The memory the speech AI set now on this PC takes (local-llm-choice.js speechNeedOf and serversHere); Infinity when one of its candidates is not known here. */
function speechNeedNow(found, current) { return speechNeedOf(found, serversHere(found, current?.llm)) ?? Infinity; }


/** T329: what is taken from a place, in the window's words: the programs that run the AI, or the AI models or the parts of its steps (ui-backend.js PLACES' kind). */
export function reachTakesOf(place, w) {
    return place.kind === "program" ? w("reachTakes_program") : w(`reachTakes_${place.kind}`, { steps: place.takes.join(", ") });
}
/**
 * T329: a place's result in the window's words, { ok, result, why }: reached; reached but refused (its status) or without the
 * file; or not reached, with where the request stopped as `why` (a line of its own).
 */
export function reachResultOf(place, w) {
    if (place.reached && place.noFile) return { ok: false, result: `✗ ${w("reachNoFile", { status: place.status })}`, why: null };
    if (place.reached) return place.refused ? { ok: false, result: `✗ ${w("reachRefused", { status: place.status })}`, why: null } : { ok: true, result: `✓ ${w("reachOk")}`, why: null };
    return { ok: false, result: `✗ ${w("reachNo")}`, why: w(`reachAt_${place.stoppedAt}`) };
}
/**
 * T329: what [Auto setup with what can be reached] still installs, each as "<what is taken> from <place>": the places that can
 * be used, with the steps left once the steps of the places that cannot be used are left out.
 */
export function reachLeftOf(reach, w) {
    const off = new Set(reach.filter((place) => place.unusable).flatMap((place) => place.steps));
    return reach.filter((place) => !place.unusable)
        .map((place) => ({ ...place, takes: [...new Set(place.taken.filter((one) => !off.has(one.step)).map((one) => one.title))] }))
        .filter((place) => place.takes.length)
        .map((place) => w("reachLeft", { place: place.name, takes: reachTakesOf(place, w) }));
}
/**
 * T329: a place that cannot be used, stage by stage, as the rows [what was checked, its result] of "Details": the name, the
 * connection (its port), TLS, the HTTPS answer, and where the place sends the request on for the files. ✓ before where it
 * stopped (the name with the count of its addresses), ✗ there with why, – after it (not checked).
 */
export function reachStageRows(place, w) {
    const order = ["name", "connect", "tls", "answer"];
    const at = place.sentOn ? order.length : place.reached ? order.indexOf("answer") : order.indexOf(place.stoppedAt);
    const why = place.reached ? `HTTP ${place.status}` : place.stoppedAt === "answer" ? w("reachAt_answer") : place.code === "ETIMEDOUT" ? w("reachTimedOut", { seconds: place.waited }) : w("reachStageFailed", { code: place.code });
    const after = (index) => `– ${w(index === at + 1 ? "reachNotChecked" : "reachSame")}`;
    const result = (stage, index) => (index > at ? after(index) : index === at ? `✗ ${why}` : stage === "name" && place.v4 !== null ? `✓ ${w("reachAddresses", { v4: place.v4, v6: place.v6 })}` : "✓");
    const rows = order.map((stage, index) => [w(`reachStage_${stage}`, { port: place.port }), result(stage, index)]);
    return [...rows, [w("reachStage_sentOn"), place.sentOn ? `✗ ${place.host}: ${why}` : after(order.length)]];
}
/** T329: [Copy the result]'s text: each place with its result, then the stages of each place that cannot be used. */
export function reachCopied(reach, unusable, w) {
    const said = reach.map((place) => { const { result, why } = reachResultOf(place, w); return `${place.name}: ${why === null ? result : `${result}: ${why}`}`; });
    const stages = unusable.flatMap((place) => ["", w("reachDetailOf", { name: place.name, host: place.asked }), ...reachStageRows(place, w).map((row) => row.join(": "))]);
    return [...said, ...stages].join("\n");
}
/**
 * The box at the top of the window: [Auto setup], what it does and what this PC has. `w` is the window's words, `el` its maker of elements; `actions` the window's
 * ({ plan, start, back, close, apiKeys }). Its views: the start, running and done in the box; from the press of [Auto setup] until the
 * run starts, a window over it (`ask`, so that it is seen at once that something is asked): checking, what it installs with the
 * licenses (one [Agree]), and why nothing can be started.
 */
export function autoSetupBox({ w, el, actions }) {
    const box = el("section", "local-servers-section local-auto");
    const view = el("div", "local-servers-section");
    const ask = el("dialog", "editor-dialog wide-dialog local-servers-dialog local-auto-ask"), asked = el("div", "editor-form");
    ask.append(asked);
    box.append(view, ask);
    let canLeave = true; // not while the run is being started: it would start all the same
    /** The window over the box with these (opened when it is not). */
    function inAsk(...children) {
        canLeave = true;
        asked.replaceChildren(...children);
        if (!ask.open) ask.showModal();
        ask.scrollTop = 0;
    }
    function closeAsk() { ask.close(); asked.replaceChildren(); }
    /** The window over the box closed before anything was started: what was planned or agreed to is dropped. */
    function leaveAsk() {
        closeAsk();
        actions.back();
    }
    ask.addEventListener("cancel", (event) => { event.preventDefault(); if (canLeave) leaveAsk(); });
    const row = (...children) => { const node = el("div", "dialog-title-row"); node.append(...children); return node; };
    /** A row of buttons at the end of the box. */
    const buttons = (...children) => { const node = el("div", "dialog-actions"); node.append(...children); return node; };
    const primary = (key) => { const node = el("button", "small-button primary local-auto-button", w(key)); node.type = "button"; return node; };
    const plain = (key) => { const node = el("button", "ghost-button", w(key)); node.type = "button"; return node; };

    /** This PC's GPUs with their memory ("" when none was found). */
    const gpusOf = (found) => (found?.gpus ?? []).map((gpu) => (gpu.memoryMiB ? `${gpu.name} (${w("autoGb", { gb: Math.round(gpu.memoryMiB / 1024) })})` : gpu.name)).join(", ");

    /** The start: [Auto setup], or [Set up the rest automatically] once something is set (T305: `current`, what is set now). */
    function start(found, current = null) {
        const set = setNow(found, current);
        const some = Boolean(set && Object.values(set).some(Boolean));
        const go = primary(some ? "autoSetUpRest" : "autoSetUp");
        const text = el("div", "local-auto-text");
        text.append(el("p", "form-note", w(some ? "autoIntroRest" : "autoIntro")));
        const build = found?.llama?.system && found.llama.auto ? kindName(found.llama.auto) : ""; // T304's automatic order, its first
        if (found) text.append(el("p", "form-note", w(build ? "autoThisPcBuild" : "autoThisPc", { gpu: gpusOf(found) || w("autoNoGpu"), build })));
        go.addEventListener("click", () => { void actions.plan(); });
        view.replaceChildren(row(go, text));
    }
    /** Pressed: shown at once, until what it installs is known (this PC, the places it downloads from, the licenses: it may take a minute). */
    function checking() {
        const line = el("p", "form-note", w("autoChecking"));
        line.setAttribute("role", "status");
        inAsk(el("h3", "local-servers-status", w("autoSetUp")), line, el("progress", "local-auto-bar"), backOnly());
    }
    /** Agreed to, until the run has started: this PC is looked at again (it can be left), then the run is started (`sent`: it cannot). */
    function starting(sent) {
        const title = el("h3", "local-servers-status", w("autoRunningTitle"));
        title.setAttribute("role", "status");
        inAsk(title, el("p", "form-note", w("autoStepPc")), el("progress", "local-auto-bar"), sent ? buttons() : backOnly());
        canLeave = !sent;
    }
    /** [Cancel] alone, which closes the window over the box. */
    function backOnly() {
        const no = plain("autoBack");
        no.addEventListener("click", leaveAsk);
        return buttons(no);
    }
    function nothing() {
        const close = plain("close");
        close.addEventListener("click", leaveAsk);
        inAsk(el("p", "form-note", w("autoNothing")), buttons(close));
    }
    function cannot(found) {
        const keys = primary("autoApiKeys"), close = plain("close");
        keys.addEventListener("click", ownKeys);
        close.addEventListener("click", leaveAsk);
        const system = found?.memory?.systemMiB;
        inAsk(el("h3", "local-servers-status", w("autoCannotTitle")),
            el("p", "form-note", w("autoCannotMessage", { gpu: gpusOf(found) || w("autoGpuNone"), memory: system ? Math.round(system / 1024) : "?" })), buttons(close, keys));
    }
    /** The way to the API keys, which closes both windows. */
    function ownKeys() { leaveAsk(); actions.apiKeys(); }
    /**
     * T329: a place the plan takes from cannot be used now (`reach`: each place asked, `at`: when): which, what is taken from it,
     * where the request stopped. [Check again] plans again (nothing is remembered). What can be done: `only` (when something is
     * left) plans without the steps of those places; another source of the same AI model files (`source`: the address in use;
     * offered when the place is Hugging Face or that source) plans with the address typed; a local LLM of the user's own, with the
     * way to its settings. Under "Details", each stage of the request to each such place, and [Copy the result].
     */
    function unreached({ reach, at, seconds, only, source = "" }) {
        const unusable = reach.filter((place) => place.unusable); // ui-backend.js placeShown says which (R13)
        const table = el("table", "local-auto-table");
        table.append(reachRow(w("reachPlace"), w("reachTakes"), w("reachResult")));
        let above = null;
        for (const place of reach) {
            const takes = reachTakesOf(place, w);
            table.append(reachRow(place.name, takes === above ? w("reachSame") : takes, reachCell(place)));
            above = takes;
        }
        const close = plain("close"), again = plain("reachAgain"), more = el("button", "ghost-button", `${w("reachDetail")} ▾`);
        const detail = reachDetail(reach, unusable);
        more.type = "button"; more.setAttribute("aria-expanded", "false");
        more.addEventListener("click", () => { detail.hidden = !detail.hidden; more.setAttribute("aria-expanded", String(!detail.hidden)); });
        close.addEventListener("click", leaveAsk);
        again.addEventListener("click", () => { void actions.plan([], source); });
        const checked = el("div", "dialog-title-row local-auto-row");
        checked.append(again, more, el("span", "form-note", w("reachChecked", { time: screenTime(at, { hour: "numeric", minute: "numeric", second: "numeric" }), seconds })));
        inAsk(el("h3", "local-servers-status error", w("reachTitle")),
            el("p", "form-note warning local-servers-warnings", w("reachSome", { count: unusable.length, total: reach.length })), table, checked,
            el("h3", "local-servers-status", w("reachDo")), reachCanDo({ reach, unusable, only, source }), detail, buttons(close));
    }
    /** "Details" (closed until its button is pressed): each place that cannot be used, stage by stage in a table, the note, and [Copy the result]. */
    function reachDetail(reach, unusable) {
        const detail = el("div"), copy = plain("reachCopy");
        detail.hidden = true;
        for (const place of unusable) {
            const stages = el("table", "local-auto-table");
            stages.append(reachRow(w("reachStageHead"), w("reachResult")), ...reachStageRows(place, w).map((row) => reachRow(...row)));
            detail.append(el("h3", "local-servers-status", w("reachDetailOf", { name: place.name, host: place.asked })), stages);
        }
        copy.addEventListener("click", () => { void navigator.clipboard?.writeText(reachCopied(reach, unusable, w)); });
        detail.append(el("p", "form-note", w("reachNote")), copy);
        return detail;
    }
    /** What can be done about the places not reached, numbered: only what is reached, another source of the AI model files, a local LLM of one's own. */
    function reachCanDo({ reach, unusable, only, source }) {
        const list = el("ol", "local-auto-do");
        const item = (text, ...children) => { const li = el("li"); li.append(el("p", "form-note", text), ...children); list.append(li); };
        if (only) { const go = primary("reachOnly"); go.addEventListener("click", () => { void only(); }); item(w("reachOnlyLine", { left: reachLeftOf(reach, w).join(", ") }), go); }
        if (unusable.some((place) => place.id === "huggingface" || place.id === "other")) item(w("reachOther"), reachSourceRow(source), el("p", "form-note", w("reachOtherNote")));
        const keys = plain("reachOwnUrl");
        keys.addEventListener("click", ownKeys);
        item(w("reachOwn"), keys);
        return list;
    }
    /** The address of another source and [Check and use]: the plan again with it (an empty address: without one). */
    function reachSourceRow(source) {
        const input = el("input", "local-auto-source"), use = plain("reachOtherUse");
        input.type = "url"; input.placeholder = "https://"; input.value = source; input.setAttribute("aria-label", w("reachOther"));
        use.addEventListener("click", () => { void actions.plan([], input.value.trim()); });
        const node = el("div", "dialog-title-row local-auto-row"); node.append(input, use);
        return node;
    }
    const reachRow = (...cells) => { const row = el("tr"); row.append(...cells.map((cell) => { const td = el("td"); td.append(cell); return td; })); return row; };
    /** A place's result as the table's cell: reached, or not with why on a line of its own. */
    function reachCell(place) {
        const { ok, result, why } = reachResultOf(place, w), cell = el("div");
        cell.append(el("strong", ok ? "" : "local-servers-message error", result));
        if (why !== null) cell.append(el("div", "form-note local-servers-message error", why));
        return cell;
    }
    /**
     * What it installs (`parts`), the licenses and terms of the plan (`terms`: name, terms, url, ifMissing, text), the disks (`disks`),
     * each download (`downloads`), the diagnosis (`found`: llama.cpp's build) and llama.cpp's download (`program`, A73-03: here already,
     * or what is not known before is said, not counted as known). `lan`: used from other PCs, for which Windows asks during the run.
     */
    function agree({ parts, terms = [], disks = [], downloads = [], found = null, program = null, lan = false }) {
        const build = found?.llama?.system ? found.llama.auto : null; // the llama.cpp build of its row (T304's automatic order, its first)
        const texts = licenseTexts(terms);
        const table = el("table", "local-auto-table");
        for (const row of rowsOf(parts, terms, downloads)) table.append(tableRow(row, texts, build));
        const room = roomOf(disks, program);
        const yes = primary("autoAgree"), no = plain("autoBack");
        yes.disabled = disks.some((disk) => disk.level === "short");
        yes.addEventListener("click", () => { void actions.start(); });
        no.addEventListener("click", leaveAsk);
        inAsk(el("h3", "local-servers-status", w("autoPlanTitle")), table, room, ...askedLater(lan, found), el("p", "form-note", w("autoNotIncluded")),
            el("p", "local-servers-field-title", w("autoLicenses")), texts.frame, el("p", "form-note", w("autoLicensesNote")), buttons(no, yes));
    }
    /** What is asked after [Agree], said before it: used from other PCs (`lan`), Windows asks for an administrator for its firewall's rule. */
    function askedLater(lan, found) {
        return lan && found?.platform === "win32" ? [el("p", "form-note warning", w("autoAdminNote", { lan: w("lan") }))] : [];
    }
    /** The disks' lines, and (A73-03) a line when llama.cpp's download makes the peak larger (unpacked) or unknown. */
    function roomOf(disks, program) {
        const room = el("div");
        for (const disk of disks) {
            const line = w("autoDisk", { need: disk.downloadGb ?? disk.needGb, free: disk.freeGb ?? "?", dir: disk.dir, peak: disk.needGb });
            room.append(el("p", `form-note local-servers-message${disk.level === "short" ? " error" : ""}`, line));
        }
        const note = program?.why ? "autoPeakUnknown" : program && !program.here ? "autoPeakUnpack" : null;
        if (note) room.append(el("p", "form-note", w(note)));
        return room;
    }
    /** One row of the table: the name, what it is for, its download ("-": none, or not known), its licenses (each to its text in the frame). */
    function tableRow(row, texts, build) {
        const tr = el("tr"), licenses = el("td");
        for (const item of row.licenses) licenses.append(texts.linkTo(item));
        const name = el("td", "", row.part ? w("autoPartLine", { part: w(`autoPart_${row.part}`), label: row.name }) : row.name === "llama.cpp" && build ? w("autoProgramBuild", { name: row.name, build: kindName(build) }) : row.name);
        if (row.ifMissing) name.append(el("span", "form-note", ` ${w("termsIfMissing")}`));
        tr.append(name, el("td", "", w(row.use)), el("td", "local-auto-size", row.size === null ? "-" : gbText(w, row.size)), licenses);
        return tr;
    }
    /**
     * The frame of the full texts, one after another (each thing once: the same license file once), and a link of the table to
     * the place of one in it. A thing whose text could not be had: its link, and why.
     */
    function licenseTexts(terms) {
        const frame = el("div", "local-auto-texts"), places = new Map();
        for (const item of terms) {
            const key = item.url || item.name;
            if (places.has(key)) continue;
            const section = el("section"), link = el("a", "", w("autoLicenseLine", { name: item.name, terms: item.terms }));
            link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer";
            section.append(el("h4", "", ""), item.text ? el("pre", "", item.text) : el("p", "form-note", w("autoTextMissing", { why: item.textError || "" })));
            section.firstChild.append(link);
            frame.append(section); places.set(key, section);
        }
        const linkTo = (item) => {
            const link = el("a", "", item.terms); link.href = item.url;
            link.addEventListener("click", (event) => { event.preventDefault(); places.get(item.url || item.name)?.scrollIntoView({ block: "nearest" }); });
            return link;
        };
        return { frame, linkTo };
    }
    /** A list of marked lines ("✓", "●", "○", "✗"), each with a note under it ("": none). */
    function marked(items) {
        const list = el("ul", "local-auto-steps");
        for (const { mark, text, note } of items) {
            const line = el("li", "local-auto-step");
            line.append(el("span", "local-auto-mark", mark), el("span", "", text));
            if (note) line.append(el("div", "form-note", note));
            list.append(line);
        }
        return list;
    }
    /**
     * Running: looking at this PC (done), each step of the run (`steps`: { title }; `ended`: the exit codes of those that ended,
     * in order) with the progress line under the one running, setting Yaori, a bar of the whole and [Stop]. The window over the box closes.
     */
    function running({ found, steps = [], ended = [], progress = "" }) {
        const items = [{ mark: "✓", text: w("autoStepPc"), note: gpusOf(found) }];
        steps.forEach((step, index) => {
            if (index < ended.length) items.push({ mark: ended[index] === 0 ? "✓" : "✗", text: step.title, note: "" });
            else items.push({ mark: index === ended.length ? "●" : "○", text: step.title, note: index === ended.length && progress !== step.title ? progress : "" });
        });
        items.push({ mark: ended.length >= steps.length ? "●" : "○", text: w("autoStepSet"), note: "" });
        closeAsk();
        if (!view.contains(shownRun?.bar)) shownRun = runView();
        shownRun.list.replaceChildren(...marked(items).children);
        shownRun.bar.max = steps.length + 1;
        shownRun.bar.value = Math.min(ended.length + (ended.length < steps.length ? fractionOf(progress) : 0), shownRun.bar.max);
    }
    let shownRun = null; // the list and the bar of the run the box shows
    /** The box of a run, put up once: its state comes again every second, and [Stop] stays the same button (a press is not lost, nor its place for the keys). */
    function runView() {
        const list = marked([]), bar = el("progress", "local-auto-bar"), stop = plain("cancel");
        stop.addEventListener("click", () => { void actions.stop(); });
        view.replaceChildren(el("h3", "local-servers-status", w("autoRunningTitle")), list, bar, el("p", "form-note", w("autoResumeNote")), buttons(stop));
        return { list, bar };
    }
    /**
     * The end: each part with whether it was set up (`parts`, by the run's `steps`; one run by llama-server, as the plan's steps
     * `planned` mark it, with the llama.cpp build it runs: `builds` by part), the builds that did not work and the one it runs instead (`failed`: their ids), then, when it did not
     * finish, the run's lines; [Close] or, when it did not finish, [Try again]. Nothing started (the window over the box still open): its title and lines there.
     */
    function done({ title, lines, ok, parts = [], steps = [], planned = [], builds = {}, failed = [] }) {
        const close = plain("close"), again = primary("autoAgain");
        const show = ask.open ? inAsk : (...children) => view.replaceChildren(...children);
        close.addEventListener("click", ask.open ? leaveAsk : () => actions.close());
        again.addEventListener("click", () => { void actions.plan(); });
        const kept = steps.flatMap((step) => step.kept ?? []); // T329: files of this device that were not the published ones, kept beside by the run
        show(...doneShown({ title, lines, ok }, doneItems(parts, steps, builds, planned), failed, builds), ...(kept.length ? [el("p", "form-note", w("updatesKeptOwn", { files: kept.join(", ") }))] : []), buttons(...(ok ? [close] : [close, again])));
    }
    /** What the end shows above its buttons: its title, the note when it finished, the parts (`items`), the builds that did not work, the run's lines when it did not finish. */
    function doneShown({ title, lines, ok }, items, failed, builds) {
        const build = [...new Set(Object.values(builds))].join(", "); // the builds the servers run now (each part falls back on its own)
        const shown = [el("h3", `local-servers-status${ok ? "" : " error"}`, ok ? w("autoDoneTitle") : title)];
        if (ok) shown.push(el("p", "form-note", w("autoDoneNote")));
        if (items.length) shown.push(marked(items));
        if (failed.length && build) shown.push(el("p", "form-note", w("autoFellBack", { failed: [...new Set(failed)].map(kindName).join(", "), build })));
        if (!ok || !items.length) shown.push(el("p", "form-note local-auto-lines", lines.join("\n")));
        return shown;
    }
    /** The end's lines: each part of the run with ✓ or ✗, under it its model (with its llama.cpp build, `builds`, when llama-server runs it). */
    function doneItems(parts, steps, builds, planned) {
        return parts.map((part) => ({ part, set: partOk(part, steps) })).filter((item) => item.set !== null).map(({ part, set }) => ({
            mark: set ? "✓" : "✗", text: w(`autoPart_${part.kind}`), note: set && builds[part.kind] && byLlama(part, steps, planned) ? w("autoPartBuild", { label: part.label, build: builds[part.kind] }) : part.label,
        }));
    }
    /** Whether a part was set up by a step of the run that a llama-server runs (`planned`: the plan's steps, `llama` marking those; the balancer's is Ollama's). */
    const byLlama = (part, steps, planned) => steps.some((step) => step.ok && STEPS_OF[part.kind].includes(step.id) && planned.some((item) => item.id === step.id && item.llama));
    return { box, start, checking, starting, nothing, cannot, unreached, agree, running, done };
}
