// T305 (the local AI set up with one button: the user presses [Auto setup] and agrees to the licenses, nothing else): the top of
// "Add local AI models". From what the diagnosis of this PC found (/api/admin/local-setup/detect) and what is set now
// (/api/admin/local-current) it chooses what the window would (autoChoices): the first recommended speech model this PC's memory
// takes (local-llm-choice.js, as the window's first pull-down), the balancer when the window would use it, the judge when it fits
// beside it, Qwen3-Embedding and Qwen3-VL-Embedding of the sizes the window offers first (the rules are local-llm-choice.js's, the window's own). A part that is set already is left as it is. Image
// generation and the Web search (Docker) are not in it (chosen under "Choose yourself"). The run is the window's own (the same
// terms, plan and run of /api/admin/local-setup): the llama.cpp build is chosen there (llama-server-setup.js: the build for the
// GPUs found, then the one every GPU runs). Akane Chat and Heaven's Door ship this file byte for byte. Every text is set as text.
import { embeddingSizesOf, gpusTaking, judgeFits, judgeSetUp, keptOf, KEEP_LOADED, lastOptions, recommendedCandidates, serversHere, speechNeedOf, SPEECH_STEPS } from "./local-llm-choice.js";
import { deviceName, kindName } from "./llama-build.js";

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
 * then each part with what it is for, its download (`downloads`: { label, gb }; null: nothing to download, or not known) and the
 * licenses of its step that are not programs.
 */
export function rowsOf(parts, terms, downloads) {
    const programs = [...new Map(terms.filter((item) => item.program).map((item) => [item.url, item])).values()]
        .map((item) => ({ name: item.name.split(" (")[0], use: "autoUse_program", licenses: [item], ifMissing: item.ifMissing === true }))
        .map((row) => ({ ...row, size: downloads.find((item) => item.label === row.name)?.gb ?? null })); // llama.cpp's build, when its size was told
    const models = parts.map((part) => ({
        name: part.label, part: part.kind, use: `autoUse_${part.kind}`, size: downloads.find((item) => item.label === part.label)?.gb ?? null,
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


/**
 * The box at the top of the window: [Auto setup], what it does and what this PC has. `w` is the window's words, `el` its maker of elements; `actions` the window's
 * ({ plan, start, apiKeys }). Its views: the start, what it installs with the licenses (one [Agree]), running, done, cannot.
 */
export function autoSetupBox({ w, el, actions }) {
    const box = el("section", "local-servers-section local-auto");
    const view = el("div", "local-servers-section");
    box.append(view);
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
        go.disabled = !found;
        go.addEventListener("click", () => { void actions.plan(); });
        view.replaceChildren(row(go, text));
    }
    function nothing() {
        view.replaceChildren(el("p", "form-note", w("autoNothing")));
    }
    function cannot(found) {
        const keys = primary("autoApiKeys"), close = plain("close");
        keys.addEventListener("click", () => actions.apiKeys());
        close.addEventListener("click", () => actions.close());
        const system = found?.memory?.systemMiB;
        view.replaceChildren(el("h3", "local-servers-status", w("autoCannotTitle")),
            el("p", "form-note", w("autoCannotMessage", { gpu: gpusOf(found) || w("autoGpuNone"), memory: system ? Math.round(system / 1024) : "?" })), buttons(close, keys));
    }
    /**
     * What it installs (`parts`), the licenses and terms of the plan (`terms`: name, terms, url, ifMissing, text), the disks (`disks`),
     * each download (`downloads`), the diagnosis (`found`: llama.cpp's build) and llama.cpp's download (`program`, A73-03: here already,
     * or what is not known before is said, not counted as known).
     */
    function agree({ parts, terms = [], disks = [], downloads = [], found = null, program = null }) {
        const build = found?.llama?.system ? found.llama.auto : null; // the llama.cpp build of its row (T304's automatic order, its first)
        const texts = licenseTexts(terms);
        const table = el("table", "local-auto-table");
        for (const row of rowsOf(parts, terms, downloads)) table.append(tableRow(row, texts, build));
        const room = roomOf(disks, program);
        const yes = primary("autoAgree"), no = plain("autoBack");
        yes.disabled = disks.some((disk) => disk.level === "short");
        yes.addEventListener("click", () => { void actions.start(); });
        no.addEventListener("click", () => actions.back());
        view.replaceChildren(el("h3", "local-servers-status", w("autoPlanTitle")), table, room, el("p", "form-note", w("autoNotIncluded")),
            el("p", "local-servers-field-title", w("autoLicenses")), texts.frame, el("p", "form-note", w("autoLicensesNote")), buttons(no, yes));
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
        tr.append(name, el("td", "", w(row.use)), el("td", "", row.size === null ? "-" : w("autoGb", { gb: row.size })), licenses);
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
     * in order) with the progress line under the one running, setting Yaori, a bar of the whole and [Stop].
     */
    function running({ found, steps = [], ended = [], progress = "" }) {
        const items = [{ mark: "✓", text: w("autoStepPc"), note: gpusOf(found) }];
        steps.forEach((step, index) => {
            if (index < ended.length) items.push({ mark: ended[index] === 0 ? "✓" : "✗", text: step.title, note: "" });
            else items.push({ mark: index === ended.length ? "●" : "○", text: step.title, note: index === ended.length && progress !== step.title ? progress : "" });
        });
        items.push({ mark: ended.length >= steps.length ? "●" : "○", text: w("autoStepSet"), note: "" });
        const bar = el("progress", "local-auto-bar");
        bar.max = steps.length + 1;
        bar.value = Math.min(ended.length + (ended.length < steps.length ? fractionOf(progress) : 0), bar.max);
        const stop = plain("cancel");
        stop.addEventListener("click", () => { void actions.stop(); });
        view.replaceChildren(el("h3", "local-servers-status", w("autoRunningTitle")), marked(items), bar, el("p", "form-note", w("autoResumeNote")), buttons(stop));
    }
    /**
     * The end: each part with whether it was set up (`parts`, by the run's `steps`; one run by llama-server, as the plan's steps
     * `planned` mark it, with the llama.cpp build it runs: `builds` by part), the builds that did not work and the one it runs instead (`failed`: their ids), then, when it did not
     * finish, the run's lines; [Close] or, when it did not finish, [Try again]. A run that did not start (no steps): its title and lines.
     */
    function done({ title, lines, ok, parts = [], steps = [], planned = [], builds = {}, failed = [] }) {
        const close = plain("close"), again = primary("autoAgain");
        close.addEventListener("click", () => actions.close());
        again.addEventListener("click", () => { void actions.plan(); });
        view.replaceChildren(...doneShown({ title, lines, ok }, doneItems(parts, steps, builds, planned), failed, builds), buttons(...(ok ? [close] : [close, again])));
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
    return { box, start, nothing, cannot, agree, running, done };
}
