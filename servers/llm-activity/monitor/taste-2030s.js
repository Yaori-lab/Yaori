// T288 / T290: the 2030s taste, the night (taste-2030s.css): no table and no frames. Each Character is a shape of light, one petal
// for each of its functions (the axes, clockwise from the top; an axis in two has its Main and Aux petals side by side), its length
// the function's tokens in the mode shown (today's, or the last 60 seconds'), its color the model's. One Character is always chosen,
// at first the one most recently active; its numbers are always shown (each function's tokens, Main and Aux, and in the middle
// today's tokens with In and Out); clicking another chooses it, and the one under the pointer shows its numbers meanwhile.
// T290: a call breathes, from the real call only (/api/state: its start, its first output and end, and its breath, src/call-breath.ts):
// IN, its prompt drawn into the core as grains of light, each part of the prompt from the direction of where it comes from (14
// directions round the clock, grouped; nearer the core the more recent; as many grains as its estimated tokens, the brighter the
// more relevant; the Character Card a ring round the core that melts in; Other a faint haze near the core), the core swelling, and
// the call's petal growing as the grains arrive; WAIT, while no output came, only the core pulses; OUT, waves running along the
// petal while the reply streams, wobbling with its amount (a reply that does not stream: one release at its end); then the petal
// settles to the tokens the model reported. A Web search whose results came in flies in from outside. Around the chosen Character
// only: the 14 directions, small. Most recent only: a faint arc at the furthest reach of each petal (the Tell Tale: app.js's, kept by
// the page; a click on the Character, or Enter or Space, puts its petals' back to their reach now, a new operational date to none).
// Its colours are the taste's variables (taste-2030s.css: the canvas reads them by name) and the models' inks (era-kit.js ERA.ink).
(() => {
    const { el, fmt } = ERA;
    const W = 400, H = 480, CX = W / 2, CY = 240, R0 = 26, RSPAN = 118, TAU = Math.PI * 2;
    const HORIZON = 172;
    /** The 14 directions: clock degrees (0 at the top, clockwise), grouped, a gap between the groups (the approved sample); the kinds of call-breath.ts BREATH_SOURCE_KINDS in their order (R13: era-2030s test). */
    const GROUPS = [
        { name: "self", tint: "--h-dir-self", kinds: [["Deliberation", -30], ["CharaCard", -10], ["Identity", 10], ["ActiveContext", 30]] },
        { name: "conversation & memory", tint: "--h-dir-memory", kinds: [["Conversation", 70], ["RecentEpisodic", 90], ["LongTerm", 110], ["DirectChatArchive", 130]] },
        { name: "knowledge & outside", tint: "--h-dir-knowledge", kinds: [["SemanticK", 170], ["RAG", 190], ["Lorebook", 210], ["Attachment", 230], ["WebSearch", 250]] },
        { name: "future", tint: "--h-dir-future", kinds: [["Schedule", 300]] },
    ];
    const DIR = {};
    for (const group of GROUPS) for (const [kind, deg] of group.kinds) DIR[kind] = { deg, a: ((deg - 90) * Math.PI) / 180, tint: group.tint };
    /** Distance from the core: by time for the kinds that have one (log, 1 minute to 2 years), else fixed (the sample's rules). */
    const MAX_MINUTES = 2 * 525_600;
    const timeR = (minutes) => 66 + (112 * Math.log10(1 + Math.max(0, minutes))) / Math.log10(1 + MAX_MINUTES);
    const NEAR = { CharaCard: R0 + 6, Identity: 44, Deliberation: 56, ActiveContext: 58, RAG: 150, Lorebook: 138, WebSearch: 205 };
    const IN_MS = 3_600, SETTLE_MS = 1_200, KEEP_MS = 8_000, GROW_MS = 500;
    let scene = null, chosen = null, hovered = null, latest = null, shownKey = "", lastFrame = 0;
    const angleOf = (k, n) => -Math.PI / 2 + (k * TAU) / n;
    const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
    const ease = (p) => p * p * (3 - 2 * p);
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
    const rgba = (color, alpha) => { const [r, g, b] = Array.isArray(color) ? color : rgbOf(color); return `rgba(${r},${g},${b},${alpha})`; };
    /** A model's ink (ERA.ink: its lightness held for the dark ground) as the page computes it, for the canvas (which reads no variables). */
    const inks = new Map();
    function inkOf(modelId) {
        const ink = ERA.ink(modelId);
        if (!inks.has(ink)) { scene.ink.style.setProperty("--c", ink); inks.set(ink, getComputedStyle(scene.ink).color); }
        return inks.get(ink);
    }
    const still = () => gaugeStill(); // app.js: the reduced motion the system asks for
    /** A number from a text, the same each time (a call's grains keep their places from one answer to the next). */
    function seeded(text) {
        let h = 2166136261;
        for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
    }

    // ---- the calls and their breath ----
    /** Where a purpose is drawn: its axis's index and whether it is the Aux half (null: on no axis). */
    function placeOf(state, purpose) {
        const k = state.monitor.axes.findIndex((axis) => axis.purposes.includes(purpose));
        return k < 0 ? null : { k, aux: Boolean(state.monitor.axes[k].auxPurposes?.includes(purpose)) };
    }
    /** A Character's calls that breathe now: those running, and those that ended a moment ago (settling). */
    function callsOf(state, character, now) {
        const records = [...state.telemetry.active, ...state.telemetry.recent.filter((record) => record.completedAt !== null && now - record.completedAt <= KEEP_MS)];
        return records.filter((record) => record.characterId === character.id).flatMap((record) => {
            const place = placeOf(state, record.purpose);
            if (!place) return [];
            const breath = state.breath?.[record.callId] ?? null;
            return [{ id: record.callId, record, place, breath, t0: record.startedAt, firstOutputAt: breath?.firstOutputAt ?? null, endAt: record.completedAt ?? null }];
        });
    }
    /** The phase of a call at `now`: in (its prompt drawn in), wait, out (streaming), settle, done. */
    function phaseOf(call, now) {
        if (call.endAt !== null && now >= call.endAt) return now - call.endAt < SETTLE_MS ? "settle" : "done";
        if (call.firstOutputAt !== null && now >= call.firstOutputAt) return "out";
        return now - call.t0 < IN_MS ? "in" : "wait";
    }
    /**
     * A grain's times, as shares of IN_MS (the one constant): it sets off by 0.55 of IN and travels at most 0.44 of it (the farther,
     * the later and the longer), so every grain is in before IN ends; in WAIT nothing but the core moves.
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
     * A call's grains, made once for its breath. A grain is a share of the tokens (`unit`): at least 60, and more for a large prompt,
     * so that a frame draws a few hundred grains at most however large the prompt is (the drawing's budget, not a limit of the amount).
     */
    const grainCache = new Map();
    /** A call's input as its breath tells it: its parts and Other add up to the input's estimate (call-breath.ts parseBreath). */
    const inputOf = (breath) => breath.sources.reduce((sum, source) => sum + source.estimatedTokens, breath.otherTokens);
    function grainsOfCall(call) {
        const breath = call.breath;
        if (!breath) return { grains: [], card: 0, total: 0, searches: [] };
        const key = `${call.id}|${breath.sources.length}|${breath.otherTokens}|${breath.searches.length}`;
        if (grainCache.get(call.id)?.key === key) return grainCache.get(call.id);
        const rand = seeded(call.id), total = inputOf(breath);
        const unit = Math.max(60, total / 420), card = breath.sources.filter((source) => source.kind === "CharaCard").reduce((sum, source) => sum + source.estimatedTokens, 0);
        const grains = [...breath.sources.filter((source) => source.kind !== "CharaCard" && DIR[source.kind]).flatMap((source) => grainsOf(source, unit, rand)), ...hazeOf(breath.otherTokens, unit, rand)];
        const made = { key, grains, card, total, searches: searchGrains(breath.searches, unit, rand) };
        grainCache.set(call.id, made);
        return made;
    }
    /** How far a grain has come (0 to 1): by its own time, and all of it soon after the output began (the prompt was read). */
    function progressOf(grain, call, now) {
        const q = clamp((now - call.t0 - grain.delay) / grain.dur);
        return call.firstOutputAt !== null && now > call.firstOutputAt ? Math.max(q, clamp((now - call.firstOutputAt) / 400)) : q;
    }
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

    // ---- the petals ----
    function maxPartOf(state) {
        let max = 1;
        for (const character of state.characters) for (const axis of state.monitor.axes) for (const part of ERA.partsOf(character, axis)) max = Math.max(max, ERA.amountOf(state, character, axis, part));
        return max;
    }
    /** The output of a petal's series (any model) in each second of the last minute. */
    function outputOf(state, character, axis, part) {
        const span = state.history?.recent, output = new Array(span?.points ?? 0).fill(0);
        for (const series of (span?.series ?? []).filter((item) => item.characterId === character.id && item.axisId === axis.id && item.role === part.role)) series.output.forEach((value, i) => { output[i] += value; });
        return { output, endAt: span?.endAt ?? 0, stepMs: span?.stepMs ?? 1000 };
    }
    /** A Character's petals: one per axis, two (Main, Aux) for an axis in two; each with its tokens, color and output of the last minute. */
    function petalsOf(state, character) {
        const axes = state.monitor.axes, n = axes.length, petals = [];
        axes.forEach((axis, k) => {
            const parts = ERA.partsOf(character, axis);
            parts.forEach((part, j) => {
                const modelId = ERA.modelOf(state, character, axis, part), offset = parts.length > 1 ? (j === 0 ? -0.12 : 0.12) : 0;
                petals.push({ k, aux: j === 1, angle: angleOf(k, n) + offset, tokens: ERA.amountOf(state, character, axis, part), modelId, color: modelId ? inkOf(modelId) : null,
                    phase: (k * 1.7 + j) % TAU, ...outputOf(state, character, axis, part) });
            });
        });
        return petals;
    }
    const sameAt = (call, petal) => call.place.k === petal.k && call.place.aux === petal.aux;
    /** The output a running call streamed so far (the history's seconds since its start). */
    function streamedOf(call, petal) {
        let sum = 0;
        petal.output.forEach((value, i) => { if (petal.endAt - (petal.output.length - i) * petal.stepMs >= call.t0 - petal.stepMs) sum += value; });
        return sum;
    }
    /**
     * The tokens a petal is to show now: its amount in the mode shown, with its running calls' input only as far as it was drawn in
     * (Tokens today: the amount has a call once it ended, so the drawn-in input and the output so far are added; Most recent: the
     * amount has the input's estimate from the start, so what is not drawn in yet is taken off). Once a call ended, its reported tokens.
     */
    function targetOf(petal, calls, now) {
        let value = petal.tokens;
        for (const call of calls) {
            if (!sameAt(call, petal) || call.endAt !== null) continue;
            const share = absorbed(call, now), input = grainsOfCall(call).total;
            value += ERA.today() ? share * input + streamedOf(call, petal) : -(1 - share) * input;
        }
        return Math.max(0, value);
    }
    /**
     * How long (ms) until a petal must show its target: the end of IN of its calls that wait for their output (0: one is past it,
     * so the petal is settled in WAIT); null: none.
     */
    function dueOf(petal, calls, now) {
        let due = null;
        for (const call of calls) if (sameAt(call, petal) && call.endAt === null && call.firstOutputAt === null) due = Math.max(due ?? 0, Math.max(0, call.t0 + IN_MS - now));
        return due;
    }
    /** The tokens drawn: they follow the target smoothly (a petal grows as the grains arrive, is there by the end of IN, and settles to the reported count). */
    function followTarget(petal, target, dt, due) {
        if (petal.shown === undefined || still() || due === 0) { petal.shown = target; return; }
        petal.shown += (target - petal.shown) * Math.max(1 - Math.exp(-dt / GROW_MS), due === null ? 0 : Math.min(1, dt / due));
        if (Math.abs(target - petal.shown) < 0.5) petal.shown = target;
    }

    function build() {
        const wrap = el("div", "aura"), beings = el("div", "aura-beings"), foot = el("div", "aura-foot"), key = el("div", "aura-key");
        const models = el("button", "aura-models");
        models.type = "button";
        models.title = "Choose each model's color";
        models.addEventListener("click", () => showColorPanel(colorsPanel.hidden));
        const ink = el("i", "aura-ink"); // where a model's ink is computed for the canvas (inkOf), not shown
        foot.append(key, models);
        wrap.append(beings, foot, ink);
        beings.addEventListener("mouseleave", () => { hovered = null; showNumbers(); });
        scene = { wrap, beings, key, models, ink, items: new Map(), raf: 0, maxPart: 1 };
    }
    function beingOf(character) {
        let item = scene.items.get(character.id);
        if (item) return item;
        const box = el("div", "being"), canvas = document.createElement("canvas");
        canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio;
        canvas.className = "being-light";
        const labels = el("div", "being-labels"), directions = el("div", "being-directions"), center = el("div", "being-center"), name = el("div", "being-name"), line = el("div", "being-line");
        box.append(canvas, directions, labels, center, name, line);
        // the Tell Tale's value now (app.js telltaleButton): its petals' reach now, by their keys (telltaleKey), filled as they are drawn
        const telltaleNow = { level: 0, modelId: null, parts: new Map() };
        item = { box, canvas, ctx: canvas.getContext("2d"), labels, directions, center, name, line, petals: [], calls: [], character, telltaleNow };
        box.addEventListener("mouseenter", () => { hovered = character.id; showNumbers(); });
        const choose = () => { chosen = character.id; showNumbers(); };
        box.addEventListener("click", choose);
        box.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") choose(); });
        telltaleButton(box, telltaleKey(character.id), telltaleNow); // after choose: the drawing it asks for has the Character chosen
        scene.items.set(character.id, item);
        return item;
    }
    function drawKey(state) {
        const axes = state.monitor.axes, n = axes.length, ns = "http://www.w3.org/2000/svg";
        const glyph = document.createElementNS(ns, "svg");
        glyph.setAttribute("viewBox", "0 0 64 64"); glyph.setAttribute("class", "aura-key-glyph");
        const spokes = document.createElementNS(ns, "path");
        spokes.setAttribute("d", axes.map((_, k) => `M32 32 L${(32 + Math.cos(angleOf(k, n)) * 22).toFixed(1)} ${(32 + Math.sin(angleOf(k, n)) * 22).toFixed(1)}`).join(" "));
        spokes.setAttribute("class", "aura-key-spokes");
        glyph.append(spokes);
        axes.forEach((_, k) => {
            const number = document.createElementNS(ns, "text");
            number.setAttribute("x", (32 + Math.cos(angleOf(k, n)) * 27).toFixed(1)); number.setAttribute("y", (32 + Math.sin(angleOf(k, n)) * 27 + 2.6).toFixed(1));
            number.setAttribute("class", "aura-key-number"); number.textContent = String(k + 1);
            glyph.append(number);
        });
        const list = el("div", "aura-key-list");
        axes.forEach((axis, k) => { const item = el("span", "", axisLabel(axis)); item.prepend(el("b", "", String(k + 1))); list.append(item); });
        const body = el("div", "aura-key-body");
        body.append(list, el("div", "aura-key-lead", `${n === 7 ? "seven" : n} functions, clockwise from the top · main and aux side by side · click a Character for its numbers · around it: where its prompt comes from (nearer = more recent)`));
        scene.key.replaceChildren(glyph, body);
    }
    function drawModels(state) {
        scene.models.replaceChildren(...legendModelIds(state).map((id) => { const item = el("span", "", id); item.style.setProperty("--c", ERA.ink(id)); item.prepend(el("i")); return item; }));
    }
    function stateLine(state, character) {
        const running = state.telemetry.active.find((record) => record.characterId === character.id);
        if (!running) return el("span", "", "resting");
        const live = el("span", "live"), input = state.breath?.[running.callId];
        live.style.setProperty("--c", ERA.ink(running.modelId));
        const estimate = input ? ` · in ~${fmt(inputOf(input))} est` : "";
        live.append(el("i"), document.createTextNode(`${ERA.verbOf(running.purpose)} · ${running.modelId}${estimate}`));
        return live;
    }
    /** The Character chosen: the one clicked while it is shown, else the one most recently active (the first shown when none was). */
    function chosenOf(state, order) {
        if (order.some((character) => character.id === chosen)) return chosen;
        const latestActive = [...order].sort((a, b) => (b.lastActivityAt ?? -Infinity) - (a.lastActivityAt ?? -Infinity))[0];
        return latestActive?.id ?? null;
    }

    const levelOf = (tokens) => (tokens > 0 ? Math.sqrt(tokens / scene.maxPart) : 0);
    /** One function's label, out past its petal's tip (above or below the tip where that leaves the Character's square). */
    function placeLabel(label, item, k, n) {
        const a = angleOf(k, n), cx = Math.cos(a), sy = Math.sin(a);
        const tip = Math.max(...item.petals.filter((petal) => petal.k === k).map((petal) => R0 + RSPAN * Math.min(1.2, levelOf(petal.tokens) * 1.2)));
        const r = Math.max(tip + 20, 96), x = CX + cx * r, y = CY + sy * r, tx = CX + cx * tip, ty = CY + sy * tip;
        label.style.justifyItems = cx > 0.3 ? "start" : cx < -0.3 ? "end" : "center";
        const w = label.offsetWidth, h = label.offsetHeight;
        const tries = [[x - w * (cx > 0.3 ? 0 : cx < -0.3 ? 1 : 0.5), y - h * (sy > 0.6 ? 0 : sy < -0.6 ? 1 : 0.5)], [tx - w / 2, sy >= 0 ? ty + 16 : ty - 16 - h], [tx - w / 2, sy >= 0 ? ty - 16 - h : ty + 16]];
        const fits = ([left, top]) => left >= 2 && left + w <= W - 2 && top >= 0 && top + h <= H;
        let [left, top] = tries.find(fits) ?? tries[0];
        if (!fits([left, top])) label.style.justifyItems = "center";
        left = Math.max(2, Math.min(W - w - 2, left)); top = Math.max(0, Math.min(H - h, top));
        label.style.insetInlineStart = `${left}px`; label.style.top = `${top}px`; // .being is a picture in its own coordinates (direction: ltr)
    }
    function numbersOf(item) {
        const character = item.character, axes = latest.monitor.axes;
        axes.forEach((axis, k) => {
            const parts = ERA.partsOf(character, axis), amounts = parts.map((part) => ERA.amountOf(latest, character, axis, part)), sum = ERA.sum(amounts);
            const label = el("div", `being-label${sum > 0 ? "" : " zero"}`);
            label.append(el("span", "bl-name", axisLabel(axis)), el("span", "bl-num", fmt(sum)));
            if (parts.length > 1) label.append(el("span", "bl-roles", `main ${fmt(amounts[0])} · aux ${fmt(amounts[1])}`));
            item.labels.append(label);
            placeLabel(label, item, k, axes.length);
        });
        item.center.append(el("span", "bc-num", fmt(character.totalTokensDay)), el("span", "bc-unit", "tokens today"), el("span", "bc-io", `in ${fmt(character.inputTokensDay)} · out ${fmt(character.outputTokensDay)}`));
    }
    /** The parts of the chosen Character's latest call that told them, by kind: its tokens (a Web search: how many, or its tokens). */
    function directionAmounts(item) {
        const call = item.calls.filter((one) => one.breath).sort((a, b) => b.t0 - a.t0)[0];
        const amounts = {};
        for (const source of call?.breath.sources ?? []) amounts[source.kind] = (amounts[source.kind] ?? 0) + source.estimatedTokens;
        const searches = call?.breath.searches ?? [];
        if (searches.length) amounts.WebSearch = searches.some((search) => search.estimatedTokens === null) ? `×${searches.length}` : searches.reduce((sum, search) => sum + search.estimatedTokens, 0);
        return amounts;
    }
    /** A label's box in the Character's picture. */
    const boxOf = (node) => ({ left: parseFloat(node.style.insetInlineStart), top: parseFloat(node.style.top), w: node.offsetWidth, h: node.offsetHeight });
    const overlap = (a, b) => a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;
    /**
     * The 14 directions' names round the chosen Character, small, with the amount of its latest call that told them. A name under one
     * of its numbers steps back while the numbers are forward (it comes forward while the prompt is drawn in: .inhaling).
     */
    function directionsOf(item) {
        const amounts = directionAmounts(item), numbers = [...item.labels.children].map(boxOf);
        for (const kind of Object.keys(DIR)) {
            const dir = DIR[kind], x = CX + Math.cos(dir.a) * (HORIZON + 10), y = CY + Math.sin(dir.a) * (HORIZON + 10);
            const label = el("div", `being-direction${amounts[kind] ? " told" : ""}`);
            label.append(el("span", "bd-name", kind));
            if (amounts[kind]) label.append(el("span", "bd-num", typeof amounts[kind] === "string" ? amounts[kind] : `~${fmt(amounts[kind])}`));
            item.directions.append(label);
            const w = label.offsetWidth, h = label.offsetHeight, ux = Math.cos(dir.a), uy = Math.sin(dir.a);
            label.style.insetInlineStart = `${(x - w * (ux > 0.2 ? 0 : ux < -0.2 ? 1 : 0.5)).toFixed(1)}px`;
            label.style.top = `${(y - h * (uy < -0.5 ? 1 : uy > 0.5 ? 0 : 0.5)).toFixed(1)}px`;
            label.classList.toggle("under-number", numbers.some((box) => overlap(box, boxOf(label))));
        }
    }
    /** The numbers of the Character under the pointer, else of the one chosen; the others step back. */
    function showNumbers() {
        if (!scene || !latest) return;
        const focus = hovered ?? chosen;
        const key = JSON.stringify([focus, chosen, ERA.today(), latest.characters, latest.history?.minutes, latest.history?.recent?.series, latest.breath, [...scene.items.keys()]]);
        if (key === shownKey) return; // the same: not drawn again (a label would fade in again)
        shownKey = key;
        scene.wrap.classList.toggle("focused", focus != null);
        for (const [id, item] of scene.items) {
            item.box.classList.toggle("shown", id === focus);
            item.box.classList.toggle("chosen", id === chosen);
            item.labels.replaceChildren();
            item.center.replaceChildren();
            item.directions.replaceChildren();
            if (id === focus) numbersOf(item);
            if (id === chosen) directionsOf(item);
        }
    }

    // ---- the light ----
    /** How strongly the petal's output streams now: the output of its last two seconds against its most (none while it waits). */
    function streaming(petal, now) {
        if (!petal.output.length) return 0;
        const most = Math.max(1, ...petal.output), index = petal.output.length - 1 - Math.floor((now - petal.endAt + petal.stepMs) / petal.stepMs);
        return Math.max(petal.output[index] ?? 0, petal.output[index - 1] ?? 0) / most;
    }
    /**
     * How still a Character's light is held for its calls (0 to 1): it calms through IN, is still in WAIT and OUT (only the core
     * pulses; OUT has its waves) and loosens again as the call settles. Without calls (0) the petals sway (the look of no call, as the approved sample moves).
     */
    function calmOf(calls, now) {
        let calm = 0;
        for (const call of calls) {
            const phase = phaseOf(call, now);
            calm = Math.max(calm, phase === "in" ? ease(clamp((now - call.t0) / IN_MS)) : phase === "settle" ? 1 - ease(clamp((now - call.endAt) / SETTLE_MS)) : phase === "done" ? 0 : 1);
        }
        return calm;
    }
    /** A petal's length (1: its amount): its amount itself when still (reduced motion, or held for a call), else a slow sway below it. */
    function petalLength(petal, t, now, out, calm) {
        const level = levelOf(petal.shown);
        if (level <= 0) return 0;
        const breath = still() ? 1 : 1 - 0.08 * (1 - calm) * (1 - Math.sin(t * 1.4 + petal.phase));
        const wobble = out ? 0.09 * Math.sin(t * 9) * (0.6 + 0.4 * Math.sin(t * 2.7)) * (0.4 + 0.6 * streaming(petal, now)) : 0;
        return Math.min(1.25, level * breath + wobble);
    }
    function glowDot(ctx, x, y, r, color, alpha) {
        if (r <= 0 || alpha <= 0) return;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(color, alpha)); g.addColorStop(0.4, rgba(color, alpha * 0.35)); g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    function petalPath(ctx, angle, length, width) {
        const ux = Math.cos(angle), uy = Math.sin(angle), nx = -uy, ny = ux, tipX = CX + ux * length, tipY = CY + uy * length;
        const mx = CX + ux * length * 0.42, my = CY + uy * length * 0.42;
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.bezierCurveTo(mx + nx * width, my + ny * width, tipX + nx * width * 0.35 - ux * 6, tipY + ny * width * 0.35 - uy * 6, tipX, tipY);
        ctx.bezierCurveTo(tipX - nx * width * 0.35 - ux * 6, tipY - ny * width * 0.35 - uy * 6, mx - nx * width, my - ny * width, CX, CY);
        ctx.closePath();
        return [tipX, tipY];
    }
    function drawMembrane(ctx, petals, lengths) {
        const membrane = (a) => { let r = R0 + 4; petals.forEach((petal, i) => { if (lengths[i] > 0) r += RSPAN * 0.55 * lengths[i] * Math.exp(5 * (Math.cos(a - petal.angle) - 1)); }); return r; };
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) { const a = (i / 120) * TAU, r = membrane(a); if (i) ctx.lineTo(CX + Math.cos(a) * r, CY + Math.sin(a) * r); else ctx.moveTo(CX + Math.cos(a) * r, CY + Math.sin(a) * r); }
        ctx.closePath();
        const veil = ctx.createRadialGradient(CX, CY, 0, CX, CY, R0 + RSPAN * 0.7);
        veil.addColorStop(0, rgba("--h-veil", 0.16)); veil.addColorStop(1, rgba("--h-veil", 0.03));
        ctx.save(); ctx.filter = "blur(10px)"; ctx.fillStyle = veil; ctx.fill(); ctx.restore();
    }
    function drawIdleThread(ctx, petal) {
        ctx.strokeStyle = rgba("--h-veil", 0.16); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(CX + Math.cos(petal.angle) * 12, CY + Math.sin(petal.angle) * 12); ctx.lineTo(CX + Math.cos(petal.angle) * (R0 + 10), CY + Math.sin(petal.angle) * (R0 + 10)); ctx.stroke();
    }
    const widthOf = (petal, L) => (petal.aux ? 9 : 16) + 22 * Math.min(1, L);
    function drawPetal(ctx, petal, L, t, f, calm) {
        const color = petal.color ?? "--h-light", len = R0 + RSPAN * L, width = widthOf(petal, L);
        ctx.save(); ctx.filter = "blur(16px)"; petalPath(ctx, petal.angle, len * 1.06, width * 1.6); ctx.fillStyle = rgba(color, 0.42 + 0.3 * f); ctx.fill(); ctx.restore();
        const grad = ctx.createRadialGradient(CX, CY, 4, CX, CY, len);
        grad.addColorStop(0, rgba(color, 0)); grad.addColorStop(0.6, rgba(color, 0.1 + 0.1 * f)); grad.addColorStop(1, rgba(color, 0.3));
        const [tx, ty] = petalPath(ctx, petal.angle, len, width);
        ctx.fillStyle = grad; ctx.fill();
        const ux = Math.cos(petal.angle), uy = Math.sin(petal.angle), nx = -uy, ny = ux, threads = petal.aux ? 5 : 9;
        for (let i = 0; i < threads; i++) { // fine threads of light from the core to the tip, fanned across the petal, slowly swaying
            const s = (i / (threads - 1)) * 2 - 1, sway = Math.sin(t * 1.1 + i * 0.9 + petal.phase) * 0.12 * (1 - calm), w = width * 1.05 * (s + sway);
            ctx.strokeStyle = rgba(color, (0.22 + 0.35 * f) * (1 - Math.abs(s) * 0.5)); ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(CX + ux * 6, CY + uy * 6); ctx.quadraticCurveTo(CX + ux * len * 0.45 + nx * w, CY + uy * len * 0.45 + ny * w, tx, ty); ctx.stroke();
        }
        ctx.strokeStyle = rgba("--h-white", 0.35 + 0.45 * f); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(CX + ux * 10, CY + uy * 10); ctx.lineTo(tx, ty); ctx.stroke();
        glowDot(ctx, tx, ty, 10 + 10 * f, color, 0.9);
        glowDot(ctx, tx, ty, 3, "--h-white", 0.9);
    }
    /** One crest of light across the petal at `rr` from the core. */
    function crest(ctx, petal, rr, hw, amp, bend, lineWidth, glow) {
        const color = petal.color ?? "--h-light", ux = Math.cos(petal.angle), uy = Math.sin(petal.angle), nx = -uy, ny = ux, wx = CX + ux * rr, wy = CY + uy * rr;
        ctx.strokeStyle = rgba(color, amp * 0.75); ctx.lineWidth = lineWidth;
        ctx.beginPath(); ctx.moveTo(wx - nx * hw, wy - ny * hw); ctx.quadraticCurveTo(wx + ux * bend, wy + uy * bend, wx + nx * hw, wy + ny * hw); ctx.stroke();
        glowDot(ctx, wx, wy, glow, color, amp);
    }
    /** OUT: waves running from the core along the petal while the reply streams, their strength the stream's. */
    function drawWaves(ctx, petal, L, t, call, now) {
        const strength = 0.45 + 0.55 * streaming(petal, now), width = widthOf(petal, L);
        for (let i = 0; i < 6; i++) {
            const ph = (((now - call.firstOutputAt) / 1000) * 0.9 + i / 6) % 1, rr = 12 + ph * (R0 + RSPAN * L + 34);
            const amp = (1 - ph) * (0.55 + 0.25 * Math.sin(t * 2.7 + i)) * strength;
            crest(ctx, petal, rr, width * 0.9 * Math.sin(Math.PI * Math.min(1, ph * 1.4)) + 4, amp, 7, 2, 6);
        }
    }
    /** A reply that did not stream: one release along the petal at its end. */
    function drawRelease(ctx, petal, L, call, now) {
        const s = clamp((now - call.endAt) / 900);
        if (s >= 1) return;
        const ph = ease(s);
        crest(ctx, petal, 12 + ph * (R0 + RSPAN * L + 40), widthOf(petal, L) * 1.1, 1 - ph, 9, 2.5, 12);
    }
    /** The Character Card: a ring round the core that lights and melts in while the prompt is drawn in. */
    function drawCardRing(ctx, call, now) {
        if (!grainsOfCall(call).card) return;
        const k = clamp((now - call.t0 - 200) / 600), m = ringShare(call, now);
        if (k <= 0 || m >= 1) return;
        const rr = (NEAR.CharaCard + 18 * (1 - k)) * (1 - 0.55 * ease(m));
        ctx.save(); ctx.filter = "blur(1.5px)"; ctx.strokeStyle = rgba(DIR.CharaCard.tint, 0.55 * k * (1 - m)); ctx.lineWidth = 1.5 + 3 * (1 - m);
        ctx.beginPath(); ctx.arc(CX, CY, rr, 0, TAU); ctx.stroke(); ctx.restore();
        ctx.strokeStyle = rgba("--h-white", 0.4 * k * (1 - m)); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(CX, CY, rr, 0, TAU); ctx.stroke();
    }
    /** A grain on its way in: at `r` from the core, a faint trail behind it from `r2`. */
    function grainAt(ctx, a, r, r2, tint, size, alpha) {
        const x = CX + Math.cos(a) * r, y = CY + Math.sin(a) * r;
        if (r2 !== null) { ctx.strokeStyle = rgba(tint, alpha * 0.4); ctx.lineWidth = size; ctx.beginPath(); ctx.moveTo(CX + Math.cos(a) * r2, CY + Math.sin(a) * r2); ctx.lineTo(x, y); ctx.stroke(); }
        glowDot(ctx, x, y, 3 + size * 2, tint, alpha * 0.8); glowDot(ctx, x, y, 1.2, "--h-white", alpha);
    }
    /** IN: each grain from its place towards the core. */
    function drawGrains(ctx, call, now) {
        const sinceStart = now - call.t0;
        for (const grain of grainsOfCall(call).grains) {
            if (sinceStart < grain.appear) continue;
            const q = progressOf(grain, call, now);
            if (q >= 1) continue;
            const e = q * q * (1.6 - 0.6 * q), alpha = grain.alpha * clamp((sinceStart - grain.appear) / 400) * (q > 0.85 ? (1 - q) / 0.15 : 1);
            grainAt(ctx, grain.a, grain.r + (6 - grain.r) * e, q > 0 ? grain.r + (6 - grain.r) * Math.max(0, e - 0.08) : null, grain.tint, grain.size, alpha);
        }
    }
    /** A Web search's results, flying in from outside at the second they came; returns the core's swell from them. */
    function drawSearches(ctx, call, now) {
        let swell = 0;
        for (const search of grainsOfCall(call).searches) {
            for (const grain of search.grains) {
                const q = clamp((now - search.at - grain.off) / 1400);
                if (q <= 0 || q >= 1) continue;
                const e = q * q;
                grainAt(ctx, grain.a, grain.r + (6 - grain.r) * e, grain.r + (6 - grain.r) * Math.max(0, e - 0.12), DIR.WebSearch.tint, grain.size, 0.85 * (q > 0.85 ? (1 - q) / 0.15 : 1));
            }
            const since = now - search.at;
            if (since > 900 && since < 1600) swell += 0.08 * Math.sin(((since - 900) / 700) * Math.PI);
        }
        return swell;
    }
    /** Around the chosen Character: faint rings of time, an arc over each group, and the 14 directions' marks (lit while their parts come in). */
    function drawHorizon(ctx, calls, now) {
        for (const minutes of [60, 1440, 43200, 525600]) {
            ctx.strokeStyle = rgba("--h-veil", 0.05); ctx.lineWidth = 1; ctx.setLineDash([2, 5]);
            ctx.beginPath(); ctx.arc(CX, CY, timeR(minutes), 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        }
        for (const group of GROUPS) {
            const a0 = ((group.kinds[0][1] - 98) * Math.PI) / 180, a1 = ((group.kinds[group.kinds.length - 1][1] - 82) * Math.PI) / 180;
            ctx.strokeStyle = rgba(group.tint, 0.13); ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(CX, CY, HORIZON + 2, a0, a1); ctx.stroke();
        }
        const lit = new Set(calls.filter((call) => phaseOf(call, now) === "in").flatMap((call) => call.breath?.sources.map((source) => source.kind) ?? []));
        for (const call of calls) for (const search of call.breath?.searches ?? []) if (now - search.at < 1600) lit.add("WebSearch");
        for (const kind of Object.keys(DIR)) glowDot(ctx, CX + Math.cos(DIR[kind].a) * HORIZON, CY + Math.sin(DIR[kind].a) * HORIZON, lit.has(kind) ? 6 : 3.5, DIR[kind].tint, lit.has(kind) ? 0.7 : 0.28);
    }
    /** The Tell Tale's key of a Character (its button), or of one of its petals (the axis `k`, Main or the Aux half): "light" first. */
    function telltaleKey(characterId, petal = null) { return ["light", characterId, ...(petal ? [petal.k, petal.aux ? "aux" : ""] : [])].join("\u0000"); }
    /**
     * Most recent only: a faint arc at the furthest reach of each petal since it was put back (the Tell Tale: app.js pushTelltale,
     * the petal's length its value; telltaleNow, the value a click puts it back to).
     */
    function drawTelltale(ctx, item, petal, L) {
        const key = telltaleKey(item.character.id, petal), reach = pushTelltale(key, L, petal.modelId).level;
        item.telltaleNow.parts.set(key, { level: L, modelId: petal.modelId });
        if (reach <= 0) return;
        const r = R0 + RSPAN * reach + 14, half = petal.aux ? 0.1 : 0.16;
        ctx.strokeStyle = rgba(petal.color ?? "--h-light", 0.55); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(CX, CY, r, petal.angle - half, petal.angle + half); ctx.stroke();
    }
    /** The calls of a petal in a phase (the first found; null: none). */
    const callIn = (calls, petal, phase, now) => calls.find((call) => sameAt(call, petal) && phaseOf(call, now) === phase) ?? null;
    /** The petals' lengths and their drawing; returns the core's color mix and energy. */
    function drawPetals(ctx, item, t, now, dt) {
        const { petals, calls } = item, mix = { r: 0, g: 0, b: 0, w: 0, energy: 0 };
        petals.forEach((petal) => followTarget(petal, targetOf(petal, calls, now), dt, dueOf(petal, calls, now)));
        const outs = petals.map((petal) => callIn(calls, petal, "out", now)), calm = calmOf(calls, now);
        const lengths = petals.map((petal, i) => petalLength(petal, t, now, Boolean(outs[i]), calm));
        if (ERA.today()) item.telltaleNow.parts.clear(); // Tokens today: no Tell Tale, so a click puts none back (Most recent shows the kept ones again)
        drawMembrane(ctx, petals, lengths);
        petals.forEach((petal, i) => {
            const L = lengths[i];
            if (!ERA.today()) drawTelltale(ctx, item, petal, L);
            if (L <= 0) { drawIdleThread(ctx, petal); return; }
            mix.energy += L;
            if (petal.color) { const [r, g, b] = rgbOf(petal.color); mix.r += r * L; mix.g += g * L; mix.b += b * L; mix.w += L; }
            const settling = callIn(calls, petal, "settle", now);
            drawPetal(ctx, petal, L, t, outs[i] || settling ? 0.6 : 0, calm);
            if (outs[i]) drawWaves(ctx, petal, L, t, outs[i], now);
            if (settling && settling.firstOutputAt === null) drawRelease(ctx, petal, L, settling, now);
        });
        return mix;
    }
    /** How much the core swells for the calls (their input drawn in), and whether one waits for its output. */
    function swellOf(calls, now) {
        let swell = 0, waiting = false;
        for (const call of calls) {
            const phase = phaseOf(call, now), share = absorbed(call, now);
            if (phase === "in" || phase === "wait") swell += share;
            else if (phase === "out") swell += share * 0.4;
            else if (phase === "settle") swell += share * 0.4 * (1 - ease(clamp((now - call.endAt) / 900)));
            waiting ||= phase === "wait";
        }
        return { swell, waiting };
    }
    /** The core: it swells and brightens as the prompt is drawn in, only pulses while the call waits, and falls back as the reply goes out. */
    function drawCore(ctx, mix, calls, swellFrom, t, now) {
        const { swell: drawn, waiting } = swellOf(calls, now), swell = Math.min(1.4, drawn + swellFrom), lit = Math.min(1, swell);
        const core = mix.w ? [mix.r, mix.g, mix.b].map((value) => Math.round(value / mix.w)) : "--h-light";
        const pulse = waiting ? 0.9 + 0.12 * Math.sin((now / 1000) * (TAU / 1.6)) : 0.88 + 0.12 * Math.sin(t * 1.4), sw = 1 + 0.75 * swell;
        glowDot(ctx, CX, CY, (30 + 14 * Math.min(2.5, mix.energy)) * pulse * sw, core, 0.55 + 0.25 * lit);
        glowDot(ctx, CX, CY, (12 + 10 * lit) * pulse, "--h-white", 0.75 + 0.2 * lit);
    }
    function drawBeing(item, t, now, dt) {
        const { ctx, calls } = item, n = latest.monitor.axes.length;
        item.box.classList.toggle("inhaling", calls.some((call) => phaseOf(call, now) === "in")); // the direction names come forward, the numbers step back (until IN ends)
        ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = "lighter";
        if (item.character.id === chosen) drawHorizon(ctx, calls, now);
        else for (let k = 0; k < n; k++) glowDot(ctx, CX + Math.cos(angleOf(k, n)) * (R0 + RSPAN + 30), CY + Math.sin(angleOf(k, n)) * (R0 + RSPAN + 30), 4, "--h-dot", 0.3);
        const mix = drawPetals(ctx, item, t, now, dt);
        let swell = 0;
        if (!still()) for (const call of calls) { drawCardRing(ctx, call, now); drawGrains(ctx, call, now); swell += drawSearches(ctx, call, now); }
        drawCore(ctx, mix, calls, swell, t, now);
        ctx.globalCompositeOperation = "source-over";
    }
    function drawAll() {
        const t = still() ? 0 : performance.now() / 1000, now = clockTime().getTime(), dt = lastFrame ? Math.max(0, performance.now() - lastFrame) : 0;
        lastFrame = performance.now();
        for (const item of scene.items.values()) drawBeing(item, t, now, dt);
    }
    function frame() {
        scene.raf = 0;
        if (!grid.contains(scene.wrap) || still()) return;
        drawAll();
        scene.raf = requestAnimationFrame(frame);
    }
    /** A Character's being with this answer's petals (each keeping the tokens it was drawn with) and calls. */
    function refreshBeing(state, character, now) {
        const item = beingOf(character), shown = new Map(item.petals.map((petal) => [`${petal.k}|${petal.aux}`, petal.shown]));
        item.character = character;
        item.petals = petalsOf(state, character).map((petal) => ({ ...petal, shown: shown.get(`${petal.k}|${petal.aux}`) }));
        item.calls = callsOf(state, character, now);
        item.name.textContent = character.name;
        item.line.replaceChildren(stateLine(state, character));
        return item;
    }

    /** The Characters no longer shown and the breaths no longer told are forgotten. */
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
        if (!grid.contains(scene.wrap)) { grid.replaceChildren(scene.wrap); shownKey = ""; scene.key.replaceChildren(); }
        scene.maxPart = maxPartOf(state);
        const order = sortedCharacters(state.characters, state), now = clockTime().getTime();
        placeBeings(order.map((character) => refreshBeing(state, character, now).box));
        forgetGone(state, order);
        if (!scene.key.firstChild) drawKey(state);
        drawModels(state);
        chosen = chosenOf(state, order);
        showNumbers();
        if (still()) drawAll();
        else if (!scene.raf) scene.raf = requestAnimationFrame(frame);
    });
})();
