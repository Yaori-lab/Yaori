// v0.8.19.235 (stage 4 of the Semantic Knowledge and research redesign: 17A, at first only to look at): the Character's map of concepts
// in a window of the editor. The points on three rings (values inside, persons, then things and ideas), the most connected first; the
// lines as thick as they are, coloured by what they mean to the Character (when its reflection wrote it). A point chosen shows what
// hangs on it, its lines and where it was noticed. Nothing here changes the map.
// v0.8.21.1 (13A): a person chosen also shows what that person has been to the Character in each situation (and in how many replies).
// Two shapes, by a switch (the rings by default): every point on the rings, or one point chosen from a list at the centre and the
// points with a line to it around it (a point around it chosen comes to the centre).
import { installShapeSwitch, situationText } from "./gestalt-view.js"; // v0.8.21.1: a situation in one line, as the views window writes it
const SVG = "http://www.w3.org/2000/svg";
const SIZE = 640, CENTER = SIZE / 2;
const RINGS = { value: 110, person: 190, thing: 270 };
const MEANING_COLORS = { believe: "var(--map-believe)", doubt: "var(--map-doubt)", like: "var(--map-like)", dislike: "var(--map-dislike)" };

/** Where each point stands: its kind's ring, spread evenly in the order given. */
export function conceptLayout(points) {
    const at = new Map();
    for (const kind of Object.keys(RINGS)) {
        const ring = points.filter((point) => (RINGS[point.kind] ? point.kind : "thing") === kind);
        ring.forEach((point, index) => {
            const angle = (index / Math.max(1, ring.length)) * 2 * Math.PI - Math.PI / 2 + (kind === "person" ? 0.3 : 0);
            at.set(point.id, { x: CENTER + RINGS[kind] * Math.cos(angle), y: CENTER + RINGS[kind] * Math.sin(angle) });
        });
    }
    return at;
}

const FOCUS_RADIUS = 220;

/** How many lines each point has. */
export function lineCounts(map) {
    const counts = new Map(map.points.map((point) => [point.id, 0]));
    for (const line of map.lines) for (const id of [line.a, line.b]) if (counts.has(id)) counts.set(id, counts.get(id) + 1);
    return counts;
}

/** The list beside the centred map: the points of each kind (values, persons, things), the most connected first; only those whose name holds `query`. */
export function focusList(map, query = "") {
    const counts = lineCounts(map), wanted = query.trim().toLowerCase();
    return Object.keys(RINGS).map((kind) => ({ kind, points: map.points
        .filter((point) => (RINGS[point.kind] ? point.kind : "thing") === kind && point.name.toLowerCase().includes(wanted))
        .sort((a, b) => counts.get(b.id) - counts.get(a.id) || a.name.localeCompare(b.name)).map((point) => ({ point, lines: counts.get(point.id) })) }));
}

/** The points around the one at the centre (`id`): one for each point with a line to it (its strongest line), the strongest first from the top; each with how many lines it has besides. */
export function focusLayout(map, id) {
    const strongest = new Map();
    for (const line of map.lines) {
        const other = line.a === id ? line.b : line.b === id ? line.a : null;
        if (other !== null && other !== id && (!strongest.has(other) || strongest.get(other).weight < line.weight)) strongest.set(other, line);
    }
    const counts = lineCounts(map), around = [...strongest].sort((a, b) => b[1].weight - a[1].weight);
    return around.map(([other, line], index) => {
        const angle = (index / around.length) * 2 * Math.PI - Math.PI / 2;
        return { id: other, line, x: CENTER + FOCUS_RADIUS * Math.cos(angle), y: CENTER + FOCUS_RADIUS * Math.sin(angle), more: (counts.get(other) ?? 0) - map.lines.filter((one) => (one.a === id && one.b === other) || (one.b === id && one.a === other)).length };
    });
}

function svg(tag, attributes) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
}

/** The map drawn into `root` (an <svg>); `choose(point)` when a point is clicked. */
export function drawConceptMap(root, map, choose) {
    const at = conceptLayout(map.points);
    root.replaceChildren();
    root.setAttribute("viewBox", `0 0 ${SIZE} ${SIZE}`);
    for (const line of map.lines) {
        const a = at.get(line.a), b = at.get(line.b);
        if (a && b) root.append(lineNode(line, a, b));
    }
    for (const point of map.points) root.append(pointNode(point, at.get(point.id), choose));
}

function lineNode(line, a, b) {
    return svg("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `concept-line${line.meaning === "doubt" ? " concept-line-doubt" : ""}`,
        stroke: MEANING_COLORS[line.meaning] ?? "var(--map-line)", "stroke-width": (0.8 + 5 * line.weight).toFixed(2), "stroke-opacity": (0.35 + 0.6 * line.weight).toFixed(2) });
}

/** A point: its circle (as large as what hangs on it), its name above it and, when given, `note` below it. */
function pointNode(point, place, choose, { extra = "", note = "" } = {}) {
    const radius = 8 + 3 * Math.sqrt(point.items);
    const group = svg("g", { class: `concept-point concept-${RINGS[point.kind] ? point.kind : "thing"}${point.core ? " concept-core" : ""}${extra}`, tabindex: 0, role: "button" });
    group.append(svg("circle", { cx: place.x, cy: place.y, r: radius.toFixed(1) }));
    const label = svg("text", { x: place.x, y: place.y - radius - 5, "text-anchor": "middle" });
    label.textContent = point.name;
    const title = svg("title", {}); title.textContent = point.name;
    group.append(label, title);
    if (note) { const below = svg("text", { x: place.x, y: place.y + radius + 16, "text-anchor": "middle", class: "concept-point-note" }); below.textContent = note; group.append(below); }
    group.addEventListener("click", () => choose(point));
    group.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(point); } });
    return group;
}

/** The second shape: the point `id` at the centre, the points with a line to it around it; `note(count)` writes how many lines a point has besides. */
export function drawFocusMap(root, map, id, choose, note) {
    const points = new Map(map.points.map((point) => [point.id, point])), center = { x: CENTER, y: CENTER };
    root.replaceChildren();
    root.setAttribute("viewBox", `0 0 ${SIZE} ${SIZE}`);
    const around = focusLayout(map, id).filter((one) => points.has(one.id));
    for (const one of around) root.append(lineNode(one.line, center, one));
    for (const one of around) root.append(pointNode(points.get(one.id), one, choose, { note: one.more ? note(one.more) : "" }));
    root.append(pointNode(points.get(id), center, choose, { extra: " concept-focus" }));
}

/** v0.8.21.1: a person's standings, a line each: in which situation (what was going on, the Character's role), what they were, in how many replies. */
function standingLines(standings, t, element) {
    return standings.map((standing) => element("p", "concept-map-standing", t("conceptMap.standing", {
        situation: situationText({ activity: standing.activity, role: standing.role }) || t("conceptMap.anySituation"), partner: standing.partner, count: standing.replies })));
}

function listItem(entry, focus, choose, element) {
    const item = element("button", `concept-list-item${entry.point.id === focus ? " chosen" : ""}`);
    item.type = "button"; item.setAttribute("aria-pressed", String(entry.point.id === focus));
    item.append(element("span", "", entry.point.name), element("span", "concept-list-count", String(entry.lines)));
    item.addEventListener("click", () => choose(entry.point));
    return item;
}

/**
 * The window: `button` opens it for the Character being edited (`characterId()`), `load(url)` reads the map (with the edit session),
 * `t` the texts, `element(tag, className, text)` makes an element.
 */
export function installConceptMap({ button, dialog, characterId, load, t, element }) {
    const root = dialog.querySelector("#concept-map-svg"), detail = dialog.querySelector("#concept-map-detail"), message = dialog.querySelector("#concept-map-message");
    const list = dialog.querySelector("#concept-map-list"), listItems = dialog.querySelector("#concept-map-list-items"), search = dialog.querySelector("#concept-map-search");
    const hints = { rings: dialog.querySelector("#concept-map-rings-hint"), focus: dialog.querySelector("#concept-map-focus-hint") };
    const shape = dialog.querySelector("#concept-map-shape");
    let map = { points: [], lines: [] }, focus = null;
    const url = (suffix = "") => `/api/admin/characters/${encodeURIComponent(characterId())}/concept-map${suffix}`;
    async function showDetail(point) {
        const names = new Map(map.points.map((one) => [one.id, one.name]));
        const lines = map.lines.filter((line) => line.a === point.id || line.b === point.id)
            .map((line) => `${names.get(line.a === point.id ? line.b : line.a)} ${line.weight.toFixed(2)}${line.meaning ? ` · ${t(`conceptMap.meaning.${line.meaning}`)}${line.reason ? ` — ${line.reason}` : ""}` : ""}`);
        detail.replaceChildren(element("h3", "", `${point.name} · ${t(`conceptMap.kind.${RINGS[point.kind] ? point.kind : "thing"}`)}${point.core ? ` · ${t("conceptMap.core")}` : ""}`));
        try {
            const found = await load(url(`/${encodeURIComponent(point.id)}`));
            for (const line of lines) detail.append(element("p", "concept-map-line", line));
            detail.append(...standingLines(found.standings, t, element));
            for (const item of found.items) detail.append(element("p", "memory-item-text", `${t(`conceptMap.item.${item.kind}`)}: ${item.text}`));
            for (const origin of found.origins) detail.append(element("p", "form-note", t("conceptMap.noticed", { words: origin.words })));
        } catch (error) { detail.append(element("p", "form-note", t("conceptMap.failed", { message: error.message }))); }
    }
    function drawList() {
        listItems.replaceChildren();
        for (const group of focusList(map, search.value)) {
            if (!group.points.length) continue;
            listItems.append(element("p", "concept-list-kind", t(`conceptMap.kind.${group.kind}`)), ...group.points.map((entry) => listItem(entry, focus, choose, element)));
        }
    }
    function draw() {
        if (!map.points.length) return;
        if (!shape.checked) { drawConceptMap(root, map, choose); return; }
        focus ??= focusList(map).flatMap((group) => group.points).sort((a, b) => b.lines - a.lines)[0].point.id;
        drawFocusMap(root, map, focus, choose, (count) => t("viewShape.moreLines", { count }));
        drawList();
    }
    function choose(point) {
        focus = point.id;
        if (shape.checked) draw();
        void showDetail(point);
    }
    const reset = installShapeSwitch(dialog, shape, (second) => {
        list.hidden = !second; hints.rings.hidden = second; hints.focus.hidden = !second;
        draw();
    });
    search.addEventListener("input", drawList);
    button.addEventListener("click", async () => {
        root.replaceChildren(); detail.replaceChildren(); listItems.replaceChildren(); message.hidden = true; search.value = "";
        map = { points: [], lines: [] }; focus = null;
        reset(); dialog.showModal();
        try {
            map = await load(url());
            if (!map.points.length) { message.textContent = t("conceptMap.empty"); message.hidden = false; return; }
            draw();
        } catch (error) { message.textContent = t("conceptMap.failed", { message: error.message }); message.hidden = false; }
    });
    for (const close of dialog.querySelectorAll("[data-concept-map-close]")) close.addEventListener("click", () => dialog.close());
}
