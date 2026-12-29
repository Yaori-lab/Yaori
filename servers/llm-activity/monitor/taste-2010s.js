// T288: the 2010s taste, flat and light (taste-2010s.css): the table of the other tastes, each cell a performance graph instead of a
// meter, one graph for an axis or two (Main, Aux) for an axis in two. Tokens today: the tokens per minute of the last 60 minutes, each
// model a line on the cell's scale (its top written at the right). Most recent: the last 60 seconds, the input and the output both
// up from the line at the bottom, each on its scale (era-kit.js streamSvg; the input a thin dark spike, the output a light area under
// its line), the input's scale written at the top right and the output's at the bottom right. The cell's state (a call running, one failed),
// tooltip and latest route are the table's (app.js).
(() => {
    const { el } = ERA;
    /** Most recent's shape: the line a little above the frame's bottom edge (a dotted wait on it stands clear of the edge), the input up to the top, the output up a little less. */
    const STREAM_UP = { base: 88, input: -84, output: -70 };

    function idleSvg() { return ERA.totalSvg([{ values: [0, 0], color: "var(--s-idle-line)" }], 1, "pf-svg", false); }

    /** T289: the tell-tale, a thin dashed line across the graph at the highest input of a second since it was put back, its value at the right. */
    function peakLine(frame, peak, scale, modelId) {
        if (!peak) return;
        const y = ERA.peakY(peak, scale, STREAM_UP), line = el("div", "pf-peak"), label = el("span", "pf-peak-label", `peak ${formatCompactTokens(peak.level)}`);
        for (const node of [line, label]) node.style.setProperty("--y", `${y}%`);
        if (modelId) label.style.setProperty("--w", ERA.ink(modelId, "var(--era-word-lightest)")); // the word in the model's ink, held darker
        label.classList.toggle("under", y < 30); // under the line near the top, else above it
        frame.append(line, label);
        ERA.resettable(frame, peak);
    }
    /** One graph of a part, its title and scale above, its span and the other scale below. */
    function partGraph(state, character, axis, part) {
        const series = ERA.seriesOf(state, character, axis, part), modelId = ERA.modelOf(state, character, axis, part), today = ERA.today();
        const top = el("div", "pf-top"), maxLabel = el("span", "pf-max"), bottom = el("div", "pf-bottom"), endLabel = el("span", "", "0");
        top.append(el("span", "pf-title", `${part.label ? `${part.label} · ` : ""}${today ? "tokens/min" : "tokens/s"}`), maxLabel);
        bottom.append(el("span", "", today ? "60 min" : "60 s"), endLabel);
        const frame = el("div", `pf-frame${modelId ? "" : " idle"}`);
        if (modelId) frame.style.setProperty("--c", ERA.ink(modelId));
        if (!series.length) {
            frame.append(idleSvg());
            if (!today) peakLine(frame, ERA.peakOf(state, character, axis, [part], series), 0, modelId); // held after the calls left the 60 seconds
        } else if (today) {
            const { lines, top: most } = ERA.totalLines(series, ERA.ink);
            const scale = ERA.niceMax(most * 1.08);
            maxLabel.textContent = formatCompactTokens(scale);
            frame.append(ERA.totalSvg(lines, scale, "pf-svg", false));
        } else {
            const scales = ERA.streamScales(series);
            if (scales.input) maxLabel.textContent = `in ${formatCompactTokens(scales.input)}`;
            if (scales.output) endLabel.textContent = `out ${formatCompactTokens(scales.output)}`;
            frame.append(ERA.streamSvg(series, scales, "pf-svg", ERA.ink, STREAM_UP));
            peakLine(frame, ERA.peakOf(state, character, axis, [part], series), scales.input, modelId);
        }
        return [top, frame, bottom];
    }

    ERA.register("cell", "graph", (character, axis, state) => {
        const records = relevantRecords(state, character.id, axis.purposes), parts = ERA.partsOf(character, axis);
        const cell = el("div", `grid-cell meter-cell chart-cell${parts.length > 1 ? " split-meter-cell" : ""}`);
        if (records.active.length > 0) cell.classList.add("active");
        if (records.recent.some((record) => record.status !== "completed")) cell.classList.add("error");
        cell.title = ERA.today() ? todayTooltip(character, axis, character.axesDay?.[axis.id]) : tooltip(character, axis, records, state);
        const wrap = el("div", `pf-wrap${parts.length > 1 ? " pf-split" : ""}`);
        for (const part of parts) wrap.append(...partGraph(state, character, axis, part));
        cell.appendChild(wrap);
        const route = routeStrip(character, axis, records, state);
        if (route) cell.appendChild(route);
        return cell;
    });
})();
