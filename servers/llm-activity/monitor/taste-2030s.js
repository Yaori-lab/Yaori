// T288 / T290 / T303: the 2030s taste, the night (taste-2030s.css): no table and no frames. Each Character is a cloud of light round
// a nucleus, the shape of its last utterance's prompt (an electron cloud's look; no wave function is computed): from the real call
// only (/api/state: its start, its first output and end, and its breath, src/call-breath.ts). T290's breath is kept as it was, its
// directions and distances the same: each part of the prompt is at the direction of where it comes from (14 directions round the
// clock, grouped), at a distance from the nucleus by the time since it was recorded (log, 1 minute to 2 years; faint shells at 1h,
// 1d, 1mo and 1y) or its kind's fixed place; the Character Card a ring at the nucleus, Other a faint haze near it. T303
// (an atom has not so many electrons, and many points cost CPU): a cloud is a few grains to a few dozen (GRAINS: 40 at most for the
// chosen Character, 16 for the small ones; their number grows with the log of the prompt's tokens), each a soft glow (one
// pre-rendered picture per colour, drawn scaled: no blur at each frame). Each part has at least one grain and the others by its
// share of the tokens; a grain's glow is the larger the more tokens it stands for (so the amount reads by the number and the size
// of the grains), its brightness the part's relevance. A call breathes: IN, each grain appears at its part's place and a spark of
// it is drawn from there into the nucleus, which swells with the share drawn in; WAIT, while no output came, the nucleus pulses;
// OUT, the cloud ripples outward while the reply streams (as much as it streams), then calms and settles to the input the model
// reported; a reply that does not stream: one release at its end. A Web search whose results came in flies in from outside,
// leaving a tuft at its place. T303 (the cloud stood still while the model thought and after the call, and looked frozen): in WAIT
// the cloud wavers gently the whole time (each grain drifts round its place within its part's spread, on its own slow phase, its
// glow breathing: a probability cloud's look, no wave function), coming in and going out smoothly; once the call ended the cloud
// shrinks into a point at the nucleus (SHRINK_FROM, SHRINK_MS) and is gone, leaving the quiet nucleus of a Character at rest (the
// cloud of before also thins where it is during a new utterance's IN). Frames are asked for only while a Character moves (a call,
// its shrinking): at rest nothing is drawn again but what an answer changed.
// One Character is always chosen (the one clicked, else, while the order is held (T345), its first, else the one speaking: its call running, of several the one whose call started
// last; else the one most recently active): large, with the 14 directions' names
// round it and its numbers beside it (the 7 functions' tokens in the mode shown, a running call's input as far as it was drawn in,
// and its Tell Tale's); the others small with their total, and the one under the pointer shows its numbers meanwhile. The Tell Tale (app.js's, kept by the page): a thin ring round the
// nucleus, its arc the output speed now (tokens a second of the operational day's seconds) and a tick and faint arc at its highest
// since it was put back (a click on the Character, Enter or Space; a new operational date). No frames while the page is hidden or
// the system asks for reduced motion (then drawn once at each answer, settled).
// T352 (the output was only words and the ring, which is its speed): a call's output is one light on a thin line from the nucleus, the
// larger and the further out the more tokens it has (drawOutputs), toward the direction of where the output goes (OUTPUT_TO: a reply
// to Conversation, a memory made to that memory); it and the input (the cloud, the sparks) are in the colour of the call's model,
// told apart by their shapes (the output's disc has an edge and a line, the input's grains neither). Its
// colours are the taste's variables (taste-2030s.css: the canvas reads them by name) and the models' inks (era-kit.js ERA.ink).
(() => {
    const { el, fmt } = ERA;
    const TAU = Math.PI * 2, HORIZON = 200;
    /** The 14 directions: clock degrees (0 at the top, clockwise), grouped, a gap between the groups; the kinds of call-breath.ts BREATH_SOURCE_KINDS in their order (R13: era-2030s test). */
    const GROUPS = [
        { name: "self", tint: "--h-dir-self", kinds: [["Deliberation", -30], ["CharaCard", -10], ["Identity", 10], ["ActiveContext", 30]] },
        { name: "conversation & memory", tint: "--h-dir-memory", kinds: [["Conversation", 70], ["RecentEpisodic", 90], ["LongTerm", 110], ["DirectChatArchive", 130]] },
        { name: "knowledge & outside", tint: "--h-dir-knowledge", kinds: [["SemanticK", 170], ["RAG", 190], ["Lorebook", 210], ["Attachment", 230], ["WebSearch", 250]] },
        { name: "future", tint: "--h-dir-future", kinds: [["Schedule", 300]] },
    ];
    const DIR = {};
    for (const group of GROUPS) for (const [kind, deg] of group.kinds) DIR[kind] = { deg, a: ((deg - 90) * Math.PI) / 180, tint: group.tint, group: group.tint.slice("--h-dir-".length) };
    /** Distance from the core: by time for the kinds that have one (log, 1 minute to 2 years), else fixed (T290's, the same: the card just outside the core). */
    const MAX_MINUTES = 2 * 525_600, R0 = 9;
    const timeR = (minutes) => 66 + (112 * Math.log10(1 + Math.max(0, minutes))) / Math.log10(1 + MAX_MINUTES);
    const NEAR = { CharaCard: R0 + 6, Identity: 44, Deliberation: 56, ActiveContext: 58, RAG: 150, Lorebook: 138, WebSearch: 205 };
    const SHELLS = [[60, "1h"], [1440, "1d"], [43_200, "1mo"], [525_600, "1y"]];
    /**
     * T303: a cloud's grains: 10 a decade of the prompt's tokens (from 40 tokens), at least GRAINS_LEAST and at most GRAINS for the
     * chosen (large) Character, SMALL_SHARE of that for a small one (at least 4); each part has one at least. A grain's glow: its
     * radius GLOW_R at its picture's size, the larger the more tokens it stands for (GLOW_SCALE: 0.75 at 100 tokens, +0.25 a decade).
     */
    const GRAINS = 40, GRAINS_LEAST = 6, SMALL_SHARE = 0.4, WEB_TOKENS = 700, GLOW_R = 28, SPRITE = 32;
    const GLOW_SCALE = (tokens) => clamp(0.75 + 0.25 * Math.log10(Math.max(1, tokens) / 100), 0.55, 1.6);
    /** T290's breath, the same: IN's length, a call's settling after its end, how long an ended call is kept, the release of a reply that did not stream. */
    const IN_MS = 3_600, SETTLE_MS = 1_200, KEEP_MS = 8_000, RELEASE_MS = 900;
    /** T303 (few grains): how fast OUT's ripple calms after the end (e^-SETTLE_DECAY a second; T290's was 3). */
    const SETTLE_DECAY = 4.5;
    /**
     * T303: after its call ended a cloud shrinks into a point at the nucleus: once it settled to the input the model reported and
     * a reply that did not stream was released (SHRINK_FROM), over SHRINK_MS, then it is gone. While a call waits for its output the cloud wavers, coming in and going out over WAVER_MS (no jump,
     * also when the page learnt of a phase late).
     */
    const SHRINK_FROM = RELEASE_MS, SHRINK_MS = 2_400, SHRINK_END = SHRINK_FROM + SHRINK_MS, WAVER_MS = 700;
    /** T303: light however long the model thinks: while every Character that moves only waits (its nucleus pulsing, its cloud wavering) a frame is drawn at most every CALM_FRAME_MS. */
    const CALM_FRAME_MS = 33;
    /** The Tell Tale's ring: its radius (just outside the card's ring) and the output speed of a full ring (tokens a second). */
    const TT_R = 27, TT_FULL = 150;
    /** T303: the opacity of the canvas's thin lines (the shells, the groups' arcs, the Tell Tale's track) and of its words (the shells' names) on the night. */
    const LINE_ALPHA = 0.42, WORD_ALPHA = 0.62;
    /**
     * T352: a call's output light: its level is the log of its tokens between OUT_FROM and OUT_TO (0 to 1; more stays at 1, inside the
     * picture), followed over OUT_EASE_MS (an estimate comes once a second); its distance and its radius grow with the level (the
     * units of the cloud). Outputs toward one direction at once stand side by side, OUT_ASIDE degrees apart (outPlaces), none of them
     * nearer than NAMES_CLEAR degrees to the names of the shells of time (1h to 1y, all at NAMES_DEG): a disc would cover them.
     */
    const OUT_FROM = 20, OUT_TO = 50_000, OUT_EASE_MS = 1_000, OUT_NEAR = 30, OUT_FAR = 140, OUT_R = 3, OUT_GROW = 24, OUT_ASIDE = 16, NAMES_DEG = 150, NAMES_CLEAR = 14;
    /**
     * T352: the direction each purpose's output goes to (every purpose the 2030s draws is here: era-2030s-output test). To none (null:
     * it goes nowhere but into the Character's own next step): whether and how it speaks, and the page's words translated.
     */
    const OUTPUT_TO = {
        Conversation: ["speech", "image_generation"], ActiveContext: ["active_context"], RecentEpisodic: ["recent_episodic"],
        LongTerm: ["long_memory_extract", "recall_firing", "deliberate_recall", "long_memory_document_embedding", "long_memory_query_embedding", "long_memory_recall_query_embedding"],
        Deliberation: ["deliberation_voice", "inner_talk_translation"], Attachment: ["deliberate_look", "picture_document_embedding", "picture_query_embedding"],
        WebSearch: ["deliberate_open", "research_discovery"], RAG: ["guide_sections", "rag_document_embedding", "rag_query_embedding"],
        SemanticK: ["semantic_revalidation", "semantic_interpretation", "autonomous_research", "semantic_extract", "research_interest",
            "semantic_knowledge_document_embedding", "semantic_recall_query_embedding", "semantic_knowledge_recall_query_embedding"],
        null: ["speech_intent", "ui_translation", "embedding_check"],
    };
    /**
     * T352: the pictures of a reply: how long after the call before it a picture (or the reply written again) may begin; how far a
     * picture goes while it is drawn (most of its way, slower and slower: nobody knows how long it takes); how long it takes to join
     * a light; how long the light stays as it is after the last of them; the square's half side; where the pictures of one reply
     * stand round its disc (degrees from its near side).
     */
    const JOIN_MS = SHRINK_END, JOINED_MS = JOIN_MS - SHRINK_FROM, DRAW_MS = 25_000, DRAW_WAY = 0.8, PICTURE_IN_MS = 800, PICTURE_HALF = 8, PICTURE_TURNS = [0, 60, -60, 120, -120, 180];
    const outputKinds = new Map(Object.entries(OUTPUT_TO).flatMap(([kind, purposes]) => purposes.map((purpose) => [purpose, DIR[kind] ? kind : null])));
    /** The places of the outputs toward a direction (rad), in the order they are taken: the direction itself, then its sides in turn, without those at the shells' names. */
    const outPlaces = (deg) => [0, -1, 1, -2, 2, -3, 3, -4, 4].map((aside) => deg + aside * OUT_ASIDE).filter((at) => Math.abs(at - NAMES_DEG) >= NAMES_CLEAR).map((at) => ((at - 90) * Math.PI) / 180);
    /** The two sizes of a Character's picture (CSS px) and its nucleus there: the chosen one large, the others small. */
    const SIZES = { large: { s: 1, w: 580, h: 490, cx: 272, cy: 240 }, small: { s: 0.52, w: 236, h: 236, cx: 118, cy: 118 } };
    let scene = null, chosen = null, clicked = null, hovered = null, latest = null;
    const placed = new WeakMap(); // a direction's name: how it is placed again (directionsOf)
    const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
    const ease = (p) => p * p * (3 - 2 * p);
    const mixed = (a, b, k) => a.map((value, i) => value + (b[i] - value) * k);
    /** The red, green and blue of a colour: a variable of the taste by its name ("--h-…"), or a colour the page computed (a model's ink). */
    const rgbOf = (() => {
        const kept = new Map(), probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        return (color) => {
            if (!kept.has(color)) {
                probe.clearRect(0, 0, 1, 1);
                probe.fillStyle = color.startsWith("--") ? getComputedStyle(document.documentElement).getPropertyValue(color).trim() : color;
                probe.fillRect(0, 0, 1, 1);
                kept.set(color, [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)]);
            }
            return kept.get(color);
        };
    })();
    /** A colour (as rgbOf, or its red, green and blue) at an opacity, for the canvas. */
    const rgba = (color, alpha) => { const [r, g, b] = Array.isArray(color) ? color : rgbOf(color); return `rgba(${r},${g},${b},${clamp(alpha)})`; };
    const unit = (color) => rgbOf(color).map((value) => value / 255);
    /** A model's ink (ERA.ink: its lightness held for the dark ground) as the page computes it, for the canvas (which reads no variables). */
    const inks = new Map();
    function inkOf(modelId) {
        const ink = ERA.ink(modelId);
        if (!inks.has(ink)) { scene.ink.style.setProperty("--c", ink); inks.set(ink, getComputedStyle(scene.ink).color); }
        return inks.get(ink);
    }
    /** What a model's calls are drawn in: its ink, or the light of a nucleus without one; the colour of a call is its model's. */
    const modelColor = (modelId) => (modelId ? inkOf(modelId) : "--h-light"), callColor = (call) => modelColor(call.record.modelId);
    const still = () => gaugeStill(); // app.js: the reduced motion the system asks for
    /** Numbers from a text, the same each time (a call's grains keep their places from one answer to the next). */
    function seeded(text) {
        let h = 2166136261;
        for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
    }
    const gauss = (rand) => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand()); };

    // ---- the calls and their breath (T290's, the same) ----
    /** Where a purpose is drawn: its axis's index (null: on no axis, not drawn). */
    function axisOf(state, purpose) {
        const k = state.monitor.axes.findIndex((axis) => axis.purposes.includes(purpose));
        return k < 0 ? null : k;
    }
    const callOf = (state, record) => {
        const breath = state.breath?.[record.callId] ?? null;
        return { id: record.callId, record, breath, t0: record.startedAt, firstOutputAt: breath?.firstOutputAt ?? null, endAt: record.completedAt ?? null };
    };
    /** A call's input as its breath tells it: its parts and Other add up to the input's estimate (call-breath.ts parseBreath). */
    const inputOf = (breath) => breath.sources.reduce((sum, source) => sum + source.estimatedTokens, breath.otherTokens);
    const told = (call) => Boolean(call.breath && (call.breath.sources.length || call.breath.otherTokens > 0));
    const latestOf = (calls) => calls.reduce((best, call) => (best === null || call.t0 > best.t0 ? call : best), null);
    const isPicture = (call) => call.record.purpose === "image_generation", isSpeech = (call) => call.record.purpose === "speech", isDone = (call) => call.record.status === "completed";
    /**
     * T352: the call before `call` in its utterance (null: `call` is its first). A Character writes its whole reply, draws its
     * pictures one after another, and, when its model sees images (or a picture failed), writes the reply once more; only then it
     * speaks (independent-character chat.ts makeImages, afterImagesMade). No ID tells which calls are one utterance's, so it is by
     * that order: each begins as the one before ended, at most JOIN_MS later. A speech goes on with an utterance only after a picture,
     * or after a writing once more that failed (tried again with the next model), and not when the Character thought of whether to
     * speak in between (that is its next utterance).
     */
    function callBefore(calls, call) {
        if (!isPicture(call) && !isSpeech(call)) return null;
        const last = latestOf(calls.filter((one) => (isPicture(one) || isSpeech(one)) && one.endAt !== null && one.t0 < call.t0 && one.endAt <= call.t0 && call.t0 - one.endAt <= JOIN_MS));
        if (last === null || isPicture(call) || isPicture(last)) return last && (isPicture(call) || !thoughtBetween(calls, last, call)) ? last : null;
        return !isDone(last) && callBefore(calls, last) !== null ? last : null;
    }
    const thoughtBetween = (calls, last, call) => calls.some((one) => one.record.purpose === "speech_intent" && one.t0 >= last.endAt && one.t0 <= call.t0);
    /** The first call of the utterance `call` is of. */
    function firstOf(calls, call) {
        for (let first = call; ;) {
            const before = callBefore(calls, first);
            if (before === null) return first;
            first = before;
        }
    }
    /** The calls of the utterance `call` is of, in their order. */
    function utteranceOf(calls, call) {
        const first = firstOf(calls, call);
        return calls.filter((one) => one === call || firstOf(calls, one) === first).sort((a, b) => a.t0 - b.t0);
    }
    /** The calls that breathe (running, or ended a moment ago), and those before them in their utterances (a picture stays with its reply, and both until the reply is written again). */
    function keptCalls(own, now) {
        const kept = new Set(own.filter((call) => call.endAt === null || now - call.endAt <= KEEP_MS));
        for (const call of kept) { const before = callBefore(own, call); if (before) kept.add(before); }
        return [...kept];
    }
    /**
     * A Character's calls that breathe now (running, or ended a moment ago: settling), its latest utterance whose prompt was told (its
     * cloud), and all its utterances whose prompt was told (T303: its cloud's call as this answer tells it).
     */
    function callsOf(state, character, now) {
        const own = [...state.telemetry.active, ...state.telemetry.recent].filter((record) => record.characterId === character.id && axisOf(state, record.purpose) !== null).map((record) => callOf(state, record));
        const utterances = own.filter(told);
        return { calls: keptCalls(own, now), utterance: latestOf(utterances), utterances };
    }
    /** The phase of a call at `now`: in (its prompt drawn in), wait, out (streaming), settle, done. */
    function phaseOf(call, now) {
        if (call.endAt !== null && now >= call.endAt) return now - call.endAt < SETTLE_MS ? "settle" : "done";
        if (call.firstOutputAt !== null && now >= call.firstOutputAt) return "out";
        return now - call.t0 < IN_MS ? "in" : "wait";
    }
    /**
     * A grain's times, as shares of IN_MS (the one constant): it appears at its place early in IN, its spark sets off by 0.55 of IN
     * and travels at most 0.44 of it (the farther, the later and the longer), so every spark is in before IN ends.
     */
    function timing(r, rand) {
        const far = Math.min(1, r / 214);
        return { appear: IN_MS * (0.1 * rand() + 0.07 * far), delay: IN_MS * (0.07 + 0.38 * rand() + 0.1 * far), dur: IN_MS * (0.24 + 0.12 * far + 0.08 * rand()), size: 1.1 + rand() * 1.1 };
    }
    /**
     * Where a part's grains are: its kind's fixed place, else by its time; a part that told no time is not put at any time (not
     * at the newest): its grains are spread along its whole direction.
     */
    function distanceOf(source) {
        const r0 = NEAR[source.kind] ?? (source.minutes === undefined ? null : timeR(Math.abs(source.minutes)));
        return r0 === null ? (rand) => timeR(0) + rand() * (timeR(MAX_MINUTES) - timeR(0)) : (rand) => r0 * (0.95 + rand() * 0.1);
    }
    /** T303: how many grains a cloud of `tokens` has at a size (10 a decade from 40 tokens, GRAINS_LEAST to GRAINS; a small picture SMALL_SHARE of it). */
    function grainsFor(tokens, sizeName) {
        const n = clamp(Math.round(10 * Math.log10(Math.max(1, tokens) / 40)), GRAINS_LEAST, GRAINS);
        return sizeName === "small" ? Math.max(4, Math.round(n * SMALL_SHARE)) : n;
    }
    /** T303: `n` grains shared among the parts: one each, the rest by their tokens (the largest remainders first). */
    function share(parts, n) {
        const counts = parts.map(() => 1), rest = Math.max(0, n - parts.length), sum = parts.reduce((all, part) => all + part.tokens, 0) || 1;
        const quotas = parts.map((part) => (part.tokens / sum) * rest);
        quotas.forEach((q, i) => { counts[i] += Math.floor(q); });
        let left = rest - quotas.reduce((all, q) => all + Math.floor(q), 0);
        for (const i of quotas.map((q, i) => i).sort((a, b) => quotas[b] % 1 - quotas[a] % 1 || a - b)) { if (left-- <= 0) break; counts[i]++; }
        return counts;
    }
    /**
     * A kind's grains: `n` of them, each standing for an equal share of the kind's tokens, at the source where that share falls (the
     * sources in their order, a seeded start: a large source has more of them), its place by the source's time and its brightness by
     * the source's relevance.
     */
    function kindGrains(kind, sources, n, rand) {
        const dir = DIR[kind], tokens = sources.reduce((sum, source) => sum + source.estimatedTokens, 0), grains = [], start = rand();
        for (let i = 0; i < n; i++) {
            let at = ((i + start) / n) * tokens, source = sources[0];
            for (const one of sources) { source = one; if ((at -= one.estimatedTokens) < 0) break; }
            const r = distanceOf(source)(rand);
            grains.push({ kind, a: dir.a + (rand() - 0.5) * 0.16, r, tokens: tokens / n, tint: dir.tint, alpha: source.relevance === undefined ? 0.75 : 0.35 + 0.65 * source.relevance, fly: true, ...timing(r, rand) });
        }
        return grains;
    }
    /** The ring of the Character Card at the core (no direction, no time; evenly round it): it lights and closes in while the prompt is drawn in, and stays. */
    function cardGrains(tokens, n, rand) {
        const turn = rand() * TAU;
        return Array.from({ length: n }, (_, i) => ({ kind: "CharaCard", a: turn + ((i + 0.3 * rand()) / n) * TAU, r: NEAR.CharaCard + gauss(rand) * 1.5, tokens: tokens / n, tint: "--h-card", alpha: 0.75, fly: false, born: 200 + rand() * 600 }));
    }
    /** Other: a faint haze near the core, no direction (evenly round it). */
    function hazeGrains(tokens, n, rand) {
        const turn = rand() * TAU;
        return Array.from({ length: n }, (_, i) => { const r = 42 + rand() * 24; return { kind: "Other", a: turn + ((i + 0.5 * rand()) / n) * TAU, r, tokens: tokens / n, tint: "--h-haze", alpha: 0.45, fly: true, ...timing(r, rand) }; });
    }
    /** A Web search's grains: a tuft at WebSearch's place, out past the horizon; each flies in from outside as its results came (`bornAt`). */
    function searchGrains(search, tokens, n, rand) {
        return Array.from({ length: n }, () => ({ kind: "WebSearch", a: DIR.WebSearch.a + (rand() - 0.5) * 0.1, r: NEAR.WebSearch + gauss(rand) * 4, from: 205 + rand() * 40, tokens: tokens / n,
            tint: DIR.WebSearch.tint, alpha: 0.75, fly: false, bornAt: search.at + rand() * 250, size: 1 + rand() * 1.4 }));
    }
    /**
     * T303: a call's grains at a size, made once for its breath (each part keeps its places: seeded by the call): the parts (the card,
     * each kind, Other, each Web search) share the grains (`share`), and each grain has its own slow phases of the wavering (j1, j2).
     */
    const grainCache = new Map();
    function grainsOfCall(call, sizeName = "large") {
        const breath = call.breath;
        if (!breath) return { grains: [], card: 0, total: 0 };
        const total = inputOf(breath), n = grainsFor(total, sizeName), id = `${call.id}|${n}`;
        const key = `${breath.sources.length}|${breath.otherTokens}|${breath.searches.length}`;
        if (grainCache.get(id)?.key === key) return grainCache.get(id);
        const kinds = new Map(), parts = [];
        for (const source of breath.sources) if (DIR[source.kind]) (kinds.get(source.kind) ?? kinds.set(source.kind, []).get(source.kind)).push(source);
        for (const [kind, sources] of kinds) parts.push({ kind, sources, tokens: sources.reduce((sum, source) => sum + source.estimatedTokens, 0) });
        if (breath.otherTokens > 0) parts.push({ kind: "Other", tokens: breath.otherTokens });
        breath.searches.forEach((search) => parts.push({ kind: "search", search, tokens: search.estimatedTokens ?? WEB_TOKENS }));
        const counts = share(parts, n), grains = [];
        parts.forEach((part, i) => {
            const rand = seeded(`${call.id}|${part.kind}|${part.search?.at ?? ""}|${counts[i]}`);
            if (part.kind === "CharaCard") grains.push(...cardGrains(part.tokens, counts[i], rand));
            else if (part.kind === "Other") grains.push(...hazeGrains(part.tokens, counts[i], rand));
            else if (part.kind === "search") grains.push(...searchGrains(part.search, part.tokens, counts[i], rand));
            else grains.push(...kindGrains(part.kind, part.sources, counts[i], rand));
        });
        grains.forEach((grain, i) => { grain.j1 = (i * 0.618034) % 1; grain.j2 = (i * 0.754878) % 1; });
        const made = { key, callId: call.id, grains, card: kinds.has("CharaCard") ? parts.find((part) => part.kind === "CharaCard").tokens : 0, total };
        grainCache.set(id, made);
        return made;
    }
    /** How far a grain's spark has come (0 to 1): by its own time, and all of it soon after the output began (the prompt was read). */
    function progressOf(grain, call, now) {
        const q = clamp((now - call.t0 - grain.delay) / grain.dur);
        return call.firstOutputAt !== null && now > call.firstOutputAt ? Math.max(q, clamp((now - call.firstOutputAt) / 400)) : q;
    }
    /** How far the Character Card's ring has melted into the core (0 to 1): all of it once the output began. */
    function ringShare(call, now) {
        return call.firstOutputAt !== null && now > call.firstOutputAt ? 1 : clamp((now - call.t0 - 900) / 1400);
    }
    /** The share of the call's input already drawn in (0 to 1; the chosen size's grains, the same for every picture). */
    function absorbed(call, now) {
        const made = grainsOfCall(call);
        if (!made.total) return call.endAt !== null || call.firstOutputAt !== null ? 1 : 0;
        let sum = made.card * ringShare(call, now);
        for (const grain of made.grains) if (grain.fly && progressOf(grain, call, now) >= 1) sum += grain.tokens;
        return sum / made.total;
    }

    // ---- a cloud: its grains, each a soft glow in its part's colour ----
    /** The parts of each kind the cloud holds, for the directions' names: their tokens (a Web search: how many). */
    function kindsOf(breath) {
        const kinds = {};
        for (const source of breath.sources) if (DIR[source.kind]) (kinds[source.kind] ??= { tokens: 0, searches: 0 }).tokens += source.estimatedTokens;
        if (breath.searches.length) (kinds.WebSearch ??= { tokens: 0, searches: 0 }).searches = breath.searches.length;
        return kinds;
    }
    /**
     * T303: a grain's glow, made once for each colour (a picture SPRITE px round, drawn scaled: no blur at each frame): a small white
     * heart, its colour round it, fading softly far out.
     */
    const sprites = new Map();
    function spriteOf(col) {
        const [r, g, b] = col.map((v) => Math.round(clamp(v) * 255)), key = `${r},${g},${b}`;
        if (sprites.has(key)) return sprites.get(key);
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), glow = ctx.createRadialGradient(SPRITE, SPRITE, 0, SPRITE, SPRITE, SPRITE);
        canvas.width = canvas.height = SPRITE * 2;
        const white = unit("--h-white").map((v) => v * 255), at = (alpha, whiten = 0) => rgba(mixed([r, g, b], white, whiten), alpha);
        [[0, 1, 0.75], [0.05, 0.95, 0.35], [0.14, 0.5], [0.3, 0.2], [0.55, 0.07], [1, 0]].forEach(([offset, alpha, whiten]) => glow.addColorStop(offset, at(alpha, whiten)));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, SPRITE * 2, SPRITE * 2);
        sprites.set(key, canvas);
        return canvas;
    }
    /** A grain's colour: the model's ink (T352: as in the other tastes), with a little of its direction's group (whiter near the core), the card's or Other's own. */
    function colourOf(grain, model) {
        if (grain.kind === "CharaCard") return mixed(model, unit("--h-card"), 0.14);
        if (grain.kind === "Other") return mixed(model, unit("--h-haze"), 0.18);
        return mixed(mixed(model, unit(grain.tint), 0.08), unit("--h-white"), clamp(1 - grain.r / 40) * 0.1);
    }
    /** What a cloud is made of: when it changes (its prompt told, a search came in, its model's ink, its picture's size), the cloud is made again. */
    const cloudKey = (call, sizeName) => `${call.breath.sources.length}|${call.breath.otherTokens}|${call.breath.searches.length}|${call.record.modelId ? inkOf(call.record.modelId) : ""}|${sizeName}`;
    /** An utterance's cloud at a size: its grains (grainsOfCall), each with its glow's picture and size. */
    function cloudOf(call, sizeName) {
        const breath = call.breath, color = callColor(call), model = unit(color);
        const grains = grainsOfCall(call, sizeName).grains.map((grain) => ({ grain, sprite: spriteOf(colourOf(grain, model)), glow: GLOW_SCALE(grain.tokens) }));
        return { id: call.id, key: cloudKey(call, sizeName), size: sizeName, call, color, est: inputOf(breath), grains, kinds: kindsOf(breath) };
    }
    /** A cloud's grains drawn, each where `place(grain)` puts it ([r, a, alpha, scale], or null: not yet). */
    function drawGlows(item, cloud, place) {
        const { ctx, size } = item;
        for (const one of cloud.grains) {
            const v = place(one.grain);
            if (!v || v[2] <= 0.003) continue;
            const R = GLOW_R * one.glow * v[3] * size.s, x = size.cx + Math.cos(v[1]) * v[0] * size.s, y = size.cy + Math.sin(v[1]) * v[0] * size.s;
            ctx.globalAlpha = clamp(v[2]);
            ctx.drawImage(one.sprite, x - R, y - R, R * 2, R * 2);
        }
        ctx.globalAlpha = 1;
    }
    /** The output of a call's function (its series, any model and part) in each second of the last minute (T290's petal output). */
    function outputOf(state, character, call) {
        const span = state.history?.recent, output = new Array(span?.points ?? 0).fill(0), axis = call ? state.monitor.axes[axisOf(state, call.record.purpose)] : null;
        for (const series of (span?.series ?? []).filter((item) => axis && item.characterId === character.id && item.axisId === axis.id)) series.output.forEach((value, i) => { output[i] += value; });
        return { output, endAt: span?.endAt ?? 0, stepMs: span?.stepMs ?? 1000 };
    }
    /** How strongly the output streams now: the output of its last two seconds against its most in the minute (T290's, the same). */
    function streaming(out, now) {
        if (!out.output.length) return 0;
        const most = Math.max(1, ...out.output), index = out.output.length - 1 - Math.floor((now - out.endAt + out.stepMs) / out.stepMs);
        return Math.max(out.output[index] ?? 0, out.output[index - 1] ?? 0) / most;
    }
    /** How far what goes after an end is gone (0 to 1): none until the end (null: not yet), then over SHRINK_MS after SHRINK_FROM. */
    const goneOf = (endAt, now) => (endAt === null ? 0 : ease(clamp((now - endAt - SHRINK_FROM) / SHRINK_MS)));
    /** T303: how far a cloud has shrunk into the nucleus (0 to 1). */
    const shrinkOf = (cloud, now) => goneOf(cloud.call.endAt, now);
    /** T303: whether a call's cloud is gone (it shrank into the nucleus). */
    const shrunk = (call, now) => call.endAt !== null && now - call.endAt >= SHRINK_END;
    /**
     * T303: a motion's strength as shown (0 to 1): it follows its target by at most 1 in `ms` either way, so that it comes in and goes
     * out smoothly, also when the page learnt late that a phase began (an answer comes every 400 ms); kept per call.
     */
    function envelope(item, name, target, now, ms) {
        const was = item.env.get(name) ?? { v: 0, at: now }, step = Math.max(0, now - was.at) / ms;
        const v = was.v < target ? Math.min(target, was.v + step) : Math.max(target, was.v - step);
        item.env.set(name, { v, at: now });
        return v;
    }
    /**
     * How the call moves the cloud now: OUT's ripple (its strength the stream's, coming in over its first 600 ms), its calming as the
     * call settles, a release of a reply that did not stream; T303: WAIT's wavering (J, 0 to 1). T303 (few grains: a grain's light
     * moves where the cloud's light is): the ripple's light (L) goes out over the first 300 ms of the calming, and the calming is
     * quicker (SETTLE_DECAY a second), so that the cloud is calm before it shrinks into the nucleus.
     */
    function waveOf(item, now) {
        const call = item.motion, none = { A: 0, L: 0, W: 0, front: null, J: 0 };
        if (item.quiet || !call) return none;
        const phase = phaseOf(call, now), W = call.firstOutputAt == null ? 0 : ((now - call.firstOutputAt) / 1000) * 7.5;
        const J = envelope(item, `${call.id}|wait`, phase === "wait" ? 1 : 0, now, WAVER_MS);
        if (phase === "out") {
            const rise = envelope(item, `${call.id}|out`, Math.min(1, (now - call.firstOutputAt) / 600), now, 600);
            item.lastA = (2.2 + 4.2 * streaming(item.out, now)) * rise;
            return { A: item.lastA, L: item.lastA, W, front: null, J };
        }
        if (phase !== "settle") return { ...none, J };
        if (call.firstOutputAt !== null) { const A = (item.lastA ?? 3) * Math.exp(((call.endAt - now) / 1000) * SETTLE_DECAY); return { A, L: A * clamp(1 - (now - call.endAt) / 300), W, front: null, J }; }
        const s = (now - call.endAt) / RELEASE_MS;
        return { A: 0, L: 0, W: 0, front: s < 1 ? ease(s) * 260 : null, J };
    }
    /** The cloud's density against its estimate: once its call ended, the input the model reported (as the call settles). */
    function densityOf(cloud, now, quiet) {
        const call = cloud.call, reported = call.record.inputTokens;
        if (call.endAt === null || now < call.endAt || !(reported > 0) || !(cloud.est > 0)) return 1;
        return 1 + (reported / cloud.est - 1) * (quiet ? 1 : ease(clamp((now - call.endAt) / RELEASE_MS)));
    }
    /** How far a grain has come out (0 to 1): from its appearing (all of it soon after the output began), or since its search came. */
    function bloomOf(grain, call, now) {
        if (grain.bornAt !== undefined) return ease(clamp((now - grain.bornAt) / 500));
        const b = clamp((now - call.t0 - (grain.born ?? grain.appear)) / 500);
        return ease(call.firstOutputAt !== null && now > call.firstOutputAt ? Math.max(b, clamp((now - call.firstOutputAt) / 400)) : b);
    }
    /**
     * Where a grain of the utterance's cloud is now and how it shines: coming out at its place, the card's ring closing in, the
     * ripple, the release; T303: WAIT's wavering (each grain on its own slow phases, j1 and j2: grainsOfCall; its glow breathing
     * with them) and the shrinking into the nucleus. The density (the reported input against the estimate) is the glows' area.
     */
    function placer(cloud, now, dim, wave, quiet, density) {
        const sh = quiet ? 0 : shrinkOf(cloud, now), t = now / 1000, grow = Math.sqrt(clamp(density, 0.25, 4));
        return (g) => {
            const b = quiet ? 1 : bloomOf(g, cloud.call, now);
            if (b <= 0) return null;
            let r = g.r, a = g.a, al = b * dim * g.alpha, k = grow * (0.6 + 0.4 * b);
            if (g.kind === "CharaCard") r = g.r + 18 * (1 - b);
            if (wave.A > 0) { const wv = Math.sin(r * 0.12 - wave.W); r += wave.A * wv * clamp(r / 30); a += wave.A * 0.005 * Math.sin(2 * a + now * 0.0031); al *= 1 + (0.3 * wv * wave.L) / 6.4; }
            if (wave.front !== null) { const dd = r - wave.front, f = Math.exp((-dd * dd) / 300); r += 7 * f; al *= 1 + 0.8 * f; }
            if (wave.J > 0) {
                const s1 = Math.sin(TAU * (t * (0.22 + 0.4 * g.j1) + g.j2)), s2 = Math.sin(TAU * (t * (0.18 + 0.35 * g.j2) + g.j1));
                r += wave.J * (2 + 0.05 * r) * s1 * clamp(r / 24); a += (wave.J * (1.6 + 0.035 * r) * s2) / Math.max(r, 12); k *= 1 + 0.1 * wave.J * s2;
            }
            return sh > 0 ? [toNucleus(r, sh), a, al * (1 - sh * sh), k] : [r, a, al, k];
        };
    }
    /** T303: a distance from the nucleus as a cloud shrinks into it (`sh`: 0 to 1), to a point there. */
    const toNucleus = (r, sh) => r * (1 - sh) + 2 * sh;
    /** How far the cloud of before has faded (0 to 1): it thins where it is while the new utterance's prompt is drawn in (IN). */
    const fadeOf = (item, now) => (item.prev && item.cloud && !item.quiet ? ease(clamp((now - item.cloud.call.t0) / IN_MS)) : 1);
    /** Whether a Character's cloud moves on its own now (its call aside): while IN draws its prompt in, a search's tuft comes out, or it shrinks. */
    function cloudMoves(item, now) {
        if (item.quiet || !item.cloud) return false;
        const call = item.cloud.call, inhaling = now - call.t0 < IN_MS && phaseOf(call, now) !== "done"; // every grain is out by IN's end
        const searching = item.cloud.grains.some(({ grain }) => grain.bornAt !== undefined && now - grain.bornAt >= -100 && now - grain.bornAt < 600);
        return inhaling || searching || (call.endAt !== null && now >= call.endAt && !shrunk(call, now));
    }
    /** A Character's clouds now (drawn at each of its drawings: a few dozen glows): the one of before thinning where it is, the utterance's as `placer` puts each grain. */
    function drawClouds(item, now, dim) {
        const k = fadeOf(item, now), sp = item.quiet || !item.prev ? 0 : shrinkOf(item.prev, now);
        if (k < 1) drawGlows(item, item.prev, (g) => [toNucleus(g.r, sp), g.a, (1 - k) * dim * g.alpha * (1 - sp * sp), 1]);
        if (item.cloud) drawGlows(item, item.cloud, placer(item.cloud, now, dim, waveOf(item, now), item.quiet, densityOf(item.cloud, now, item.quiet)));
    }
    // ---- T352: the output's amount ----
    /** The output of a call as known now: what it streamed so far (the estimate), once it ended what the model reported (the estimate when it reported none). */
    const outputTokensOf = (call, now) => (call.endAt !== null && now >= call.endAt ? call.record.outputTokens : null) ?? call.breath?.streamedTokens ?? 0;
    /** An output's level (0: none; else 0.04 to 1): the log of its tokens, OUT_FROM to OUT_TO. */
    const outputLevel = (tokens) => (tokens > 0 ? 0.04 + 0.96 * clamp(Math.log10(tokens / OUT_FROM) / Math.log10(OUT_TO / OUT_FROM)) : 0);
    /** When a call's output came first (null: it has none yet). */
    const litAt = (call, now) => (outputTokensOf(call, now) > 0 ? call.firstOutputAt ?? call.endAt : null);
    /**
     * When a call's light begins to fade (null: not yet): its end. Those of an utterance with pictures stay together until the last
     * of its calls ended (and JOINED_MS more: the picture is seen on its light); the reply as first written only until the output
     * of the one written again comes (it begins to fade at once: the other stands in its place): its pictures go over to that.
     */
    function lightEnd(calls, call, now) {
        const all = utteranceOf(calls, call);
        if (!all.some(isPicture) || (isPicture(call) && !isDone(call))) return call.endAt;
        const again = isSpeech(call) ? all.find((one) => one.t0 > call.t0 && isSpeech(one) && litAt(one, now) !== null) : null;
        if (again) return litAt(again, now) - SHRINK_FROM;
        return all.some((one) => one.endAt === null) ? null : Math.max(...all.map((one) => one.endAt)) + (all.some((one) => isPicture(one) && isDone(one)) ? JOINED_MS : 0);
    }
    /** Whether a call has its light now: it has output (a picture is drawn or being drawn), and its light has not faded yet (over the time a cloud shrinks in). */
    function hasLight(calls, call, now) {
        if (!isPicture(call) && litAt(call, now) === null) return false;
        const end = lightEnd(calls, call, now);
        return end === null || now - end < SHRINK_END;
    }
    /** The first place no other light toward `kind` is at (0: the direction itself, then to its sides in turn). */
    function freeSlot(lights, kind) {
        const used = new Set([...lights.values()].filter((light) => light.kind === kind).map((light) => light.slot));
        let slot = 0;
        while (used.has(slot)) slot++;
        return slot;
    }
    /** The place of a call's new light: a reply written again takes that of the reply as first written (which goes), another the first free one. */
    function slotFor(item, call, kind) {
        const first = isSpeech(call) ? utteranceOf(item.calls, call).find((one) => one.t0 < call.t0 && isSpeech(one) && item.lights.has(one.id)) : null;
        return first ? item.lights.get(first.id).slot : freeSlot(item.lights, kind);
    }
    /** The lights of a Character whose calls have none any more go; whether one went. */
    function dropLights(item, now) {
        const gone = [...item.lights.keys()].filter((id) => !item.calls.some((call) => call.id === id && hasLight(item.calls, call, now)));
        gone.forEach((id) => item.lights.delete(id));
        return gone.length > 0;
    }
    /** A call's light (made at the first free place, kept there while it lasts), its level on its way to the output known now. */
    function lightOf(item, call, now) {
        const kind = outputKinds.get(call.record.purpose) ?? null;
        if (!item.lights.has(call.id)) item.lights.set(call.id, { kind, slot: slotFor(item, call, kind), level: 0, from: 0, to: 0, at: now });
        const light = item.lights.get(call.id), to = outputLevel(outputTokensOf(call, now));
        if (to !== light.to) Object.assign(light, { from: light.level, to, at: now });
        light.level = item.quiet ? to : light.from + (light.to - light.from) * ease(clamp((now - light.at) / OUT_EASE_MS));
        return light;
    }
    /** How much of an output's light is left (1 to 0): it fades where it is (its distance is its amount) as its call's cloud shrinks. */
    const leftOf = (end, now, quiet) => (quiet ? 1 : 1 - goneOf(end, now));
    /** An output to no direction: a soft light round the nucleus, the wider the more tokens. */
    function drawInward({ ctx, size }, level, color, alpha) {
        const r = (TT_R + OUT_GROW * 1.5 * level) * size.s, glow = ctx.createRadialGradient(size.cx, size.cy, 0, size.cx, size.cy, r * 1.3);
        [[0, 0], [0.6, 0.1], [0.77, 0.45], [1, 0]].forEach(([at, v]) => glow.addColorStop(at, rgba(color, v * alpha)));
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(size.cx, size.cy, r * 1.3, 0, TAU); ctx.fill();
    }
    /** Where an output's disc is now: its direction (rad), its middle and its radius (CSS px of the picture). */
    function discOf({ size }, { kind, slot, level }) {
        const s = size.s, places = outPlaces(DIR[kind].deg), a = places[slot % places.length], r = (OUT_NEAR + OUT_FAR * level) * s;
        return { a, r, x: size.cx + Math.cos(a) * r, y: size.cy + Math.sin(a) * r, core: (OUT_R + OUT_GROW * level) * s };
    }
    /** An output's shape (`outline(grown)` draws its path, `grown` px larger): the input's light under it taken back (the two are told apart where a direction has both), a soft light round it, its edge. */
    function drawShape({ ctx, size }, { x, y, reach }, outline, color, alpha) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = rgba("--h-white", 0.85 * alpha); outline(2.5 * size.s); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(x, y, 0, x, y, reach * 2.2);
        [[0, 0.8], [0.44, 0.5], [0.46, 0.32], [0.7, 0.1], [1, 0]].forEach(([at, v]) => glow.addColorStop(at, rgba(color, v * alpha)));
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, reach * 2.2, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = 1.8 * size.s; outline(0); ctx.stroke();
    }
    /** An output toward its direction: a disc at its distance, on a line from the Tell Tale's ring. */
    function drawOutward(item, light, color, alpha) {
        const { ctx, size } = item, { a, r, x, y, core } = discOf(item, light), from = TT_R * size.s;
        drawShape(item, { x, y, reach: core }, (grown) => { ctx.beginPath(); ctx.arc(x, y, core + grown, 0, TAU); }, color, alpha);
        if (r - core <= from) return;
        ctx.strokeStyle = rgba(color, 0.6 * alpha); ctx.lineWidth = 1.6 * size.s;
        ctx.beginPath(); ctx.moveTo(size.cx + Math.cos(a) * from, size.cy + Math.sin(a) * from); ctx.lineTo(x - Math.cos(a) * core, y - Math.sin(a) * core); ctx.stroke();
    }
    /** How far a movement begun at `from` is (0 to 1) over PICTURE_IN_MS (reduced motion: there at once). */
    const joining = (item, from, now) => (item.quiet ? 1 : ease(clamp((now - from) / PICTURE_IN_MS)));
    /** How far a picture is on its way from the nucleus to its reply (0 to 1): slowly on while it is drawn, all of it once it is there; one that failed stays where it was. */
    function wayOf(item, call, now) {
        const drawn = (at) => DRAW_WAY * (item.quiet ? 1 : 1 - Math.exp(-Math.max(0, at - call.t0) / DRAW_MS));
        if (call.endAt === null || now < call.endAt) return drawn(now);
        const was = drawn(call.endAt);
        return isDone(call) ? was + (1 - was) * joining(item, call.endAt, now) : was;
    }
    /** The discs a picture goes to, each with when it goes there: its reply's, then that of the reply written again (once its output comes); without a reply, a place toward Conversation. */
    function discsFor(item, call, now) {
        const speeches = utteranceOf(item.calls, call).filter((one) => isSpeech(one) && item.lights.has(one.id)), at = (one) => ({ ...discOf(item, item.lights.get(one.id)), from: litAt(one, now) });
        const drawnFor = speeches.filter((one) => one.t0 < call.t0).slice(-1), later = isDone(call) ? speeches.filter((one) => one.t0 > call.t0) : [], discs = [...drawnFor, ...later].map(at);
        return discs.length ? discs : [{ ...discOf(item, { kind: "Conversation", slot: 0, level: 0.5 }), core: 0, from: call.t0 }];
    }
    /**
     * A picture: a square of one size (one picture, not its tokens: most image models tell none), in its image model's colour, on its
     * way to the reply it belongs to, where it stays at the disc's edge, and goes over to the reply written again.
     */
    function drawPicture(item, call, now, color, alpha) {
        const { size } = item, half = PICTURE_HALF * size.s, before = utteranceOf(item.calls, call).filter((one) => isPicture(one) && one.t0 < call.t0 && isDone(one)).length;
        const edgeOf = (disc) => { const turn = disc.a + Math.PI + (PICTURE_TURNS[before % PICTURE_TURNS.length] * Math.PI) / 180, off = disc.core + half; return [disc.x + Math.cos(turn) * off, disc.y + Math.sin(turn) * off]; };
        const [first, ...later] = discsFor(item, call, now), from = TT_R * size.s, start = [size.cx + Math.cos(first.a) * from, size.cy + Math.sin(first.a) * from];
        const [x, y] = later.reduce((at, disc) => mixed(at, edgeOf(disc), joining(item, disc.from, now)), mixed(start, edgeOf(first), wayOf(item, call, now)));
        drawShape(item, { x, y, reach: half }, (grown) => { item.ctx.beginPath(); item.ctx.rect(x - half - grown, y - half - grown, 2 * (half + grown), 2 * (half + grown)); }, color, alpha);
    }
    /** Each call's output (T352): the discs, then the pictures on them. */
    function drawOutputs(item, now, dim) {
        dropLights(item, now);
        const lit = item.calls.filter((call) => hasLight(item.calls, call, now)), alphaOf = (call) => leftOf(lightEnd(item.calls, call, now), now, item.quiet) * dim;
        for (const call of lit.filter((one) => !isPicture(one))) {
            const light = lightOf(item, call, now);
            if (light.kind) drawOutward(item, light, callColor(call), alphaOf(call));
            else drawInward(item, light.level, callColor(call), alphaOf(call));
        }
        for (const call of lit.filter(isPicture)) drawPicture(item, call, now, callColor(call), alphaOf(call));
    }
    // ---- the drawing round the cloud ----
    function glowDot(ctx, x, y, r, color, alpha) {
        if (r <= 0 || alpha <= 0) return;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(color, alpha)); g.addColorStop(0.4, rgba(color, alpha * 0.35)); g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    /**
     * The shells of time (1h, 1d, 1mo, 1y; named round the chosen Character) and an arc over each group of the directions. T303 (they
     * were hardly seen): dotted and thin as before, 3:1 with the night, their names 4.5:1 (monitor-contrast test).
     */
    function drawShells(item) {
        const { ctx, size } = item, { cx, cy, s } = size, named = item.sizeName === "large", namesAt = ((NAMES_DEG - 90) * Math.PI) / 180;
        ctx.lineWidth = 1;
        for (const [minutes, label] of SHELLS) {
            const r = timeR(minutes) * s;
            ctx.strokeStyle = rgba("--h-veil", LINE_ALPHA); ctx.setLineDash([2, 5]);
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
            if (!named) continue;
            ctx.font = `300 8px ${scene.font}`; ctx.fillStyle = rgba("--h-text-sub", WORD_ALPHA); ctx.textAlign = "center";
            ctx.fillText(label, cx + Math.cos(namesAt) * r, cy + Math.sin(namesAt) * r + 3);
        }
        for (const group of GROUPS) {
            const a0 = ((group.kinds[0][1] - 98) * Math.PI) / 180, a1 = ((group.kinds[group.kinds.length - 1][1] - 82) * Math.PI) / 180;
            ctx.strokeStyle = rgba(group.tint, LINE_ALPHA); ctx.lineWidth = 1.1;
            ctx.beginPath(); ctx.arc(cx, cy, HORIZON * s + 2, a0, a1); ctx.stroke();
        }
    }
    /**
     * The 14 directions' marks on the horizon of the chosen Character: brighter where its cloud has a part (as much as the cloud is
     * left), lit while its calls draw their parts in (T290's). T303 (lights going on and off were hard to watch): a
     * mark lights and goes out over a moment (`lit`: 0 to 1), not at once.
     */
    function drawMarks(item, lit, now) {
        const { ctx, size } = item, kinds = item.cloud?.kinds ?? {}, left = item.cloud ? 1 - shrinkOf(item.cloud, now) : 0;
        for (const kind of Object.keys(DIR)) {
            const dir = DIR[kind], on = lit.get(kind) ?? 0, base = 0.18 + (kinds[kind] ? 0.16 * left : 0);
            glowDot(ctx, size.cx + Math.cos(dir.a) * HORIZON * size.s, size.cy + Math.sin(dir.a) * HORIZON * size.s, 3 + 3 * on, dir.tint, base + (0.7 - base) * on);
        }
    }
    /**
     * How lit each kind is now (0 to 1; T290's lit kinds): those of the calls whose prompt is drawn in (IN's time from the call's
     * start: coming on over its first 400 ms, going out over its last 600; by the time, not the phase, so that a reply coming before
     * IN's end does not put them out at once), and WebSearch while a search's results come in.
     */
    function litOf(item, now) {
        const lit = new Map(), light = (kind, value) => lit.set(kind, Math.max(lit.get(kind) ?? 0, value));
        for (const call of item.calls) {
            const since = now - call.t0;
            if (since < 0 || since >= IN_MS) continue;
            const value = ease(clamp(since / 400)) * ease(clamp((IN_MS - since) / 600));
            for (const source of call.breath?.sources ?? []) light(source.kind, value);
        }
        for (const call of item.calls) for (const search of call.breath?.searches ?? []) { const since = now - search.at; if (since >= 0 && since < 1600) light("WebSearch", ease(clamp(since / 300)) * ease(clamp((1600 - since) / 500))); }
        return lit;
    }
    /** A grain on its way in: at `r` from the nucleus (the cloud's units), a faint trail behind it from `r2`. */
    function grainAt(item, a, r, r2, tint, size, alpha) {
        const { ctx, size: box } = item, s = box.s, x = box.cx + Math.cos(a) * r * s, y = box.cy + Math.sin(a) * r * s;
        if (r2 !== null) { ctx.strokeStyle = rgba(tint, alpha * 0.4); ctx.lineWidth = size * s; ctx.beginPath(); ctx.moveTo(box.cx + Math.cos(a) * r2 * s, box.cy + Math.sin(a) * r2 * s); ctx.lineTo(x, y); ctx.stroke(); }
        glowDot(ctx, x, y, (3 + size * 2) * s, tint, alpha * 0.8); glowDot(ctx, x, y, 1.2 * s, "--h-white", alpha);
    }
    /** IN (T290's places): a spark of each grain, from its part's place (its direction and distance), is drawn into the nucleus (the grain stays: its cloud). */
    function drawGrains(item, call, now, dim) {
        const sinceStart = now - call.t0;
        for (const grain of grainsOfCall(call, item.sizeName).grains) {
            if (!grain.fly || sinceStart < grain.appear) continue;
            const q = progressOf(grain, call, now);
            if (q >= 1) continue;
            const e = q * q * (1.6 - 0.6 * q), alpha = grain.alpha * clamp((sinceStart - grain.appear) / 400) * (q > 0.85 ? (1 - q) / 0.15 : 1) * dim;
            grainAt(item, grain.a, grain.r + (6 - grain.r) * e, q > 0 ? grain.r + (6 - grain.r) * Math.max(0, e - 0.08) : null, callColor(call), grain.size, alpha);
        }
    }
    /** A Web search's results, flying in from outside at the second they came (T290's, the same); returns the nucleus's swell from them. */
    function drawSearches(item, call, now, dim) {
        let swell = 0;
        for (const grain of grainsOfCall(call, item.sizeName).grains) {
            if (grain.bornAt === undefined) continue;
            const q = clamp((now - grain.bornAt) / 1400);
            if (q <= 0 || q >= 1) continue;
            const e = q * q;
            grainAt(item, grain.a, grain.from + (6 - grain.from) * e, grain.from + (6 - grain.from) * Math.max(0, e - 0.12), callColor(call), grain.size, 0.85 * (q > 0.85 ? (1 - q) / 0.15 : 1) * dim);
        }
        for (const search of call.breath?.searches ?? []) {
            const since = now - search.at;
            if (since > 900 && since < 1600) swell += 0.08 * Math.sin(((since - 900) / 700) * Math.PI);
        }
        return swell;
    }
    /** How much the nucleus swells for the calls (their input drawn in: T290's), and whether one waits for its output. */
    function swellOf(calls, now) {
        let swell = 0, waiting = false;
        for (const call of calls) {
            const phase = phaseOf(call, now), share = absorbed(call, now);
            if (phase === "in" || phase === "wait") swell += share;
            else if (phase === "out") swell += share * 0.4;
            else if (phase === "settle") swell += share * 0.4 * (1 - ease(clamp((now - call.endAt) / RELEASE_MS)));
            waiting ||= phase === "wait";
        }
        return { swell, waiting };
    }
    /**
     * The nucleus: it swells as the prompt is drawn in, pulses only while a call waits for its output (else it is still), and falls
     * back as the reply goes out; T303: it takes the shrinking cloud in (a little swell that is gone with it) and its colour goes
     * back to a resting nucleus's.
     */
    function drawNucleus(item, now, swellFrom, dim) {
        const { ctx, size } = item, sh = item.cloud && !item.quiet ? shrinkOf(item.cloud, now) : 0, { swell: drawn, waiting } = swellOf(item.calls, now);
        const swell = Math.min(1.4, drawn + swellFrom + 0.3 * Math.sin(Math.PI * sh)), lit = Math.min(1, swell);
        const pulse = waiting && !item.quiet ? 0.9 + 0.12 * Math.sin((now / 1000) * (TAU / 1.6)) : 1, sw = 1 + 0.75 * swell;
        const color = item.cloud ? mixed(rgbOf(item.cloud.color), rgbOf("--h-light"), sh) : "--h-light";
        glowDot(ctx, size.cx, size.cy, 20 * pulse * sw * size.s, color, (0.5 + 0.25 * lit) * dim);
        glowDot(ctx, size.cx, size.cy, (7 + 4 * lit) * pulse * size.s, "--h-white", (0.85 + 0.15 * lit) * dim);
    }
    /** The Tell Tale's key of a Character (its button): "light" first. */
    const telltaleKey = (characterId) => ["light", characterId].join("\u0000");
    /** The Tell Tale: a faint track, the arc of the output speed now (in the model's ink), a faint arc to the highest kept and a tick there. */
    function drawTelltale(item, dim) {
        const { ctx, size } = item, R = TT_R * size.s, a0 = -Math.PI / 2, now = item.telltaleNow, peak = telltales.get(telltaleKey(item.character.id));
        const angle = (level) => a0 + TAU * Math.min(1, level / TT_FULL);
        ctx.lineCap = "round";
        ctx.strokeStyle = rgba("--h-text-sub", LINE_ALPHA); ctx.lineWidth = 1; // T303: its track 3:1 with the night, as the shells
        ctx.beginPath(); ctx.arc(size.cx, size.cy, R, 0, TAU); ctx.stroke();
        if (now.level > 0) { ctx.strokeStyle = rgba(modelColor(now.modelId), 0.75); ctx.lineWidth = 1.8 * size.s; ctx.beginPath(); ctx.arc(size.cx, size.cy, R, a0, angle(now.level)); ctx.stroke(); }
        if (peak?.level > 0) {
            const ap = angle(peak.level), ux = Math.cos(ap), uy = Math.sin(ap);
            ctx.strokeStyle = rgba("--h-telltale", 0.2 * dim); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(size.cx, size.cy, R, a0, ap); ctx.stroke();
            ctx.strokeStyle = rgba("--h-telltale", 0.75 * dim); ctx.lineWidth = 1.6 * size.s;
            ctx.beginPath(); ctx.moveTo(size.cx + ux * (R - 5 * size.s), size.cy + uy * (R - 5 * size.s)); ctx.lineTo(size.cx + ux * (R + 6 * size.s), size.cy + uy * (R + 6 * size.s)); ctx.stroke();
            glowDot(ctx, size.cx + ux * R, size.cy + uy * R, 4 * size.s, "--h-telltale", 0.35 * dim);
        }
        ctx.lineCap = "butt";
    }
    /**
     * How bright a Character is drawn: the chosen one fully, the others lower. T303 (light going on and off was hard
     * to watch): the same while it speaks and at rest (until T303 0.9 and 0.55); its call shows in its cloud and nucleus.
     */
    const dimOf = (item) => (item.sizeName === "large" ? 1 : 0.75);
    function drawBeing(item, now) {
        const { ctx } = item, dim = dimOf(item);
        ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        ctx.clearRect(0, 0, item.size.w, item.size.h);
        ctx.globalCompositeOperation = "lighter";
        drawShells(item);
        drawClouds(item, now, dim);
        drawOutputs(item, now, dim);
        let swell = 0;
        if (!item.quiet) for (const call of item.calls) { drawGrains(item, call, now, dim); swell += drawSearches(item, call, now, dim); }
        if (item.sizeName === "large") drawMarks(item, litOf(item, now), now);
        drawNucleus(item, now, swell, dim);
        drawTelltale(item, dim);
        ctx.globalCompositeOperation = "source-over";
    }
    /** Whether a Character moves now (a call of it not done, its output's light not faded, or its cloud moving: shrinking too): else it is not drawn again until an answer changes it. */
    const busy = (item, now) => item.calls.some((call) => phaseOf(call, now) !== "done" || hasLight(item.calls, call, now)) || cloudMoves(item, now);
    /** T352: the outputs' lights as they are told now: whose, how much, and whether ended. */
    const lightsLook = (item, now) => item.calls.filter((call) => hasLight(item.calls, call, now)).map((call) => [call.id, outputTokensOf(call, now), call.endAt !== null]);
    /** T303: what a Character shows while it does not move (at an answer it is drawn again only when this changed): its size, clouds, outputs' lights, Tell Tale. */
    const lookOf = (item) => JSON.stringify([item.sizeKey, item.quiet, item.cloud?.id, item.cloud?.key, item.prev?.id, lightsLook(item, clockTime().getTime()), item.telltaleNow.level, item.telltaleNow.modelId && inkOf(item.telltaleNow.modelId),
        telltales.get(telltaleKey(item.character.id))?.level ?? 0]);
    /** T303: whether a Character that moves only waits for its output (no prompt drawn in, no reply, no cloud shrinking): a calm frame rate is enough. */
    const waitingOnly = (item, now) => item.calls.every((call) => ["wait", "done"].includes(phaseOf(call, now))) && !(item.cloud && item.cloud.call.endAt !== null && !shrunk(item.cloud.call, now));
    /** Draws the Characters that move (all of them: `all`; and those whose look changed: `looks`); whether one still moves (and whether all those only wait: scene.calm). */
    function drawAll({ all = false, looks = false } = {}) {
        const now = clockTime().getTime();
        let moves = false, calm = true;
        for (const item of scene.items.values()) {
            item.quiet = still();
            const look = lookOf(item);
            if (all || busy(item, now) || (looks && item.look !== look)) { drawBeing(item, now); item.look = look; }
            if (busy(item, now)) { moves = true; calm &&= waitingOnly(item, now); }
        }
        scene.calm = calm;
        return moves;
    }
    /**
     * A frame: asked for only while a Character moves (T303: at rest no frames), at most every CALM_FRAME_MS while those only wait,
     * none while the page is hidden (the next answer, polled when shown, starts them again).
     */
    function frame(at) {
        scene.raf = 0;
        if (!grid.contains(scene.wrap) || still() || document.hidden) return;
        if (scene.calm && at - scene.drawnAt < CALM_FRAME_MS - 4) { scene.raf = requestAnimationFrame(frame); return; }
        scene.drawnAt = at;
        if (drawAll()) scene.raf = requestAnimationFrame(frame);
        else rest();
    }
    /**
     * T303: as the last one stops, a cloud that shrank into the nucleus is gone now (drawn so, as the next answer would draw it: that
     * answer then draws nothing) and the words say so (the state line "resting"), not at the next answer.
     */
    function rest() {
        const now = clockTime().getTime();
        for (const item of scene.items.values()) if ([dropShrunk(item, now), dropLights(item, now)].some(Boolean)) { drawBeing(item, now); item.look = lookOf(item); }
        showWords();
    }

    // ---- the words: the directions' names, the chosen one's numbers (and the one's under the pointer), each one's name, state and total ----
    function build() {
        const wrap = el("div", "aura"), beings = el("div", "aura-beings"), foot = el("div", "aura-foot");
        const key = el("div", "aura-key", "direction = where the prompt came from (14 kinds) · density = tokens from it · distance = how old (card: ring at the nucleus; 1h · 1d · 1mo · 1y, log) · ripples = the reply streaming · light on a line = its output (larger and farther: more tokens), a square = a picture for it · thin ring = output speed, its tick the peak (click a Character to reset)");
        // T298: the models' names, each a button that opens Model colors at its picker, after [Model colors] (there with no model too)
        const models = el("div", "aura-models"), names = el("span", "aura-model-names");
        models.append(colorsOpener("aura-colors"), names);
        const ink = el("i", "aura-ink"); // where a model's ink is computed for the canvas (inkOf), not shown
        foot.append(key, models);
        wrap.append(beings, foot, ink);
        beings.addEventListener("mouseleave", () => { hovered = null; if (latest) showWords(); });
        // the large picture's size follows the row's width (fitOf) when the window is made narrower or wider, and a direction's name
        // is placed again when its own size changes (its font came later: placeDirection keeps it inside the picture by its width)
        const watch = typeof ResizeObserver === "function";
        if (watch) new ResizeObserver(() => { if (latest && beings.isConnected) refreshSizes(); }).observe(beings);
        scene = { wrap, beings, models: names, ink, items: new Map(), raf: 0, calm: false, drawnAt: -Infinity, labels: watch ? new ResizeObserver((seen) => { for (const one of seen) placed.get(one.target)?.(); }) : null, font: getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim() || "system-ui" };
    }
    function beingOf(character) {
        let item = scene.items.get(character.id);
        if (item) return item;
        const box = el("div", "being"), canvas = document.createElement("canvas");
        canvas.className = "being-light";
        const directions = el("div", "being-directions"), panel = el("div", "being-panel"), title = el("div", "title-line"), name = el("div", "being-name"), line = el("div", "being-line"), total = el("div", "being-total");
        title.append(name); // T345: the chosen Character's pin stands in it, after the name (app.js showOrderHold)
        box.append(canvas, directions, panel, title, line, total);
        directions.hidden = panel.hidden = true; // the chosen Character's (sizeBeing) and the one under the pointer's numbers (panelOf)
        // the Tell Tale's value now (app.js telltaleButton): the output speed now and its model, read at the press
        const telltaleNow = { level: 0, modelId: null };
        item = { box, canvas, ctx: canvas.getContext("2d"), directions, panel, name, line, total, character, telltaleNow, cloud: null, prev: null, motion: null, env: new Map(), lights: new Map(),
            calls: [], out: { output: [], endAt: 0, stepMs: 1000 }, sizeName: null, words: {} };
        box.addEventListener("mouseenter", () => { hovered = character.id; if (latest) showWords(); });
        const choose = () => { chosen = clicked = character.id; if (latest) refreshSizes(); };
        box.addEventListener("click", choose);
        box.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") choose(); });
        telltaleButton(box, telltaleKey(character.id), telltaleNow); // after choose: the drawing it asks for has the Character chosen
        scene.items.set(character.id, item);
        return item;
    }
    /**
     * T303 (the screen fits from 360 CSS px): the share of its size the large picture is drawn at, where the row of Characters is
     * narrower than it (its numbers are then under it: taste-2030s.css); 1 at its own size and for the small ones.
     */
    function fitOf(name) {
        const room = scene.beings.clientWidth;
        return name === "large" && room > 0 ? Math.min(1, room / SIZES.large.w) : 1;
    }
    /** A Character's picture at its size (large: the chosen one, as wide as the row lets it): the canvas made again when the size changed (its clouds' grains at its size). */
    function sizeBeing(item, large) {
        const name = large ? "large" : "small", fit = fitOf(name), key = `${name} ${fit.toFixed(3)}`;
        item.box.classList.toggle("chosen", large);
        item.directions.hidden = !large; item.total.hidden = large;
        for (const which of ["cloud", "prev"]) if (item[which] && item[which].size !== name) item[which] = cloudOf(item[which].call, name); // T303: its grains at its size
        if (item.sizeKey === key) return;
        const base = SIZES[name], size = { s: base.s * fit, w: Math.round(base.w * fit), h: Math.round(base.h * fit), cx: base.cx * fit, cy: base.cy * fit };
        item.box.style.setProperty("--fit", fit.toFixed(3)); // the picture's boxes in taste-2030s.css
        Object.assign(item, { sizeName: name, sizeKey: key, size, words: {} });
        item.canvas.width = size.w * devicePixelRatio; item.canvas.height = size.h * devicePixelRatio;
    }
    /** The Characters' sizes and words, and their pictures: all of them (a click, a new width), or at an answer those that changed (`answer`); whether one moves. */
    function refreshSizes(answer = false) {
        for (const [id, item] of scene.items) sizeBeing(item, id === chosen);
        showWords();
        return !document.hidden && drawAll(answer ? { looks: true } : { all: true });
    }
    /** Whether a part of the words changed (drawn again only then: the page is measured for the directions' names). */
    function changed(item, part, value) {
        const key = JSON.stringify(value);
        if (item.words[part] === key) return false;
        item.words[part] = key;
        return true;
    }
    /** The 14 directions' names round the chosen Character, small, with what its cloud's utterance told of each. */
    function directionsOf(item) {
        const kinds = item.cloud?.kinds ?? {};
        if (!changed(item, "directions", [item.sizeName, kinds])) return;
        item.directions.replaceChildren();
        if (item.sizeName !== "large") return;
        for (const kind of Object.keys(DIR)) {
            const dir = DIR[kind], has = kinds[kind], label = el("div", "being-direction");
            Object.assign(label.dataset, { kind, group: dir.group });
            label.append(el("span", "bd-name", kind));
            if (has) label.append(el("span", "bd-num", kind === "WebSearch" ? `${has.searches} search${has.searches === 1 ? "" : "es"}` : `~${fmt(has.tokens)}`));
            item.directions.append(label);
            placeDirection(label, dir, item.size);
            placed.set(label, () => placeDirection(label, dir, item.size));
            scene.labels?.observe(label);
        }
    }
    /**
     * A direction's name just outside the horizon, on the side away from the nucleus (.being is a picture in its own coordinates:
     * direction ltr), kept inside the picture (a picture drawn smaller than its size keeps the names' size: fitOf).
     */
    function placeDirection(label, dir, { cx, cy, s, w: width, h: height }) {
        const r = (HORIZON + 11) * s, ux = Math.cos(dir.a), uy = Math.sin(dir.a), w = label.offsetWidth, h = label.offsetHeight;
        const inside = (value, room) => Math.max(0, Math.min(room, value));
        label.style.insetInlineStart = `${inside(cx + ux * r - w * (ux > 0.25 ? 0 : ux < -0.25 ? 1 : 0.5), width - w).toFixed(1)}px`;
        label.style.top = `${inside(cy + uy * r - h * (uy < -0.8 ? 1 : uy > 0.8 ? 0 : 0.5), height - h).toFixed(1)}px`;
    }
    /**
     * Each function's tokens in the mode shown, and whether it is an estimate: a running call's input only as far as it was drawn in
     * (T290's petal: Tokens today adds the drawn-in input and the output so far; Most recent has the input's estimate from the start,
     * so what is not drawn in yet is taken off). Once a call ended, the server's (the reported tokens). A69-03: the output so far is
     * each call's own (its breath's streamedTokens, call-breath.ts), not its function's seconds since its start: two calls of one
     * function, or one after another that ended in the same second, do not add each other's output.
     */
    function amountsOf(item, now) {
        const state = latest, character = item.character;
        return state.monitor.axes.map((axis, i) => {
            let amount = ERA.sum(ERA.partsOf(character, axis).map((part) => ERA.amountOf(state, character, axis, part))), estimate = false;
            for (const call of item.calls) {
                if (call.endAt !== null || axisOf(state, call.record.purpose) !== i) continue;
                const share = absorbed(call, now), input = grainsOfCall(call).total;
                amount += ERA.today() ? share * input + (call.breath?.streamedTokens ?? 0) : -(1 - share) * input;
                estimate = true;
            }
            return { amount: Math.max(0, amount), estimate };
        });
    }
    const spanWords = () => (ERA.today() ? "today" : "last 60 s");
    /**
     * The numbers of the chosen Character beside it, and of the one under the pointer over its picture (0.9.69's: the others' numbers
     * show meanwhile): its tokens in the mode shown, each function's, and its Tell Tale's peak and speed now.
     */
    function panelOf(item, now) {
        const shown = item.sizeName === "large" || item.character.id === hovered;
        item.box.classList.toggle("shown", shown);
        item.panel.hidden = !shown;
        const amounts = shown ? amountsOf(item, now) : [], peak = telltales.get(telltaleKey(item.character.id))?.level ?? 0;
        const words = { amounts, peak: Math.round(peak), now: Math.round(item.telltaleNow.level), today: ERA.today() };
        if (!changed(item, "panel", words)) return;
        item.panel.replaceChildren();
        if (!shown) return;
        const sum = ERA.sum(amounts.map((one) => one.amount)), estimate = amounts.some((one) => one.estimate) ? "~" : "";
        item.panel.append(el("span", "bp-title", `tokens ${spanWords()}`), el("span", "bp-total", estimate + fmt(sum)));
        latest.monitor.axes.forEach((axis, i) => {
            const row = el("span", "bp-row");
            row.append(el("span", "bp-name", axisLabel(axis)), el("span", "bp-num", (amounts[i].estimate ? "~" : "") + fmt(amounts[i].amount)));
            item.panel.append(row);
        });
        const tell = el("span", "bp-telltale");
        tell.append(el("span", "bp-tt-title", "tell tale · peak out today"), el("span", "bp-tt-num", words.peak > 0 ? `${words.peak} tok/s` : "—"),
            el("span", "bp-tt-now", words.now > 0 ? `now ${words.now} tok/s` : "click the Character to reset"));
        item.panel.append(tell);
    }
    const counted = (value) => (value === null || value === undefined ? "?" : value.toLocaleString("en-US"));
    /** The line under a Character's name: what its call does now (its input's estimate; OUT: its output's), what the model reported, or at rest. */
    function stateLine(item, now) {
        const call = item.motion, phase = call ? phaseOf(call, now) : "done", record = call?.record;
        if (call && (phase === "settle" || phase === "done") && !shrunk(call, now)) return { text: `in ${counted(record.inputTokens)} · out ${counted(record.outputTokens)} reported` };
        if (!call || phase === "done") return { text: "resting" }; // T303: once its cloud shrank into the nucleus
        return { text: `${ERA.verbOf(record.purpose)} · ${record.modelId}${estimateWords(call, phase, now)}`, modelId: record.modelId };
    }
    /** A running call's estimate in its state line: IN and WAIT its input (as far as drawn in), OUT the reply streamed so far (the call's own: its breath's streamedTokens). */
    function estimateWords(call, phase, now) {
        if (phase === "out") return ` · out ~${fmt(call.breath?.streamedTokens ?? 0)} est`;
        const est = call.breath ? inputOf(call.breath) : null, input = est === null ? "" : ` · in ~${fmt(phase === "in" ? est * absorbed(call, now) : est)} est`;
        return `${input}${phase === "wait" ? " · thinking" : ""}`;
    }
    function lineOf(item, now) {
        const line = stateLine(item, now);
        if (!changed(item, "line", line)) return;
        if (!line.modelId) { item.line.replaceChildren(el("span", "", line.text)); return; }
        const live = el("span", "live");
        live.style.setProperty("--c", ERA.ink(line.modelId));
        live.append(el("i"), document.createTextNode(line.text));
        item.line.replaceChildren(live);
    }
    /** A Character not chosen: its tokens in the mode shown, under its line. */
    function totalOf(item, now) {
        const amounts = item.sizeName === "small" ? amountsOf(item, now) : [];
        const words = amounts.length ? `${amounts.some((one) => one.estimate) ? "~" : ""}${fmt(ERA.sum(amounts.map((one) => one.amount)))} ${spanWords()}` : "";
        if (changed(item, "total", words)) item.total.textContent = words;
    }
    function showWords() {
        const now = clockTime().getTime();
        for (const item of scene.items.values()) { directionsOf(item); panelOf(item, now); lineOf(item, now); totalOf(item, now); }
    }
    function drawModels(state) {
        scene.models.replaceChildren(...legendModelIds(state).map((id) => { const item = modelColorButton("aura-model", id); item.append(el("i"), id); item.style.setProperty("--c", ERA.ink(id)); return item; }));
    }
    /**
     * The Character chosen: the one clicked while it is shown; T345: else, while the order is held, its first (the chosen one
     * stands first); else the one speaking (a call running: of several, the one whose call
     * started last); else the one most recently active (app.js characterLastActivity;
     * the first shown when none was).
     */
    function chosenOf(state, order) {
        if (order.some((character) => character.id === clicked)) return clicked;
        if (heldOrder !== null) return order[0]?.id ?? null;
        const shown = new Set(order.map((character) => character.id));
        const speaking = state.telemetry.active.filter((record) => shown.has(record.characterId)).sort((a, b) => b.startedAt - a.startedAt)[0];
        if (speaking) return speaking.characterId;
        const at = (character) => characterLastActivity(character, state) ?? -Infinity;
        return order.reduce((best, character) => (best === null || at(character) > at(best) ? character : best), null)?.id ?? null;
    }

    // ---- an answer ----
    /**
     * The output speed now of a Character (the Tell Tale's value): its tokens of output in the last of the operational day's seconds
     * (app.js telltaleSeconds) that is over, or the second now if it has more, of all its series; and the model of the most of them.
     */
    function outputSpeed(state, character) {
        const span = state.history?.recent, sums = [0, 0], models = new Map();
        for (const series of (span?.series ?? []).filter((item) => item.characterId === character.id)) {
            const last = telltaleSeconds(span, series.output).slice(-2);
            last.forEach((value, i) => { sums[i + 2 - last.length] += value; });
            models.set(series.modelId, (models.get(series.modelId) ?? 0) + ERA.sum(last));
        }
        const level = Math.max(...sums), modelId = [...models].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
        return { level, modelId: level > 0 ? modelId : null };
    }
    /** T303: a cloud that shrank into the nucleus is gone (its utterance not taken again); whether it went now. */
    const dropShrunk = (item, now) => Boolean(item.cloud && shrunk(item.cloud.call, now) && Object.assign(item, { gone: item.cloud.id, cloud: null, prev: null }));
    /**
     * T303 (the Characters but the one speaking kept large still clouds after the page was hidden): the cloud's call as this answer tells it,
     * its end too (the page did not see it end while hidden, or its answers came late), made again when what it is made of changed; a
     * cloud whose call the answer no longer tells (it ended long ago) is gone.
     */
    function renewCloud(item, utterances) {
        if (!item.cloud) return;
        const call = utterances.find((one) => one.id === item.cloud.id);
        if (!call) Object.assign(item, { gone: item.cloud.id, cloud: null, prev: null });
        else item.cloud = cloudKey(call, item.cloud.size) === item.cloud.key ? Object.assign(item.cloud, { call }) : cloudOf(call, item.cloud.size);
    }
    /**
     * The utterance's cloud of this answer: a new one when a newer utterance told its prompt (the one before fades where it is). T303:
     * a cloud that shrank into the nucleus is gone (and its utterance is not taken again).
     */
    function takeCloud(item, { utterance, utterances }, now) {
        renewCloud(item, utterances);
        dropShrunk(item, now);
        if (!utterance || utterance.id === item.gone || shrunk(utterance, now)) return;
        if (!item.cloud || (utterance.id !== item.cloud.id && utterance.t0 >= item.cloud.call.t0)) { item.prev = item.cloud; item.cloud = cloudOf(utterance, item.sizeName ?? "small"); }
        if (item.prev && now - item.cloud.call.t0 > IN_MS) item.prev = null; // faded
    }
    /** A Character's calls of this answer: its utterance's cloud, the call that moves it, and its Tell Tale (app.js pushTelltale). */
    function refreshBeing(state, character, now) {
        const item = beingOf(character), heard = callsOf(state, character, now), { calls } = heard, motion = latestOf(calls);
        if (motion?.id !== item.motion?.id) item.env.clear(); // T303: the strengths of the call that moved it (envelope)
        Object.assign(item, { character, calls, motion, out: outputOf(state, character, motion) });
        takeCloud(item, heard, now);
        const speed = outputSpeed(state, character);
        pushTelltale(telltaleKey(character.id), speed.level, speed.modelId);
        Object.assign(item.telltaleNow, speed);
        item.name.textContent = character.name;
        return item;
    }
    /** The Characters no longer shown and the breaths no longer told are forgotten (a cloud keeps its own grains). */
    function forgetGone(state, order) {
        for (const id of [...scene.items.keys()]) if (!order.some((character) => character.id === id)) scene.items.delete(id);
        for (const [id, made] of [...grainCache]) if (!state.breath?.[made.callId]) grainCache.delete(id);
    }
    /** The beings in the answer's order (put again only when it changed). */
    function placeBeings(boxes) {
        if (boxes.some((box, i) => scene.beings.children[i] !== box) || scene.beings.children.length !== boxes.length) scene.beings.replaceChildren(...boxes);
    }

    ERA.register("grid", "lights", (state) => {
        latest = state;
        if (!scene) build();
        if (!grid.contains(scene.wrap)) grid.replaceChildren(scene.wrap);
        const order = sortedCharacters(state.characters, state), now = clockTime().getTime();
        placeBeings(order.map((character) => refreshBeing(state, character, now).box));
        forgetGone(state, order);
        drawModels(state);
        firstShown = chosen = chosenOf(state, order); // T345
        if (refreshSizes(true) && !still() && !scene.raf) scene.raf = requestAnimationFrame(frame); // T303: frames only while one moves
        return scene.items.get(chosen)?.name.parentNode ?? null; // T345: the chosen Character's name line
    });
})();
