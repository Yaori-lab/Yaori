// v0.8.19.161 (the local LLM candidates for this PC — its UI language, its chats' languages and its GPU —
// listed, a switch between the recommended ones and every candidate, up to three installed at once): which candidates the
// window of the local servers recommends and in what order it lists them. The candidates come from servers/local
// (llm-catalog.js forWindow: `tag` when Ollama can install it here, else `reason`; `fits` when this PC's memory takes it), the
// languages from Akane Chat (/api/admin/local-current `languages`: the UI language, then the chats'). Akane Chat and Heaven's
// Door ship this file byte for byte. No DOM here. v0.8.19.162: three pull-downs, each kept apart (keptChoices), in groups.
// v0.8.19.195: as many pull-downs as the window's [+] adds (canAddPick); a model as released by a Chinese company
// (llm-catalog.json `censorship: "prc"`: trained under the Chinese state's censorship) is never recommended and comes last of
// "Other candidates" (until 0.8.19.194 the shipped Qwen3.5 led the recommended ones).

const orderIn = (entry, language) => entry.languages.find((item) => item.language === language)?.order ?? Infinity;
const censored = (entry) => entry.censorship === "prc";
const canTake = (entry) => Boolean(entry.tag) && entry.fits === true;
const recommendable = (entry) => canTake(entry) && !censored(entry); // v0.8.19.195

/** The languages to recommend for, each once: the UI language, then the chats' ("multi": the multilingual candidates). */
export function choiceLanguages(languages) {
    const list = [languages?.ui, ...(Array.isArray(languages?.chats) ? languages.chats : [])].filter((item) => typeof item === "string" && item);
    return [...new Set(list)];
}

/**
 * The recommended candidates in the list's order that Ollama can install here and this PC's memory takes: v0.8.19.162 (for
 * Auto and Japanese the multilingual ones are the strongest candidates) the multilingual ones first (the shipped Qwen3.5 and Gemma 4
 * before the table's), then each language's in turn (until 0.8.19.161 the multilingual ones only when no language had one).
 */
export function recommendedCandidates(list, languages) {
    const entries = Array.isArray(list) ? list : [];
    const chosen = [];
    const take = (language) => {
        const own = entries.filter((entry) => recommendable(entry) && Number.isFinite(orderIn(entry, language))).sort((a, b) => orderIn(a, language) - orderIn(b, language));
        for (const entry of own) if (!chosen.includes(entry)) chosen.push(entry);
    };
    for (const language of ["multi", ...choiceLanguages(languages)]) take(language);
    return chosen;
}

/** The rows the window shows: the recommended ones (all: then every other candidate in the list's order, v0.8.19.195: the censored ones last), each marked. */
export function candidateRows(list, languages, all) {
    const recommended = recommendedCandidates(list, languages);
    const rows = recommended.map((entry) => ({ entry, recommended: true }));
    if (all) rows.push(...otherCandidates(list, recommended).map((entry) => ({ entry, recommended: false })));
    return rows;
}
/** v0.8.19.195: the candidates not recommended, in the list's order, those under the Chinese state's censorship after all the others. */
export function otherCandidates(list, recommended) {
    const others = (Array.isArray(list) ? list : []).filter((entry) => !recommended.includes(entry));
    return [...others.filter((entry) => !censored(entry)), ...others.filter(censored)];
}
/** v0.8.19.195: whether [+] can add a pull-down: every pull-down has a candidate, and another candidate Ollama can install is left. */
export function canAddPick(values, rows) {
    const left = rows.filter((row) => row.entry.tag && !values.includes(row.entry.id));
    return values.every(Boolean) && left.length > 0;
}

/** v0.8.19.162: each pull-down's choice after a change of the list: kept when the list still offers it and Ollama can install it, else none (""). */
export function keptChoices(values, rows) {
    const shown = new Set(rows.filter((row) => row.entry.tag).map((row) => row.entry.id));
    return values.map((id) => (shown.has(id) ? id : ""));
}

/** v0.8.19.162: the pull-downs' groups: the recommended candidates, then (every candidate shown) the others; an empty group is left out. */
export function candidateGroups(rows) {
    return [{ key: "candidatesGroupRecommended", rows: rows.filter((row) => row.recommended) }, { key: "candidatesGroupOthers", rows: rows.filter((row) => !row.recommended) }].filter((group) => group.rows.length);
}

/** The sizes of Qwen3-Embedding and (T162) Qwen3-VL-Embedding the setup takes (servers/local setup-qwen-embedding.js, setup-qwen-vl-embedding.js). */
export const EMBEDDING_SIZES = ["0.6b", "4b", "8b"];
export const VL_EMBEDDING_SIZES = ["2b", "8b"];
/** T305 (out of local-servers.js, for [Auto setup] too): the sizes offered first, the diagnosis' advice (`recommended`) when it is one of them. */
export function embeddingSizesOf(advice) {
    return { embedding: EMBEDDING_SIZES.includes(advice?.embeddingSize) ? advice.embeddingSize : "4b", vl: VL_EMBEDDING_SIZES.includes(advice?.vlEmbeddingSize) ? advice.vlEmbeddingSize : "2b" };
}
/** T305 (out of local-servers.js): the GPUs (of `gpus`) that hold a speech model of `needMiB`: two or more, the balancer is used. */
export function gpusTaking(gpus, needMiB) {
    return needMiB > 0 ? gpus.filter((gpu) => (gpu.memoryMiB ?? 0) >= needMiB).map((gpu) => gpu.index) : [];
}
/**
 * T131 (out of local-servers.js by T305): whether the judge (`judge`: its needMiB) fits on the largest GPU beside a speech model of
 * `needMiB` (on the CPU alone an answer takes seconds, too long before a reply).
 */
export function judgeFits(gpus, needMiB, judge) {
    return Boolean(judge) && needMiB > 0 && Number.isFinite(needMiB) && largestGpuMiB(gpus) >= needMiB + judge.needMiB;
}
/** T305: the memory of the largest GPU (MiB; 0: none). */
/** T305: the steps of the setup that set up the speech AI (its shipped model alone on every GPU, or the candidates): the window's and [Auto setup]'s. */
export const SPEECH_STEPS = Object.freeze(["llm", "catalog"]);
/** T305: whether the setups keep a model loaded (v0.8.19.199: always), in the window's choices and [Auto setup]'s. */
export const KEEP_LOADED = true;
export function largestGpuMiB(gpus) { return gpus.reduce((most, gpu) => Math.max(most, gpu.memoryMiB ?? 0), 0); }

/**
 * T305: the [Detailed settings] a setup starts with, the one rule of the window, [Auto setup] and [Install on this PC]: as chosen at
 * the last setup (the diagnosis' `state`: setup-state.js says what it is when nothing is kept); no installer chosen: the one found.
 */
export function lastOptions(found) {
    const { lan, installer } = found.state.options;
    return { lan, installer: installer || (found.installer ?? "") };
}
