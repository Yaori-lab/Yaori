// v0.8.21.1 (stage 5 of the Semantic Knowledge and research redesign: 17A, only to look at): the Character's views of each kind of
// situation and the mixes of its replies, in a window of the editor. Above, the views, the most settled first: the situation, the
// name and description the Character gave it, how settled it is, the points that keep coming to its mind there. Below, the replies,
// the newest first: when, the situation, and the views mixed into the reply, as a bar of their shares (a view keeps its colour down
// the list, so that the change from reply to reply is seen). Nothing here changes anything.
// Two shapes, by a switch (the list's shape by default): the table and the bars above, or the views as cards at the left and the mixes
// as a chart over time at the right (the oldest reply at the left), the chosen view's colour strong and what it is below the chart.
const SVG = "http://www.w3.org/2000/svg";
const COLOURS = 6;

/** A situation in one line: its parts that were told, in the order what is going on, the Character's role, the partner's standing. */
export function situationText(situation) {
    return [situation.activity, situation.role, situation.partner].filter(Boolean).join(" / ");
}

/** The colour (1 to 6) of each view that can be in a mix (a named one): by its place in the list of views, so that it is the same in every mix; a view of a mix that is no longer listed takes the next. */
export function viewColours(views, mixes) {
    const colours = new Map();
    for (const id of [...views.filter((view) => view.name).map((view) => view.id), ...mixes.flatMap((mix) => mix.views.map((view) => view.id))]) if (!colours.has(id)) colours.set(id, colours.size % COLOURS + 1);
    return colours;
}

/** The parts of a mix's bar: each view's start and width in hundredths of the whole, in the order given. */
export function shareBar(views) {
    let start = 0;
    return views.map((view) => { const part = { id: view.id, x: start, width: view.share * 100 }; start += part.width; return part; });
}

function bar(mix, colours) {
    const root = document.createElementNS(SVG, "svg");
    root.setAttribute("viewBox", "0 0 100 4"); root.setAttribute("preserveAspectRatio", "none"); root.setAttribute("class", "gestalt-bar"); root.setAttribute("aria-hidden", "true");
    for (const part of shareBar(mix.views)) {
        const rect = document.createElementNS(SVG, "rect");
        for (const [key, value] of Object.entries({ x: part.x.toFixed(2), y: 0, width: part.width.toFixed(2), height: 4, class: `gestalt-colour-${colours.get(part.id)}` })) rect.setAttribute(key, String(value));
        root.append(rect);
    }
    return root;
}

/** A view's title in `title`: its colour and its name, or that it has none yet. */
function viewTitle(title, view, colours, { t, element }) {
    if (view.name) title.append(element("span", `gestalt-key gestalt-colour-${colours.get(view.id)}`), view.name);
    else title.append(element("span", "gestalt-unnamed", t("gestalt.unnamed")));
}

/** A view's points in one line: each with the replies it was in, and how many more there are. */
function viewPoints(view, t) {
    return view.points.map((point) => `${point.name} ×${point.replies}`).join(", ") + (view.morePoints ? ` ${t("gestalt.morePoints", { count: view.morePoints })}` : "");
}

function viewsTable(views, colours, { t, element }) {
    const table = element("table", "gestalt-table"), head = element("tr");
    for (const key of ["situation", "name", "description", "strength", "points"]) head.append(element("th", "", t(`gestalt.column.${key}`)));
    table.append(head);
    for (const view of views) {
        const row = element("tr"), name = element("td");
        viewTitle(name, view, colours, { t, element });
        row.append(element("td", "", situationText(view)), name, element("td", "", view.description ?? ""),
            element("td", "gestalt-number", `${view.strength.toFixed(2)} (${t("gestalt.replies", { count: view.replies })})`), element("td", "", viewPoints(view, t)));
        table.append(row);
    }
    return table;
}

function mixItem(mix, colours, { t, element, time }) {
    const item = element("div", "memory-item"), head = element("div", "memory-item-head");
    head.append(element("span", "", `${time(mix.utteredAt)} · ${situationText(mix.situation)}`), element("span", "", t(`gestalt.from.${mix.from}`)));
    const shares = element("p", "gestalt-shares");
    for (const view of mix.views) {
        const one = element("span", "gestalt-share");
        one.append(element("span", `gestalt-key gestalt-colour-${colours.get(view.id)}`), `${view.name} ${Math.round(view.share * 100)}%`);
        shares.append(one);
    }
    item.append(head, bar(mix, colours), shares);
    return item;
}

/** The mixes as the chart's columns, the oldest reply at the left: each its time and the parts of its bar (as `shareBar`). */
export function mixColumns(mixes) {
    return [...mixes].reverse().map((mix) => ({ utteredAt: mix.utteredAt, parts: shareBar(mix.views) }));
}

const CHART = { width: 720, height: 220, left: 36, top: 8, bottom: 22 };

function chart(mixes, colours, chosen, { time }) {
    const root = document.createElementNS(SVG, "svg"), columns = mixColumns(mixes), plot = CHART.height - CHART.top - CHART.bottom;
    const width = (CHART.width - CHART.left) / Math.max(1, columns.length);
    root.setAttribute("viewBox", `0 0 ${CHART.width} ${CHART.height}`); root.setAttribute("class", "gestalt-chart"); root.setAttribute("aria-hidden", "true");
    const add = (tag, attributes, text) => { const node = document.createElementNS(SVG, tag); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value)); if (text) node.textContent = text; root.append(node); };
    for (const share of [0, 50, 100]) {
        const y = CHART.top + plot * (1 - share / 100);
        add("line", { x1: CHART.left, x2: CHART.width, y1: y, y2: y, class: "gestalt-chart-rule" });
        add("text", { x: CHART.left - 4, y: y + 4, "text-anchor": "end", class: "gestalt-chart-label" }, `${share}%`);
    }
    columns.forEach((column, index) => {
        for (const part of column.parts) add("rect", { x: (CHART.left + index * width + width * 0.1).toFixed(2), y: (CHART.top + plot * (1 - (part.x + part.width) / 100)).toFixed(2),
            width: (width * 0.8).toFixed(2), height: (plot * part.width / 100).toFixed(2), class: `gestalt-colour-${colours.get(part.id)}${part.id === chosen ? "" : " gestalt-faint"}` });
    });
    if (columns.length) {
        add("text", { x: CHART.left, y: CHART.height - 6, class: "gestalt-chart-label" }, time(columns[0].utteredAt));
        add("text", { x: CHART.width, y: CHART.height - 6, "text-anchor": "end", class: "gestalt-chart-label" }, time(columns.at(-1).utteredAt));
    }
    return root;
}

function viewCard(view, colours, chosen, choose, { t, element }) {
    const card = element("button", `gestalt-card${view.id === chosen ? " chosen" : ""}`), title = element("span", "gestalt-card-title");
    card.type = "button"; card.setAttribute("aria-pressed", String(view.id === chosen));
    viewTitle(title, view, colours, { t, element });
    card.append(title, element("span", "gestalt-card-line", situationText(view)),
        element("span", "gestalt-card-line", `${t("gestalt.column.strength")} ${view.strength.toFixed(2)} (${t("gestalt.replies", { count: view.replies })})`));
    card.addEventListener("click", () => choose(view.id));
    return card;
}

function chosenView(view, colours, { t, element }) {
    const box = element("div", "gestalt-chosen"), title = element("h4");
    viewTitle(title, view, colours, { t, element });
    box.append(title, element("p", "gestalt-card-line", `${situationText(view)} · ${t("gestalt.column.strength")} ${view.strength.toFixed(2)} (${t("gestalt.replies", { count: view.replies })})`));
    if (view.description) box.append(element("p", "", view.description));
    box.append(element("p", "gestalt-card-line", `${t("gestalt.column.points")}: ${viewPoints(view, t)}`));
    return box;
}

/** The second shape: the views as cards at the left; at the right the mixes over time, the chosen view's colour strong, and what it is. */
function cardsAndChart(box, views, mixes, colours, tools) {
    let chosen = views.find((view) => view.name)?.id ?? views[0]?.id;
    const draw = () => {
        const cards = tools.element("div", "gestalt-cards"), right = tools.element("div", "gestalt-chart-side");
        cards.append(...views.map((view) => viewCard(view, colours, chosen, (id) => { chosen = id; draw(); }, tools)));
        right.append(tools.element("p", "gestalt-chart-title", tools.t("viewShape.chart")));
        right.append(mixes.length ? chart(mixes, colours, chosen, tools) : tools.element("p", "form-note", tools.t("gestalt.noMixes")));
        const view = views.find((one) => one.id === chosen);
        if (view) right.append(chosenView(view, colours, tools));
        box.replaceChildren(cards, right);
    };
    if (views.length) draw(); else box.replaceChildren(tools.element("p", "form-note", tools.t("gestalt.noViews")));
}

/** A dialog's shape switch: `apply(on)` when it is turned; off is the first shape. Returns `reset`, which puts it back at the first shape (the window opens so). */
export function installShapeSwitch(dialog, input, apply) {
    const turn = () => { dialog.classList.toggle("shape-second", input.checked); apply(input.checked); };
    input.addEventListener("change", turn);
    return () => { input.checked = false; turn(); };
}

/**
 * The window: `button` opens it for the Character being edited (`characterId()`), `load(url)` reads the views and mixes (with the edit
 * session), `t` the texts, `element(tag, className, text)` makes an element, `time(iso)` writes a time in the configured time zone.
 */
export function installGestaltView({ button, dialog, characterId, load, t, element, time }) {
    const viewsBox = dialog.querySelector("#gestalt-views"), mixesBox = dialog.querySelector("#gestalt-mixes"), message = dialog.querySelector("#gestalt-message");
    const listBody = dialog.querySelector("#gestalt-list"), focus = dialog.querySelector("#gestalt-focus");
    const hints = { list: dialog.querySelector("#gestalt-list-hint"), focus: dialog.querySelector("#gestalt-focus-hint") };
    const reset = installShapeSwitch(dialog, dialog.querySelector("#gestalt-shape"), (second) => {
        listBody.hidden = second; hints.list.hidden = second; focus.hidden = !second; hints.focus.hidden = !second;
    });
    button.addEventListener("click", async () => {
        viewsBox.replaceChildren(); mixesBox.replaceChildren(); focus.replaceChildren(); message.hidden = true;
        reset(); dialog.showModal();
        try {
            const { views, mixes } = await load(`/api/admin/characters/${encodeURIComponent(characterId())}/gestalt`);
            const colours = viewColours(views, mixes), tools = { t, element, time };
            viewsBox.append(views.length ? viewsTable(views, colours, tools) : element("p", "form-note", t("gestalt.noViews")));
            if (mixes.length) mixesBox.append(...mixes.map((mix) => mixItem(mix, colours, tools)));
            else mixesBox.append(element("p", "form-note", t("gestalt.noMixes")));
            cardsAndChart(focus, views, mixes, colours, tools);
        } catch (error) { message.textContent = t("conceptMap.failed", { message: error.message }); message.hidden = false; }
    });
    for (const close of dialog.querySelectorAll("[data-gestalt-close]")) close.addEventListener("click", () => dialog.close());
}
