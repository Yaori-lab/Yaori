// T288: the 2020s taste, a dark page of rounded glass tiles of different sizes (taste-2020s.css). At the top: Now (what runs now, in
// one sentence; the calls of the last minute and the last reply), Today (today's tokens and calls, a bar for each Character) and Models
// today (each model's share of today's tokens; T298: [Model colors] beside its heading, as a small glass button, and each model's row
// a button that opens the list at its picker: this taste does not show the legend panel). Then a row
// for each Character: its tile (today's tokens by function, its total, In and Out), a big Conversation tile and a small tile for each
// other function. A function's tile says the tokens of the mode shown (today's, or the last 60 seconds') and draws its graph
// (era-kit.js: Tokens today the minutes of the last hour, smooth and filled; Most recent the seconds, input above and output below).
(() => {
    const { el, fmt } = ERA;
    /** Most recent's shape: the line in the middle, the input up from it, the output down from it. */
    const STREAM_SPLIT = { base: 50, input: -46, output: 46 };
    /** The rows of Today and of Models today: as many as the sample's (three Characters, five models), so that the top row of tiles, Now with them, keeps its height. */
    const TODAY_ROWS = 3, MODEL_ROWS = 5;
    /** The row under a tile's list that says how many it does not show. */
    const moreRow = (more) => el("div", "bt-more", `+${more} more`);

    function graphOf(state, character, axis, parts) {
        const series = parts.flatMap((part, index) => ERA.seriesOf(state, character, axis, part).map((item) => ({ ...item, aux: index === 1 })));
        if (!series.length) return null;
        if (!ERA.today()) return ERA.streamSvg(series, ERA.streamScales(series), "bt-svg", ERA.ink, STREAM_SPLIT);
        const { lines, top } = ERA.totalLines(series, ERA.ink);
        return ERA.totalSvg(lines, top * 1.05, "bt-svg", true);
    }
    /** T289: the tell-tale, a small glowing cap at the right end of the graph (where now is), at the highest input of a second since it was put back. */
    function peakCap(plot, character, axis, parts, state) {
        const series = parts.flatMap((part) => ERA.seriesOf(state, character, axis, part)), peak = ERA.peakOf(state, character, axis, parts, series);
        if (!peak) return;
        const cap = el("div", "bt-peak");
        cap.style.setProperty("--y", `${ERA.peakY(peak, ERA.streamScales(series).input, STREAM_SPLIT)}%`);
        if (peak.modelId) cap.style.setProperty("--c", ERA.ink(peak.modelId));
        plot.append(cap);
        ERA.resettable(plot, peak);
    }
    function rolesRow(state, character, axis, parts) {
        const roles = el("div", "bt-roles");
        for (const part of parts) {
            const amount = ERA.amountOf(state, character, axis, part), modelId = ERA.modelOf(state, character, axis, part);
            const role = el("span", `bt-role${part.role === "aux" ? " aux" : ""}${amount > 0 ? "" : " zero"}`);
            role.style.setProperty("--rc", modelId ? ERA.ink(modelId) : "var(--g-mute)");
            role.append(el("i"), document.createTextNode(`${part.label} ${fmt(amount)}`));
            roles.append(role);
        }
        return roles;
    }
    function modelChips(state, character, axis, parts) {
        const foot = el("div", "bt-foot");
        const ids = [...new Set(parts.flatMap((part) => [...part.models.map((item) => item.modelId), ...ERA.seriesOf(state, character, axis, part).map((item) => item.modelId)]))];
        for (const id of ids) { const chip = el("span", "bt-chip"); chip.style.setProperty("--c", ERA.ink(id)); chip.append(el("i"), document.createTextNode(id)); foot.append(chip); }
        if (!ids.length) foot.append(el("span", "bt-quiet", "No calls today"));
        return foot;
    }
    function axisTile(state, character, axis, big) {
        const parts = ERA.partsOf(character, axis), records = relevantRecords(state, character.id, axis.purposes);
        const sum = ERA.sum(parts.map((part) => ERA.amountOf(state, character, axis, part)));
        const tile = el("div", `bt-tile bt-axis${big ? " bt-big" : ""}${sum > 0 ? "" : " idle"}${records.active.length ? " live" : ""}`);
        const modelId = parts.map((part) => ERA.modelOf(state, character, axis, part)).find(Boolean);
        if (modelId) tile.style.setProperty("--c", ERA.ink(modelId));
        tile.title = ERA.today() ? todayTooltip(character, axis, character.axesDay?.[axis.id]) : tooltip(character, axis, records, state);
        const head = el("div", "bt-axis-head");
        head.append(el("span", "bt-axis-label", axisLabel(axis)));
        if (records.active.length) head.append(el("span", "bt-live", "Live"));
        const value = el("div", "bt-value");
        value.append(el("span", "bt-num", fmt(sum)), el("span", "bt-unit", sum > 0 ? (ERA.today() ? "tokens" : "tokens · 60 s") : "idle"));
        tile.append(head, value);
        if (parts.length > 1) tile.append(rolesRow(state, character, axis, parts));
        const plot = el("div", "bt-plot"), graph = graphOf(state, character, axis, parts);
        plot.append(graph ?? el("div", "bt-flat"));
        peakCap(plot, character, axis, parts, state);
        tile.append(plot);
        if (big) tile.append(modelChips(state, character, axis, parts));
        return tile;
    }
    function functionBars(state, character) {
        const mix = el("div", "bt-mix"), axes = state.monitor.axes;
        const totals = axes.map((axis) => ERA.sum(ERA.partsOf(character, axis).map((part) => part.day?.total ?? 0)));
        const peak = Math.max(1, ...totals);
        axes.forEach((axis, i) => {
            const bar = el("span", "bt-mix-bar"), item = ERA.partsOf(character, axis).flatMap((part) => part.models)[0];
            bar.style.setProperty("--h", `${totals[i] > 0 ? Math.max(14, (totals[i] / peak) * 100) : 8}%`);
            if (item) bar.style.setProperty("--c", ERA.ink(item.modelId)); else bar.classList.add("zero");
            bar.title = `${axisLabel(axis)}: ${fmt(totals[i])}`;
            mix.append(bar);
        });
        return mix;
    }
    function characterTile(state, character) {
        const running = state.telemetry.active.find((record) => record.characterId === character.id);
        const tile = el("div", `bt-tile bt-chara${running ? " live" : ""}`);
        const head = el("div", "bt-chara-head");
        const title = el("span", "title-line"); // T345: the first Character's pin stands in it, after the name (app.js showOrderHold)
        title.append(el("span", "bt-chara-name", character.name));
        head.append(title, running ? el("span", "bt-state live", ERA.verbOf(running.purpose)) : el("span", "bt-state", "idle"));
        const total = el("div", "bt-chara-total");
        total.append(el("span", "bt-num xl", fmt(character.totalTokensDay)), el("span", "bt-unit", "tokens today"));
        const input = character.inputTokensDay ?? 0, output = character.outputTokensDay ?? 0;
        const bar = el("div", "bt-io-bar"), inPart = el("span", "in");
        inPart.style.setProperty("--w", `${(input / (input + output || 1)) * 100}%`);
        bar.append(inPart, el("span", "out"));
        const io = el("div", "bt-io"), legend = el("div", "bt-io-legend");
        legend.append(el("span", "in", `In ${fmt(input)}`), el("span", "out", `Out ${fmt(output)}`));
        io.append(bar, legend);
        tile.append(head, functionBars(state, character), el("div", "bt-mix-caption", "Today by function"), total, io);
        return tile;
    }
    function nowTile(state) {
        const running = state.telemetry.active.filter((record) => record.characterId), first = running[0];
        const tile = el("div", "bt-tile bt-now"), kicker = el("div", "bt-kicker"), sentence = el("div", "bt-sentence");
        kicker.append(el("span", `bt-pulse${running.length ? "" : " off"}`), document.createTextNode("Now"));
        if (first) {
            const model = el("span", "bt-model", first.modelId);
            model.style.setProperty("--c", ERA.ink(first.modelId));
            sentence.append(el("strong", "", ERA.nameOf(state, first.characterId)), document.createTextNode(` is ${ERA.verbOf(first.purpose)} with `), model);
            if (running.length > 1) sentence.append(document.createTextNode(` (+${running.length - 1} more)`));
        } else sentence.textContent = "All Characters are quiet";
        const calls = ERA.callsOfLastMinute(state), last = state.replyTimings?.[0];
        const lastReply = last ? ` · last reply ${replyPlace(last, ERA.nameOf(state, last.characterId))} in ${seconds(last.totalMs)}` : "";
        tile.append(kicker, sentence, el("div", "bt-sub", `${calls} call${calls === 1 ? "" : "s"} in the last minute${lastReply}`));
        return tile;
    }
    function todayTile(state) {
        const tile = el("div", "bt-tile bt-today"), sum = ERA.sum(state.characters.map((character) => character.totalTokensDay ?? 0));
        const calls = ERA.sum(state.characters.map((character) => character.callsDay ?? 0));
        const value = el("div", "bt-value");
        value.append(el("span", "bt-num xl", fmt(sum)), el("span", "bt-unit", `tokens · ${calls} calls`));
        // the Characters that used tokens today, the most first: the first three, as the sample, then how many more
        const share = el("div", "bt-share"), used = state.characters.filter((character) => character.totalTokensDay > 0);
        const { shown, more } = ERA.firstOf(used.sort((a, b) => b.totalTokensDay - a.totalTokensDay), TODAY_ROWS);
        for (const character of shown) {
            const row = el("div", "bt-share-row"), bar = el("span", "bt-share-bar");
            bar.style.setProperty("--w", `${(character.totalTokensDay / (sum || 1)) * 100}%`);
            row.append(el("span", "bt-share-name", character.name), bar, el("span", "bt-share-val", fmt(character.totalTokensDay)));
            share.append(row);
        }
        if (more) share.append(moreRow(more));
        tile.append(el("div", "bt-kicker", "Today"), value, share);
        return tile;
    }
    function modelsToday(state) {
        const byModel = new Map();
        for (const character of state.characters) for (const axis of state.monitor.axes) for (const part of ERA.partsOf(character, axis)) {
            for (const item of part.models) byModel.set(item.modelId, (byModel.get(item.modelId) ?? 0) + item.tokens);
        }
        return [...byModel].filter(([, tokens]) => tokens > 0).sort((a, b) => b[1] - a[1]);
    }
    function modelsTile(state) {
        const tile = el("div", "bt-tile bt-models"), list = modelsToday(state), sum = ERA.sum(list.map(([, tokens]) => tokens)) || 1;
        const heading = el("div", "bt-kicker bt-models-head");
        heading.append(el("span", "", "Models today"), colorsOpener("bt-colors"));
        const stack = el("div", "bt-stack"), rows = el("div", "bt-model-list"), { shown, more } = ERA.firstOf(list, MODEL_ROWS);
        for (const [id, tokens] of list) {
            const part = el("span");
            part.style.setProperty("--grow", String(tokens));
            part.style.setProperty("--c", ERA.ink(id));
            stack.append(part);
        }
        for (const [id, tokens] of shown) {
            const row = modelColorButton("bt-model-row", id);
            row.style.setProperty("--c", ERA.ink(id));
            row.append(el("i"), el("span", "bt-model-name", id), el("span", "bt-model-pct", `${Math.round((tokens / sum) * 100)}%`));
            rows.append(row);
        }
        if (more) rows.append(moreRow(more));
        tile.append(heading, stack, rows);
        return tile;
    }

    ERA.register("grid", "tiles", (state) => {
        const bento = el("div", "bento"), [first, ...others] = state.monitor.axes; // the first axis (Conversation) big, the others small
        bento.append(nowTile(state), todayTile(state), modelsTile(state));
        for (const character of sortedCharacters(state.characters, state)) {
            const block = el("div", "bt-block");
            block.append(characterTile(state, character), axisTile(state, character, first, true), ...others.map((axis) => axisTile(state, character, axis, false)));
            bento.append(block);
        }
        grid.replaceChildren(bento);
        return bento.querySelector(".title-line"); // T345
    });
})();
