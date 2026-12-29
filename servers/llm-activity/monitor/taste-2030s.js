// T288 / T290 / T303: the 2030s taste, the night (taste-2030s.css): no table and no frames. Each Character is a cloud of light round
// a nucleus, the shape of its last utterance's prompt (an electron cloud's look; no wave function is computed): from the real call
// only (/api/state: its start, its first output and end, and its breath, src/call-breath.ts). T290's breath is kept as it was, its
// directions and distances the same: each part of the prompt is at the direction of where it comes from (14 directions round the
// clock, grouped), at a distance from the nucleus by the time since it was recorded (log, 1 minute to 2 years; faint shells at 1h,
// 1d, 1mo and 1y) or its kind's fixed place; the Character Card a ring at the nucleus, Other a faint haze near it. A call breathes:
// IN, each part's grains (as many as its tokens, brighter the more relevant) appear at its place and are drawn from there into the
// nucleus, which swells with the share drawn in; the cloud comes out where they appeared (its density the part's tokens); WAIT, while
// no output came, only the nucleus pulses; OUT, the cloud ripples outward while the reply streams (as much as it streams), then calms
// and settles to the input the model reported; a reply that does not stream: one release at its end. A Web search whose results came
// in flies in from outside, leaving a tuft at its place. T303 (the cloud stood still while the model thought and after the call,
// and looked frozen): in WAIT the cloud wavers gently the whole time (each particle drifts round its place within its part's
// spread, on its own slow phase: a probability cloud's look, no wave function), coming in and going out smoothly; once the call
// ended the cloud shrinks into a point at the nucleus (SHRINK_FROM, SHRINK_MS) and is gone, leaving the quiet nucleus of a
// Character at rest (the cloud of before also thins where it is during a new utterance's IN). Frames are asked for only while a
// Character moves (a call, its shrinking): at rest nothing is drawn again but what an answer changed.
// One Character is always chosen (the one clicked, else the one speaking: its call running, of several the one whose call started
// last; else the one most recently active): large, with the 14 directions' names
// round it and its numbers beside it (the 7 functions' tokens in the mode shown, a running call's input as far as it was drawn in,
// and its Tell Tale's); the others small with their total, and the one under the pointer shows its numbers meanwhile. The Tell Tale (app.js's, kept by the page): a thin ring round the
// nucleus, its arc the output speed now (tokens a second of the operational day's seconds) and a tick and faint arc at its highest
// since it was put back (a click on the Character, Enter or Space; a new operational date). Drawn light: a cloud is a few thousand
// particles at most, rendered into a density at the Character's size and a glow at a quarter of it, kept as it is while nothing
// moves; no frames while the page is hidden or the system asks for reduced motion (then drawn once at each answer, settled). Its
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
    const TPP = 1.3, MAX_PARTS = 4000, WEB_TOKENS = 700, GAIN = 0.9, GLOW = 0.16;
    /** T290's breath, the same: IN's length, a call's settling after its end, how long an ended call is kept, the release of a reply that did not stream. */
    const IN_MS = 3_600, SETTLE_MS = 1_200, KEEP_MS = 8_000, RELEASE_MS = 900;
    /**
     * T303: after its call ended a cloud shrinks into a point at the nucleus: once it settled to the input the model reported and
     * a reply that did not stream was released (SHRINK_FROM), over SHRINK_MS, then it is gone. While a call waits for its output the cloud wavers, coming in and going out over WAVER_MS (no jump,
     * also when the page learnt of a phase late).
     */
    const SHRINK_FROM = RELEASE_MS, SHRINK_MS = 2_400, SHRINK_END = SHRINK_FROM + SHRINK_MS, WAVER_MS = 700;
    /**
     * T303: light however long the model thinks: while only the wavering moves a cloud (a slow drift) its layer is rendered anew at
     * most every WAVER_FRAME_MS (a small one's half as often: its drift is half as far), and while every Character that moves only
     * waits (its nucleus pulsing) a frame is drawn at most every CALM_FRAME_MS.
     */
    const WAVER_FRAME_MS = 66, CALM_FRAME_MS = 33;
    /** The Tell Tale's ring: its radius (just outside the card's ring) and the output speed of a full ring (tokens a second). */
    const TT_R = 27, TT_FULL = 150;
    /** T303: the opacity of the canvas's thin lines (the shells, the groups' arcs, the Tell Tale's track) and of its words (the shells' names) on the night. */
    const LINE_ALPHA = 0.42, WORD_ALPHA = 0.62;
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
    const still = () => gaugeStill(); // app.js: the reduced motion the system asks for
    /** Numbers from a text, the same each time (a call's grains and a part's particles keep their places from one answer to the next). */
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
    /** A Character's calls that breathe now (running, or ended a moment ago: settling) and its latest utterance whose prompt was told (its cloud). */
    function callsOf(state, character, now) {
        const own = [...state.telemetry.active, ...state.telemetry.recent].filter((record) => record.characterId === character.id && axisOf(state, record.purpose) !== null).map((record) => callOf(state, record));
        return { calls: own.filter((call) => call.endAt === null || now - call.endAt <= KEEP_MS), utterance: latestOf(own.filter(told)) };
    }
    /** The phase of a call at `now`: in (its prompt drawn in), wait, out (streaming), settle, done. */
    function phaseOf(call, now) {
        if (call.endAt !== null && now >= call.endAt) return now - call.endAt < SETTLE_MS ? "settle" : "done";
        if (call.firstOutputAt !== null && now >= call.firstOutputAt) return "out";
        return now - call.t0 < IN_MS ? "in" : "wait";
    }
    /**
     * A grain's times, as shares of IN_MS (the one constant): it sets off by 0.55 of IN and travels at most 0.44 of it (the farther,
     * the later and the longer), so every grain is in before IN ends; in WAIT nothing but the nucleus moves.
     */
    function timing(r, rand) {
        const far = Math.min(1, r / 214);
        return { appear: IN_MS * (0.1 * rand() + 0.07 * far), delay: IN_MS * (0.07 + 0.38 * rand() + 0.1 * far), dur: IN_MS * (0.24 + 0.12 * far + 0.08 * rand()), size: 1.1 + rand() * 1.1 };
    }
    /**
     * Where a part's grains start: its kind's fixed place, else by its time; a part that told no time is not put at any time (not
     * at the newest): its grains are spread along its whole direction.
     */
    function distanceOf(source) {
        const r0 = NEAR[source.kind] ?? (source.minutes === undefined ? null : timeR(Math.abs(source.minutes)));
        return r0 === null ? (rand) => timeR(0) + rand() * (timeR(MAX_MINUTES) - timeR(0)) : (rand) => r0 * (0.95 + rand() * 0.1);
    }
    /** One part's grains: as many as its tokens (each grain a share of `unit`), its place by its kind and time, its brightness by its relevance. */
    function grainsOf(source, unit, rand) {
        const dir = DIR[source.kind], n = Math.max(1, Math.round(source.estimatedTokens / unit)), grains = [], place = distanceOf(source);
        const alpha = source.relevance === undefined ? 0.7 : 0.35 + 0.65 * source.relevance;
        for (let i = 0; i < n; i++) {
            const r = place(rand);
            grains.push({ a: dir.a + (rand() - 0.5) * 0.16, r, tokens: source.estimatedTokens / n, tint: dir.tint, alpha, ...timing(r, rand) });
        }
        return grains;
    }
    /** Other: a faint haze near the core, no direction. */
    function hazeOf(tokens, unit, rand) {
        const n = tokens > 0 ? Math.max(1, Math.round(tokens / unit)) : 0, grains = [];
        for (let i = 0; i < n; i++) { const r = 38 + rand() * 30; grains.push({ a: rand() * TAU, r, tokens: tokens / n, tint: "--h-haze", alpha: 0.25, ...timing(r, rand) }); }
        return grains;
    }
    function searchGrains(searches, unit, rand) {
        return searches.map((search) => {
            const n = search.estimatedTokens === null ? 14 : Math.max(3, Math.round(search.estimatedTokens / unit)), grains = [];
            for (let i = 0; i < n; i++) grains.push({ a: DIR.WebSearch.a + (rand() - 0.5) * 0.1, off: rand() * 250, r: 205 + rand() * 40, size: 1 + rand() * 1.4 });
            return { at: search.at, grains };
        });
    }
    /**
     * A call's grains, made once for its breath, and which of them each part has (its cloud is drawn round where they start). A grain
     * is a share of the tokens (`unit`): at least 60, and more for a large prompt, so that a frame draws a few hundred grains at most
     * however large the prompt is (the drawing's budget, not a limit of the amount).
     */
    const grainCache = new Map();
    function grainsOfCall(call) {
        const breath = call.breath;
        if (!breath) return { grains: [], groups: [], card: 0, total: 0, searches: [] };
        const key = `${call.id}|${breath.sources.length}|${breath.otherTokens}|${breath.searches.length}`;
        if (grainCache.get(call.id)?.key === key) return grainCache.get(call.id);
        const rand = seeded(call.id), total = inputOf(breath), grains = [], groups = [];
        const unit = Math.max(60, total / 420), card = breath.sources.filter((source) => source.kind === "CharaCard").reduce((sum, source) => sum + source.estimatedTokens, 0);
        const add = (kind, source, made) => { groups.push({ kind, source, from: grains.length, to: grains.length + made.length }); grains.push(...made); };
        for (const source of breath.sources) if (source.kind !== "CharaCard" && DIR[source.kind]) add(source.kind, source, grainsOf(source, unit, rand));
        if (breath.otherTokens > 0) add("Other", { kind: "Other", estimatedTokens: breath.otherTokens }, hazeOf(breath.otherTokens, unit, rand));
        const made = { key, grains, groups, card, total, searches: searchGrains(breath.searches, unit, rand) };
        grainCache.set(call.id, made);
        return made;
    }
    /** How far a grain has come (0 to 1): by its own time, and all of it soon after the output began (the prompt was read). */
    function progressOf(grain, call, now) {
        const q = clamp((now - call.t0 - grain.delay) / grain.dur);
        return call.firstOutputAt !== null && now > call.firstOutputAt ? Math.max(q, clamp((now - call.firstOutputAt) / 400)) : q;
    }
    /** How far the Character Card's ring has melted into the core (0 to 1): all of it once the output began. */
    function ringShare(call, now) {
        return call.firstOutputAt !== null && now > call.firstOutputAt ? 1 : clamp((now - call.t0 - 900) / 1400);
    }
    /** The share of the call's input already drawn in (0 to 1). */
    function absorbed(call, now) {
        const made = grainsOfCall(call);
        if (!made.total) return call.endAt !== null || call.firstOutputAt !== null ? 1 : 0;
        let sum = made.card * ringShare(call, now);
        for (const grain of made.grains) if (progressOf(grain, call, now) >= 1) sum += grain.tokens;
        return sum / made.total;
    }

    // ---- a cloud: particles round where the prompt's parts come from (a lobe at each part's grains, a ring for the card, a haze for Other) ----
    /** The parts of each kind the cloud holds, for the directions' names: their tokens (a Web search: how many). */
    function kindsOf(breath) {
        const kinds = {};
        for (const source of breath.sources) if (DIR[source.kind]) (kinds[source.kind] ??= { tokens: 0, searches: 0 }).tokens += source.estimatedTokens;
        if (breath.searches.length) (kinds.WebSearch ??= { tokens: 0, searches: 0 }).searches = breath.searches.length;
        return kinds;
    }
    /** The ring of the Character Card at the core (no direction, no time): it lights and closes in while the prompt is drawn in, and stays. */
    function cardParts(tokens, n, rand, model, cloud) {
        const col = mixed(model, unit("--h-card"), 0.45);
        for (let i = 0; i < n; i++) cloud.parts.push({ kind: "CharaCard", a: rand() * TAU, r: NEAR.CharaCard + gauss(rand) * 3.2, w: 0.7, col, born: 200 + rand() * 600 });
    }
    /**
     * A part's particles round where its grains start (each at one of them: their direction and distance, T290's): most about that
     * distance, some on the way to the core (pinched toward it), and for a part with a place a faint shell there. Each comes out as its
     * grain appears there, before the grain is drawn in. Other's (no direction): a haze round its grains near the core.
     */
    function lobeParts(group, grains, n, rand, model, cloud) {
        const tokens = group.source.estimatedTokens, haze = group.kind === "Other", dir = DIR[group.kind];
        const width = haze ? 0.5 : Math.min(0.24, 0.05 + 0.055 * Math.sqrt(tokens / 600)), tint = unit(haze ? "--h-haze" : dir.tint);
        const bright = haze ? 0.45 : group.source.relevance === undefined ? 0.75 : 0.35 + 0.65 * group.source.relevance, placed = !haze && (NEAR[group.kind] !== undefined || group.source.minutes !== undefined);
        for (let i = 0; i < n; i++) {
            const g = grains[group.from + Math.floor(rand() * (group.to - group.from))], u = rand(), jit = rand();
            let r, a, w = bright;
            if (placed && u < 0.1) { r = g.r + gauss(rand) * 2.2; a = rand() * TAU; w *= 0.28; }
            else { r = haze || u < 0.62 ? g.r + gauss(rand) * (3.5 + 0.05 * g.r) : g.r * (0.22 + 0.78 * Math.sqrt(rand())); a = g.a + gauss(rand) * width * (0.3 + 0.7 * clamp(r / g.r)); }
            const col = haze ? mixed(model, tint, 0.6) : mixed(mixed(model, tint, 0.28), [1, 1, 1], clamp(1 - r / 40) * 0.35);
            cloud.parts.push({ kind: group.kind, a, r: Math.max(4, r), w, col, grain: g, born: g.appear + jit * Math.max(0, g.delay - g.appear) });
        }
    }
    /** A Web search's tuft at WebSearch's place, out past the horizon: it comes out as its grains set off from outside (when its results came). */
    function tuftParts(search, n, rand, model, cloud) {
        const R = NEAR.WebSearch, width = 0.1, col = mixed(model, unit(DIR.WebSearch.tint), 0.28);
        for (let i = 0; i < n; i++) {
            const g = search.grains[Math.floor(rand() * search.grains.length)];
            cloud.parts.push({ kind: "WebSearch", a: DIR.WebSearch.a + gauss(rand) * width, r: R + gauss(rand) * (3.5 + 0.05 * R), w: 0.75, col, grain: { a: g.a, r: R }, bornAt: search.at + g.off });
        }
    }
    /** What a cloud is made of: when it changes (its prompt told, a search came in, its model's ink), the cloud is made again. */
    const cloudKey = (call) => `${call.breath.sources.length}|${call.breath.otherTokens}|${call.breath.searches.length}|${call.record.modelId ? inkOf(call.record.modelId) : ""}`;
    /**
     * An utterance's cloud, made once for its breath (again when a search came in: each part keeps its particles, seeded by the call
     * and the part). A particle stands for TPP tokens, fewer when the prompt is large (at most MAX_PARTS: the drawing's budget, not
     * a limit of the amount; each then weighs more, so the density is the same).
     */
    function cloudOf(call) {
        const breath = call.breath, made = grainsOfCall(call), color = call.record.modelId ? inkOf(call.record.modelId) : "--h-light", model = unit(color);
        const share = Math.min(1, MAX_PARTS / Math.max(1, inputOf(breath) / TPP)), count = (tokens) => Math.max(1, Math.round((tokens / TPP) * share));
        const cloud = { id: call.id, key: cloudKey(call), call, color, est: inputOf(breath), weight: 1 / share, parts: [], kinds: kindsOf(breath) };
        if (made.card > 0) cardParts(made.card, count(made.card), seeded(`${call.id}|card`), model, cloud);
        made.groups.forEach((group, index) => lobeParts(group, made.grains, count(group.source.estimatedTokens), seeded(`${call.id}|${index}`), model, cloud));
        made.searches.forEach((search, index) => tuftParts(search, count(breath.searches[index].estimatedTokens ?? WEB_TOKENS), seeded(`${call.id}|search|${index}`), model, cloud));
        cloud.parts.forEach((p, i) => { p.j1 = (i * 0.618034) % 1; p.j2 = (i * 0.754878) % 1; }); // T303: each particle's own phases of the wavering (spread evenly, the same each time)
        return cloud;
    }

    // ---- a Character's light: a density at its size and a glow at a quarter of it, kept while nothing moves ----
    function layerOf(size) {
        const half = Math.ceil((NEAR.WebSearch + 45) * size.s), side = half * 2, quarter = Math.ceil(side / 4);
        const off = document.createElement("canvas"), qoff = document.createElement("canvas");
        off.width = off.height = side; qoff.width = qoff.height = quarter;
        const octx = off.getContext("2d"), qctx = qoff.getContext("2d");
        return { s: size.s, half, side, quarter, acc: new Float32Array(side * side * 3), q: new Float32Array(quarter * quarter * 3), tmp: new Float32Array(quarter * quarter * 3),
            off, octx, img: octx.createImageData(side, side), qoff, qctx, qimg: qctx.createImageData(quarter, quarter) };
    }
    /** One particle's light at (x, y) from the nucleus (px), shared by its four pixels, and in the glow's pixel. */
    function splat(L, x, y, w, col) {
        const fx = x + L.half - 0.5, fy = y + L.half - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), S = L.side;
        if (ix < 0 || iy < 0 || ix >= S - 1 || iy >= S - 1) return;
        const dx = fx - ix, dy = fy - iy, at = (iy * S + ix) * 3;
        const spots = [[at, (1 - dx) * (1 - dy)], [at + 3, dx * (1 - dy)], [at + S * 3, (1 - dx) * dy], [at + S * 3 + 3, dx * dy]];
        for (const [o, k] of spots) { L.acc[o] += col[0] * w * k; L.acc[o + 1] += col[1] * w * k; L.acc[o + 2] += col[2] * w * k; }
        const qo = (Math.floor((y + L.half) / 4) * L.quarter + Math.floor((x + L.half) / 4)) * 3;
        L.q[qo] += col[0] * w; L.q[qo + 1] += col[1] * w; L.q[qo + 2] += col[2] * w;
    }
    /** A box blur of the glow (two passes, across then down). */
    function blur(src, dst, n, rad) {
        const run = (from, to, at) => {
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let c = 0; c < 3; c++) {
                let sum = 0;
                for (let k = Math.max(0, j - rad); k <= Math.min(n - 1, j + rad); k++) sum += from[at(i, k) * 3 + c];
                to[at(i, j) * 3 + c] = sum / (2 * rad + 1);
            }
        };
        for (let pass = 0; pass < 2; pass++) { run(src, dst, (i, k) => i * n + k); run(dst, src, (i, k) => k * n + i); }
    }
    /**
     * The density and its glow made pictures (a light's exposure: 1 - e^-x), the sums cleared for the next. A pixel's opacity is its
     * brightest channel, so that the picture adds light where it is drawn ("lighter") and nothing elsewhere (no dark square).
     */
    function expose(L) {
        const tone = (sums, data, gain) => {
            for (let i = 0, j = 0; i < sums.length; i += 3, j += 4) {
                if (sums[i] + sums[i + 1] + sums[i + 2] <= 0) { data[j + 3] = 0; continue; } // no light here (most of the picture)
                const r = 1 - Math.exp(-sums[i] * gain), g = 1 - Math.exp(-sums[i + 1] * gain), b = 1 - Math.exp(-sums[i + 2] * gain), a = Math.max(r, g, b);
                data[j] = (255 * r) / a; data[j + 1] = (255 * g) / a; data[j + 2] = (255 * b) / a; data[j + 3] = 255 * a;
            }
        };
        tone(L.acc, L.img.data, GAIN);
        L.octx.putImageData(L.img, 0, 0);
        blur(L.q, L.tmp, L.quarter, 3);
        tone(L.q, L.qimg.data, GLOW);
        L.qctx.putImageData(L.qimg, 0, 0);
        L.acc.fill(0); L.q.fill(0);
    }
    /** A cloud's particles into the layer, each where `place(p)` puts it ([r, a, alpha], or null: not yet). */
    function scatter(L, cloud, place, density) {
        for (const p of cloud.parts) {
            const v = place(p);
            if (!v || v[2] <= 0.003) continue;
            splat(L, Math.cos(v[1]) * v[0] * L.s, Math.sin(v[1]) * v[0] * L.s, 0.5 * p.w * v[2] * density * cloud.weight, p.col);
        }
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
    /** T303: how far a cloud has shrunk into the nucleus (0 to 1): none until its call ended, then over SHRINK_MS after SHRINK_FROM. */
    const shrinkOf = (cloud, now) => (cloud.call.endAt === null ? 0 : ease(clamp((now - cloud.call.endAt - SHRINK_FROM) / SHRINK_MS)));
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
     * call settles, a release of a reply that did not stream; T303: WAIT's wavering (J, 0 to 1).
     */
    function waveOf(item, now) {
        const call = item.motion, none = { A: 0, W: 0, front: null, J: 0 };
        if (item.quiet || !call) return none;
        const phase = phaseOf(call, now), W = call.firstOutputAt == null ? 0 : ((now - call.firstOutputAt) / 1000) * 7.5;
        const J = envelope(item, `${call.id}|wait`, phase === "wait" ? 1 : 0, now, WAVER_MS);
        if (phase === "out") {
            const rise = envelope(item, `${call.id}|out`, Math.min(1, (now - call.firstOutputAt) / 600), now, 600);
            item.lastA = (2.2 + 4.2 * streaming(item.out, now)) * rise;
            return { A: item.lastA, W, front: null, J };
        }
        if (phase !== "settle") return { ...none, J };
        if (call.firstOutputAt !== null) return { A: (item.lastA ?? 3) * Math.exp(((call.endAt - now) / 1000) * 3), W, front: null, J };
        const s = (now - call.endAt) / RELEASE_MS;
        return { A: 0, W: 0, front: s < 1 ? ease(s) * 260 : null, J };
    }
    /** The cloud's density against its estimate: once its call ended, the input the model reported (as the call settles). */
    function densityOf(cloud, now, quiet) {
        const call = cloud.call, reported = call.record.inputTokens;
        if (call.endAt === null || now < call.endAt || !(reported > 0) || !(cloud.est > 0)) return 1;
        return 1 + (reported / cloud.est - 1) * (quiet ? 1 : ease(clamp((now - call.endAt) / RELEASE_MS)));
    }
    /** How far a particle has come out (0 to 1): from its grain's appearing (all of it soon after the output began), or since its search came. */
    function bloomOf(p, call, now) {
        if (p.bornAt !== undefined) return ease(clamp((now - p.bornAt) / 500));
        const b = clamp((now - call.t0 - p.born) / 500);
        return ease(call.firstOutputAt !== null && now > call.firstOutputAt ? Math.max(b, clamp((now - call.firstOutputAt) / 400)) : b);
    }
    /**
     * Where a particle of the utterance's cloud is now: coming out from its grain's place, the card's ring closing in, the ripple, the
     * release; T303: WAIT's wavering (each particle on its own slow phases, j1 and j2: cloudOf) and the shrinking into the nucleus.
     */
    function placer(cloud, now, dim, wave, quiet) {
        const sh = quiet ? 0 : shrinkOf(cloud, now), t = now / 1000;
        return (p) => {
            const b = quiet ? 1 : bloomOf(p, cloud.call, now);
            if (b <= 0) return null;
            let r = p.r, a = p.a, al = b * dim;
            if (p.grain && b < 1) { r = p.grain.r + (p.r - p.grain.r) * b; a = p.grain.a + (p.a - p.grain.a) * b; }
            if (p.kind === "CharaCard") r = p.r + 18 * (1 - b);
            if (wave.A > 0) { const wv = Math.sin(r * 0.12 - wave.W); r += wave.A * wv * clamp(r / 30); a += wave.A * 0.005 * Math.sin(2 * a + now * 0.0031); al *= 1 + (0.6 * wv * wave.A) / 6.4; }
            if (wave.front !== null) { const dd = r - wave.front, k = Math.exp((-dd * dd) / 300); r += 7 * k; al *= 1 + 0.8 * k; }
            if (wave.J > 0) {
                const s1 = Math.sin(TAU * (t * (0.22 + 0.4 * p.j1) + p.j2)), s2 = Math.sin(TAU * (t * (0.18 + 0.35 * p.j2) + p.j1));
                r += wave.J * (1.6 + 0.045 * r) * s1 * clamp(r / 24); a += (wave.J * (1.2 + 0.03 * r) * s2) / Math.max(r, 12); al *= 1 + 0.35 * wave.J * s1 * s2;
            }
            return sh > 0 ? [toNucleus(r, sh), a, al * (1 - sh * sh)] : [r, a, al];
        };
    }
    /** T303: a distance from the nucleus as a cloud shrinks into it (`sh`: 0 to 1), to a point there. */
    const toNucleus = (r, sh) => r * (1 - sh) + 2 * sh;
    /** How far the cloud of before has faded (0 to 1): it thins where it is while the new utterance's prompt is drawn in (IN). */
    const fadeOf = (item, now) => (item.prev && item.cloud && !item.quiet ? ease(clamp((now - item.cloud.call.t0) / IN_MS)) : 1);
    /**
     * Whether the layer changes from one frame to the next (else it is kept as it was drawn): only while IN, a search's tuft, WAIT's
     * wavering ("waver" when it is all that moves it), OUT, the settling or the shrinking move it.
     */
    function moving(item, now, wave) {
        if (item.quiet || !item.cloud) return false;
        const call = item.cloud.call, inhaling = now - call.t0 < IN_MS && phaseOf(call, now) !== "done"; // every particle is out by IN's end
        const searching = item.cloud.parts.some((p) => p.bornAt !== undefined && now - p.bornAt >= -100 && now - p.bornAt < 600);
        const shrinking = call.endAt !== null && now >= call.endAt && !shrunk(call, now);
        if (inhaling || searching || shrinking || wave.A > 0.01 || wave.front !== null) return true;
        return wave.J > 0 ? "waver" : false;
    }
    /** The layer rendered anew: the cloud of before thinning where it is (as much as was left of it), the utterance's as `placer` puts each particle. */
    function renderLayer(item, { now, dim, wave, density }) {
        const k = fadeOf(item, now);
        const sp = item.quiet || !item.prev ? 0 : shrinkOf(item.prev, now);
        if (k < 1) scatter(item.layer, item.prev, (p) => [toNucleus(p.r, sp), p.a, (1 - k) * dim * (1 - sp * sp)], 1);
        if (item.cloud) scatter(item.layer, item.cloud, placer(item.cloud, now, dim, wave, item.quiet), density);
        expose(item.layer);
    }
    /** The layer of a Character's clouds now: the one of before fading, the utterance's coming out and moving. */
    function drawClouds(item, now, dim) {
        const cloud = item.cloud, wave = waveOf(item, now);
        const density = cloud ? densityOf(cloud, now, item.quiet) : 1, key = `${cloud?.id}|${cloud?.key}|${item.sizeName}|${dim}|${density.toFixed(3)}|${item.prev ? fadeOf(item, now) : 1}|${cloud && shrunk(cloud.call, now)}`;
        const moves = moving(item, now, wave), due = moves !== "waver" || !(now - item.renderedAt < WAVER_FRAME_MS / Math.min(1, item.size.s));
        if ((moves && due) || (!moves && item.layerKey !== key)) {
            renderLayer(item, { now, dim, wave, density });
            Object.assign(item, { layerKey: moves ? null : key, renderedAt: now });
        }
        const { ctx, size, layer } = item, x = size.cx - layer.half, y = size.cy - layer.half;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(layer.qoff, x, y, layer.quarter * 4, layer.quarter * 4);
        ctx.drawImage(layer.off, x, y);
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
        const { ctx, size } = item, { cx, cy, s } = size, named = item.sizeName === "large";
        ctx.lineWidth = 1;
        for (const [minutes, label] of SHELLS) {
            const r = timeR(minutes) * s;
            ctx.strokeStyle = rgba("--h-veil", LINE_ALPHA); ctx.setLineDash([2, 5]);
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
            if (!named) continue;
            ctx.font = `300 8px ${scene.font}`; ctx.fillStyle = rgba("--h-text-sub", WORD_ALPHA); ctx.textAlign = "center";
            ctx.fillText(label, cx + Math.cos(Math.PI / 3) * r, cy + Math.sin(Math.PI / 3) * r + 3);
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
    /** IN (T290's, the same): each grain appears at its part's place (its direction and distance) and is drawn from there into the nucleus. */
    function drawGrains(item, call, now, dim) {
        const sinceStart = now - call.t0;
        for (const grain of grainsOfCall(call).grains) {
            if (sinceStart < grain.appear) continue;
            const q = progressOf(grain, call, now);
            if (q >= 1) continue;
            const e = q * q * (1.6 - 0.6 * q), alpha = grain.alpha * clamp((sinceStart - grain.appear) / 400) * (q > 0.85 ? (1 - q) / 0.15 : 1) * dim;
            grainAt(item, grain.a, grain.r + (6 - grain.r) * e, q > 0 ? grain.r + (6 - grain.r) * Math.max(0, e - 0.08) : null, grain.tint, grain.size, alpha);
        }
    }
    /** A Web search's results, flying in from outside at the second they came (T290's, the same); returns the nucleus's swell from them. */
    function drawSearches(item, call, now, dim) {
        let swell = 0;
        for (const search of grainsOfCall(call).searches) {
            for (const grain of search.grains) {
                const q = clamp((now - search.at - grain.off) / 1400);
                if (q <= 0 || q >= 1) continue;
                const e = q * q;
                grainAt(item, grain.a, grain.r + (6 - grain.r) * e, grain.r + (6 - grain.r) * Math.max(0, e - 0.12), DIR.WebSearch.tint, grain.size, 0.85 * (q > 0.85 ? (1 - q) / 0.15 : 1) * dim);
            }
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
        if (now.level > 0) { ctx.strokeStyle = rgba(now.modelId ? inkOf(now.modelId) : "--h-light", 0.75); ctx.lineWidth = 1.8 * size.s; ctx.beginPath(); ctx.arc(size.cx, size.cy, R, a0, angle(now.level)); ctx.stroke(); }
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
        let swell = 0;
        if (!item.quiet) for (const call of item.calls) { drawGrains(item, call, now, dim); swell += drawSearches(item, call, now, dim); }
        if (item.sizeName === "large") drawMarks(item, litOf(item, now), now);
        drawNucleus(item, now, swell, dim);
        drawTelltale(item, dim);
        ctx.globalCompositeOperation = "source-over";
    }
    /** Whether a Character moves now (a call of it not done, or its layer moving: its cloud shrinking too): else it is not drawn again until an answer changes it. */
    const busy = (item, now) => item.calls.some((call) => phaseOf(call, now) !== "done") || item.layerKey === null;
    /** T303: what a Character shows while it does not move (at an answer it is drawn again only when this changed): its size, clouds, Tell Tale. */
    const lookOf = (item) => JSON.stringify([item.sizeKey, item.quiet, item.cloud?.id, item.cloud?.key, item.prev?.id, item.telltaleNow.level, item.telltaleNow.modelId && inkOf(item.telltaleNow.modelId),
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
        for (const item of scene.items.values()) if (dropShrunk(item, now)) { drawBeing(item, now); item.look = lookOf(item); }
        showWords();
    }

    // ---- the words: the directions' names, the chosen one's numbers (and the one's under the pointer), each one's name, state and total ----
    function build() {
        const wrap = el("div", "aura"), beings = el("div", "aura-beings"), foot = el("div", "aura-foot");
        const key = el("div", "aura-key", "direction = where the prompt came from (14 kinds) · density = tokens from it · distance = how old (card: ring at the nucleus; 1h · 1d · 1mo · 1y, log) · ripples = the reply streaming · thin ring = output speed, its tick the peak (click a Character to reset)");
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
        const directions = el("div", "being-directions"), panel = el("div", "being-panel"), name = el("div", "being-name"), line = el("div", "being-line"), total = el("div", "being-total");
        box.append(canvas, directions, panel, name, line, total);
        directions.hidden = panel.hidden = true; // the chosen Character's (sizeBeing) and the one under the pointer's numbers (panelOf)
        // the Tell Tale's value now (app.js telltaleButton): the output speed now and its model, read at the press
        const telltaleNow = { level: 0, modelId: null };
        item = { box, canvas, ctx: canvas.getContext("2d"), directions, panel, name, line, total, character, telltaleNow, cloud: null, prev: null, motion: null, env: new Map(),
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
    /** A Character's picture at its size (large: the chosen one, as wide as the row lets it): the canvas and its layer made again when the size changed. */
    function sizeBeing(item, large) {
        const name = large ? "large" : "small", fit = fitOf(name), key = `${name} ${fit.toFixed(3)}`;
        item.box.classList.toggle("chosen", large);
        item.directions.hidden = !large; item.total.hidden = large;
        if (item.sizeKey === key) return;
        const base = SIZES[name], size = { s: base.s * fit, w: Math.round(base.w * fit), h: Math.round(base.h * fit), cx: base.cx * fit, cy: base.cy * fit };
        item.box.style.setProperty("--fit", fit.toFixed(3)); // the picture's boxes in taste-2030s.css
        Object.assign(item, { sizeName: name, sizeKey: key, size, layer: layerOf(size), layerKey: null, renderedAt: -Infinity, words: {} });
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
     * The Character chosen: the one clicked while it is shown; else the one speaking (a call running: of several, the one whose call
     * started last); else the one most recently active (app.js characterLastActivity;
     * the first shown when none was).
     */
    function chosenOf(state, order) {
        if (order.some((character) => character.id === clicked)) return clicked;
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
     * The utterance's cloud of this answer: a new one when a newer utterance told its prompt (the one before fades where it is), made
     * again when what it is made of changed. T303: a cloud that shrank into the nucleus is gone (and its utterance is not taken again).
     */
    function takeCloud(item, utterance, now) {
        const over = (call) => shrunk(call, now);
        dropShrunk(item, now);
        if (!utterance || utterance.id === item.gone || over(utterance)) return;
        if (!item.cloud || (utterance.id !== item.cloud.id && utterance.t0 >= item.cloud.call.t0)) { item.prev = item.cloud; item.cloud = cloudOf(utterance); }
        else if (utterance.id === item.cloud.id) item.cloud = cloudKey(utterance) === item.cloud.key ? Object.assign(item.cloud, { call: utterance }) : cloudOf(utterance);
        if (item.prev && now - item.cloud.call.t0 > IN_MS) item.prev = null; // faded
    }
    /** A Character's calls of this answer: its utterance's cloud, the call that moves it, and its Tell Tale (app.js pushTelltale). */
    function refreshBeing(state, character, now) {
        const item = beingOf(character), { calls, utterance } = callsOf(state, character, now), motion = latestOf(calls);
        if (motion?.id !== item.motion?.id) item.env.clear(); // T303: the strengths of the call that moved it (envelope)
        Object.assign(item, { character, calls, motion, out: outputOf(state, character, motion) });
        takeCloud(item, utterance, now);
        const speed = outputSpeed(state, character);
        pushTelltale(telltaleKey(character.id), speed.level, speed.modelId);
        Object.assign(item.telltaleNow, speed);
        item.name.textContent = character.name;
        return item;
    }
    /** The Characters no longer shown and the breaths no longer told are forgotten (a cloud keeps its own particles). */
    function forgetGone(state, order) {
        for (const id of [...scene.items.keys()]) if (!order.some((character) => character.id === id)) scene.items.delete(id);
        for (const id of [...grainCache.keys()]) if (!state.breath?.[id]) grainCache.delete(id);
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
        chosen = chosenOf(state, order);
        if (refreshSizes(true) && !still() && !scene.raf) scene.raf = requestAnimationFrame(frame); // T303: frames only while one moves
    });
})();
