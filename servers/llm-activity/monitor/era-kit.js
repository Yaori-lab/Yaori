// T288: what the tastes since the 2010s share (taste-2010s.js, taste-2020s.js, T290: taste-2030s.js, loaded after app.js and this file).
// They draw the meters as amounts over time: the server's history (/api/state history, src/call-history.ts) of the real calls, by
// Character, axis (Main or Aux) and model, its input and output apart. The row order switch chooses the span as it chooses the
// meters' content in the other tastes: Tokens today, the last 60 minutes by the minute (and today's totals in the numbers);
// Most recent, the last 60 seconds by the second (and the numbers of those 60 seconds).
// Most recent's graph draws a call as it runs (src/call-history.ts): the input rising at the second the call started and the output
// streaming second by second, each on a scale of its own (the output's few tokens a second are not flattened by the input's
// thousands), both up from the line at the bottom (2010s) or the input above the line and the output below it (2020s): the
// taste's shape (streamSvg); the seconds a call waited for its first output (a model thinking, a call that does not
// stream) a dotted line, nothing made up. The words are English (the page is in English only).

const ERA = {
    el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    },
    /**
     * A model's colour as these tastes draw it on their ground (its lines, marks and name; the legend and the color picker keep the
     * colour itself): the same hue and chroma, its lightness held between the taste's --era-ink-darkest and --era-ink-lightest (the
     * OKLCH lightness that keeps 3:1 with its ground, WCAG 2 for graphics and large text), so that a dark model colour is seen on the
     * 2020s' dark ground and a pale one on the 2010s' white. The one place that says it. A small word in the ink is held lighter
     * no more than `lightest` (T303: the 2010s' peak label, var(--era-word-lightest): 4.5:1 with the white ground).
     */
    ink(modelId, lightest = "var(--era-ink-lightest, 1)") { return `oklch(from ${modelColor(modelId)} clamp(var(--era-ink-darkest, 0), l, ${lightest}) c h)`; },
    /** The first `count` of a list, and how many more there are: a tile lists its largest few and keeps its height. */
    firstOf(list, count) { return { shown: list.slice(0, count), more: Math.max(0, list.length - count) }; },
    /** A number of tokens as the tastes write it: compact, "0" for none. */
    fmt(value) { return value > 0 ? formatCompactTokens(value) : "0"; },
    /** True in Tokens today (the minutes and today's totals), false in Most recent (the seconds). */
    today() { return sortOrder === "tokens"; },
    /** The span the graphs draw (null before the server sent one). */
    span(state) { return (ERA.today() ? state.history?.minutes : state.history?.recent) ?? null; },
    /** An axis's parts: one, or two (Main, Aux) for an axis whose calls use the main model and the auxModel; each with today's day and models. */
    partsOf(character, axis) {
        const day = character.axesDay?.[axis.id];
        const models = (part) => (part?.models ?? []).filter((item) => item.tokens > 0 || item.calls > 0);
        if (axis.auxPurposes?.length) return [{ role: "main", label: "Main", day: day?.main, models: models(day?.main) }, { role: "aux", label: "Aux", day: day?.aux, models: models(day?.aux) }];
        return [{ role: null, label: null, day, models: models(day) }];
    },
    /** A part's series of the span shown, one a model. */
    seriesOf(state, character, axis, part) {
        return (ERA.span(state)?.series ?? []).filter((series) => series.characterId === character.id && series.axisId === axis.id && series.role === part.role);
    },
    /** What a part amounts to in the mode shown: today's tokens, or the tokens of the last 60 seconds. */
    amountOf(state, character, axis, part) {
        if (ERA.today()) return part.day?.total ?? 0;
        return ERA.sum(ERA.seriesOf(state, character, axis, part).map((series) => ERA.sum(series.input) + ERA.sum(series.output)));
    },
    sum(values) { return values.reduce((total, value) => total + value, 0); },
    /** The model a part is drawn in: its first series', else its first of today. */
    modelOf(state, character, axis, part) { return ERA.seriesOf(state, character, axis, part)[0]?.modelId ?? part.models[0]?.modelId ?? null; },
    /** A round top for a scale: 1, 2, 2.5, 3, 4, 5, 6, 8 or 10 times a power of ten. */
    niceMax(value) {
        if (!(value > 0)) return 1;
        const power = 10 ** Math.floor(Math.log10(value)), n = value / power;
        return [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((step) => n <= step) * power;
    },
    /** The x of step `index` of `count` across 0 to 100. */
    x(index, count) { return (index / (count - 1)) * 100; },
    svg(className) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        node.setAttribute("viewBox", "0 0 100 100");
        node.setAttribute("preserveAspectRatio", "none");
        node.setAttribute("class", className);
        return node;
    },
    path(d, className, color) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
        node.setAttribute("d", d);
        node.setAttribute("class", className);
        node.setAttribute("vector-effect", "non-scaling-stroke");
        if (color) node.style.setProperty("--c", color);
        return node;
    },
    /** A line through the points (straight, or smooth as a curve), from the left to the right. */
    line(points, smooth) {
        let d = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1], [x1, y1] = points[i], cx = ((x0 + x1) / 2).toFixed(2);
            d += smooth ? ` C${cx} ${y0.toFixed(2)} ${cx} ${y1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}` : ` L${x1.toFixed(2)} ${y1.toFixed(2)}`;
        }
        return d;
    },
    /**
     * Tokens today's lines of some series: each model's input and output together per step, in its colour (`colorOf`); an Aux half's
     * series (`aux`) dashed. Their largest step is `top`.
     */
    totalLines(seriesList, colorOf) {
        const lines = seriesList.map((item) => ({ values: item.input.map((value, i) => value + item.output[i]), color: colorOf(item.modelId), dashed: Boolean(item.aux) }));
        return { lines, top: Math.max(...lines.flatMap((line) => line.values)) };
    },
    /**
     * Tokens today's graph: each model's input and output together per minute, filled below its line, on one scale (max). `dashed`
     * lines are the Aux half's.
     */
    totalSvg(lines, max, className, smooth) {
        const svg = ERA.svg(className);
        for (const { values, color, dashed } of lines) {
            const points = values.map((value, i) => [ERA.x(i, values.length), 100 - Math.min(1, value / max) * (smooth ? 92 : 100)]);
            const d = ERA.line(points, smooth);
            svg.append(ERA.path(`${d} L100 100 L0 100 Z`, "plot-fill", color), ERA.path(d, dashed ? "plot-line dashed" : "plot-line", color));
        }
        return svg;
    },
    /** The scales of Most recent's graph: the largest input and the largest output of a step among `seriesList` (0: none). */
    streamScales(seriesList) {
        const most = (part) => Math.max(0, ...seriesList.flatMap((series) => series[part]));
        const input = most("input"), output = most("output");
        return { input: input > 0 ? ERA.niceMax(input) : 0, output: output > 0 ? ERA.niceMax(output) : 0 };
    },
    /**
     * Most recent's graph of some series, in the taste's `shape`: the line at `base` (0 to 100 from the top); each call's input a
     * sharp rise at its second, `input` high at the top of its scale (minus: up); its output second by second, `output` high at the
     * top of its own scale (minus: up, plus: down from the line); its waiting seconds a dotted line on the line. The input and the
     * output each on its own scale (`scales`). The output is drawn first, so a rise stands in front of it.
     */
    streamSvg(seriesList, scales, className, colorOf, shape) {
        const svg = ERA.svg(className), { base } = shape, y = (value) => value.toFixed(2);
        svg.append(ERA.path(`M0 ${base} L100 ${base}`, "stream-base"));
        for (const series of seriesList) {
            const color = colorOf(series.modelId), count = series.input.length;
            if (series.output.some((value) => value > 0)) {
                const points = series.output.map((value, i) => [ERA.x(i, count), base + (value / scales.output) * shape.output]);
                const d = ERA.line(points, true);
                svg.append(ERA.path(`${d} L100 ${base} L0 ${base} Z`, "stream-out-fill", color), ERA.path(d, "stream-out", color));
            }
            series.input.forEach((value, i) => {
                if (!(value > 0)) return;
                const x0 = ERA.x(i, count), x1 = ERA.x(Math.min(count - 1, i + 1), count), top = base + (value / scales.input) * shape.input;
                svg.append(ERA.path(`M${y(x0)} ${base} L${y(x0)} ${y(top)} L${y(x1)} ${base} Z`, "stream-in", color));
            });
            for (const [from, to] of ERA.waitRuns(series.wait ?? [])) svg.append(ERA.path(`M${y(ERA.x(from, count))} ${base} L${y(ERA.x(to, count))} ${base}`, "stream-wait", color));
        }
        return svg;
    },
    /** The runs of waiting steps, [first, last] (a run of one step is drawn to the next). */
    waitRuns(wait) {
        const runs = [];
        wait.forEach((value, i) => {
            if (!value) return;
            const last = runs[runs.length - 1];
            if (last && last[1] === i) last[1] = i + 1; else runs.push([i, i + 1]);
        });
        return runs.map(([from, to]) => [from, Math.min(wait.length - 1, to)]);
    },
    /** What a running call does, in words (the 2020s sentence). */
    verbOf(purpose) {
        const verbs = { speech: "speaking", speech_intent: "choosing what to say", image_generation: "drawing", autonomous_research: "researching", deliberate_recall: "recalling", recall_firing: "recalling", active_context: "noticing", recent_episodic: "remembering the last hours", long_memory_extract: "keeping a memory" };
        if (verbs[purpose]) return verbs[purpose];
        if (purpose.includes("embedding")) return "embedding memories";
        return purpose.startsWith("semantic") || purpose.startsWith("research") ? "researching" : "thinking";
    },
    /** The calls of the last minute: those running and those that ended in it. */
    callsOfLastMinute(state) {
        const now = state.telemetry.generatedAt || Date.now();
        return state.telemetry.active.length + state.telemetry.recent.filter((record) => record.completedAt !== null && now - record.completedAt <= 60_000).length;
    },
    /** A Character's name by its ID (the ID before its name is known). */
    nameOf(state, characterId) { return state.characters.find((character) => character.id === characterId)?.name ?? characterId; },
    /**
     * T289: the tell-tale of a Most recent graph of the parts `parts` and their series `series` in the answer `state` (null in
     * Tokens today, or before any input): the highest input of a second since it was put back (app.js pushTelltale; a click on the
     * graph puts it back to the value now, a new operational date to 0), its key, the model that reached it, and the value now `now`
     * ({ level, modelId }: the highest input the graph draws, of its seconds of the operational day, app.js telltaleSeconds). Its own
     * keys ("graph" first): its value is tokens a second, not a meter's level.
     */
    peakOf(state, character, axis, parts, series) {
        if (ERA.today()) return null;
        const key = ["graph", character.id, axis.id, ...parts.map((part) => part.role ?? "")].join("\u0000");
        const now = series.reduce((most, item) => {
            const level = Math.max(0, ...telltaleSeconds(ERA.span(state), item.input));
            return level > most.level ? { level, modelId: item.modelId } : most;
        }, { level: 0, modelId: null });
        const peak = pushTelltale(key, now.level, now.modelId);
        return peak.level > 0 ? { key, level: peak.level, modelId: peak.modelId, now } : null;
    },
    /**
     * The height of a tell-tale on a graph of the input scale `scale` in the taste's `shape` (era-kit streamSvg): its y, 0 to 100 from
     * the top. Without an input in the graph's last 60 seconds (no scale: no series, or only a long call's output), on the scale the peak
     * alone would give (streamScales of it), not at the top; above the scale (a peak older than the 60 seconds), at the top of the input.
     */
    peakY(peak, scale, shape) { return shape.base + Math.min(1, peak.level / (scale > 0 ? scale : ERA.niceMax(peak.level))) * shape.input; },
    /** A graph that shows a tell-tale made a button that puts it back to the value now: a click, Enter or Space (app.js telltaleButton). */
    resettable(node, peak) { if (peak) telltaleButton(node, peak.key, peak.now); },
    /** A taste's drawing put in app.js's table of `kind` ("grid" or "cell"); an answer already drawn is drawn again with it. */
    register(kind, name, draw) {
        (kind === "grid" ? GRID_DRAWINGS : CELL_DRAWINGS)[name] = draw;
        if (look().grid === name || look().cell === name) redrawTaste();
    },
};
