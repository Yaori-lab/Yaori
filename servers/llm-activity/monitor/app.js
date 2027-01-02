// v0.8.15.17: LLM Activity is in English only, whatever the language of the other screens.
// (v0.8.15.8 had given it the 17-language dictionaries against the earlier decision of v0.8.7.11; they were removed.)
const ENGLISH = {
    "timing.note": "From the message that woke the Character to the end of its reply. Bars on one time line; AI model calls in the model's color.",
    "timing.empty": "No reply timed yet.", "timing.total": "Total {value}", "timing.call": "AI: {purpose} ({model})", "timing.bar": "{label}: {seconds} (from {start})",
    "timing.tokens": "IN {input} / OUT {output}", "timing.tokensReused": "IN {input} (reused {reused}) / OUT {output}", "timing.calls": "{count} AI calls · IN {input} / OUT {output}", "timing.oneCall": "1 AI call · IN {input} / OUT {output}", // T122
    "grid.idle": "Idle", "grid.latestRoute": "{name} {axis}: latest model route", "legend.empty": "No active models", "order.label": "Hold the order of the Characters", "order.hold": "Hold this order of the Characters", "order.release": "The order is held. Press to let it follow the calls again",
    "grid.character": "Character", "grid.unit": "Token/day", "grid.tokensDay": "Tokens / Day {value}", "grid.callsDay": "Calls / Day {value}", "grid.callsDayTitle": "{value} calls today; their servers reported no tokens (a local server often reports none)",
    "grid.exactTokensDay": "Exact Tokens / Day {value}", "grid.input": "Input", "grid.output": "Output", "grid.total": "Total",
    "grid.exact": "Exact {value}", "grid.todayTotal": "Today: {value} tokens", "grid.todayCalls": "{value} calls", "grid.noTokens": "{value} calls (no tokens reported)", "status.connected": "Connected", "status.connecting": "Connecting", "status.connectingDark": "Connecting to Characters", "status.disconnected": "Disconnected", "status.stopping": "Stopping",
    // v0.8.19.160: the POWER icon (until 0.8.19.159 "closing.*", the words of × in a tab)
    "power.start": "Start", "power.quit": "Quit", "power.allStays": "Everything is shutting down; the display says Stopping until it is done. This screen stays: its POWER icon, unlit, then starts everything again.", // v0.8.19.167; v0.8.19.191: Stopping
    "power.stillStopping": "Everything is still shutting down. Once the display says Disconnected, the POWER icon starts everything again.", // v0.8.19.191
    "power.chatQuitting": "The chat is quitting. AI Model Activity keeps running.", "power.failed": "It could not be done: {message}",
    "power.noChat": "Akane Chat does not answer, so nothing can be started or quit from here. Run start-all.cmd to start everything.",
};
function t(key, values = {}) {
    return (ENGLISH[key] ?? key).replace(/\{([A-Za-z0-9_]+)\}/gu, (match, name) => Object.hasOwn(values, name) ? String(values[name]) : match);
}
/** Numbers and times are written the English way too. */
function uiLocale() { return "en-US"; }
/** An axis's name: the server's English label. */
function axisLabel(axis) { return axis.label; }

const POLL_INTERVAL_MS = 400;
const RECENT_LIMIT = 500;
const RECENT_DECAY_MS = 12000;
const SEGMENT_COUNT = 16;

const grid = document.getElementById("equalizer-grid");
const legend = document.getElementById("model-legend");
const powerButton = document.getElementById("power-button"); // v0.8.19.160: × and the lamp in one
const connectionText = document.getElementById("connection-text");
const updatedAt = document.getElementById("updated-at");
const sortToggle = document.getElementById("sort-toggle");

// v0.8.11.3: row order. "tokens": most tokens today first. "recent": most recent LLM activity first.
// Remembered per browser only (a viewer convenience); storage may be unavailable, so every access is guarded.
// v0.8.15.123 (the default is Most recent): "recent" unless "tokens" was chosen in this browser.
const SORT_ORDER_STORAGE_KEY = "llm-activity.row-order";
function loadSortOrder() {
    try { return localStorage.getItem(SORT_ORDER_STORAGE_KEY) === "tokens" ? "tokens" : "recent"; } catch { return "recent"; }
}
function saveSortOrder(order) {
    try { localStorage.setItem(SORT_ORDER_STORAGE_KEY, order); } catch { /* not remembered; the switch still works */ }
}
let sortOrder = loadSortOrder();

// T345: the Characters' order held as it is (the IDs in that order; null: it follows the calls), kept in this browser as the switch is.
const HELD_ORDER_STORAGE_KEY = "llm-activity.held-order";
function loadHeldOrder() {
    let text, ids = null;
    try { text = localStorage.getItem(HELD_ORDER_STORAGE_KEY); } catch { return null; } // storage turned off: nothing can be kept
    if (text === null) return null;
    try { ids = JSON.parse(text); } catch { /* said below */ }
    if (Array.isArray(ids) && ids.every((id) => typeof id === "string")) return ids;
    console.error(`[AI Model Activity] the kept order of the Characters (${HELD_ORDER_STORAGE_KEY} = ${JSON.stringify(text)}) cannot be read: not used`);
    return null;
}
function saveHeldOrder() {
    try {
        if (heldOrder === null) localStorage.removeItem(HELD_ORDER_STORAGE_KEY); else localStorage.setItem(HELD_ORDER_STORAGE_KEY, JSON.stringify(heldOrder));
    } catch { /* not remembered; the button still works */ }
}
let heldOrder = loadHeldOrder();

let lastState = null;
let polling = false;

function modelHue(modelId) {
    let hash = 2166136261;
    for (let i = 0; i < modelId.length; i++) {
        hash ^= modelId.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return ((hash >>> 0) * 137.508) % 360;
}

// v0.8.19.59 (gpt-6-luna and fugu had the same color): a color chosen with [Model colors] (the server keeps them,
// /api/state brings them) wins; else the one made from the model's ID.
let chosenColors = {};
/** v0.8.19.153 (a clock on standby power): the server's time against this browser's clock (ms), from the last answer. */
let clockOffset = 0;
/**
 * The color chosen for a model, else the one made from its ID in the taste's saturation and lightness (modelShade): the picker's
 * swatch and the model's color in every taste but the 90s (T288: the 2010s and 2020s their own, as their samples, T290: the 2030s too; the others 72% 58%).
 */
function pickedColor(modelId) {
    const { s, l } = modelShade();
    return chosenColors[modelId] ?? `hsl(${modelHue(modelId).toFixed(1)} ${s}% ${l}%)`;
}
/** T288: the saturation and lightness (%) of a model's color made from its ID: the taste's own (look().modelShade), else 72% 58%. */
function modelShade() { return look().modelShade ?? { s: 72, l: 58 }; }
// T225: the 90s LCD is monochrome: each model in one of INK_SHADES shades of its black (--viz-model-ink-1, the darkest, to
// --viz-model-ink-4), in the order of inkOrder from the darkest, the fifth model the first shade again. Only the 90s sets those
// variables, so in the other tastes the same value is the model's color, and a taste changed while the page is open needs no drawing.
const INK_SHADES = 4;
/** The models in the order they take the shades: the legend's (by ID), then those only in Reply timing (by ID). renderLegend sets it,
 * before the meters and Reply timing are drawn. */
let inkOrder = [];
function modelColor(modelId) {
    const at = inkOrder.indexOf(modelId);
    const shade = (at < 0 ? Math.floor(modelHue(modelId) / 90) : at) % INK_SHADES + 1; // one not drawn in the legend: by its ID's hue
    return `var(--viz-model-ink-${shade}, ${pickedColor(modelId)})`;
}
/** The models of the legend (by ID), then the models of Reply timing's calls that are not there (by ID). */
function inkOrderOf(state, legendIds) {
    const timingIds = (state.replyTimings ?? []).flatMap((timing) => timing.calls.map((call) => call.modelId));
    return [...legendIds, ...[...new Set(timingIds)].filter((modelId) => !legendIds.includes(modelId)).sort((a, b) => a.localeCompare(b))];
}
/** #rrggbb of the color made from the ID (the picker's value before one is chosen). */
function idColorHex(modelId) {
    const h = modelHue(modelId) / 360, s = modelShade().s / 100, l = modelShade().l / 100; // T288: the swatch's (pickedColor)
    const q = l + s - l * s, p = 2 * l - q;
    const channel = (t) => { t = (t + 1) % 1; const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; return Math.round(v * 255).toString(16).padStart(2, "0"); };
    return `#${channel(h + 1 / 3)}${channel(h)}${channel(h - 1 / 3)}`;
}

const COMPACT_TOKEN_UNITS = ["", "K", "M", "G", "T", "P", "E", "Z", "Y", "R", "Q"];

function formatCompactTokens(value) {
    let amount = Math.max(0, Math.round(Number(value) || 0));
    let unitIndex = 0;
    while (amount >= 1000 && unitIndex < COMPACT_TOKEN_UNITS.length - 1) {
        amount /= 1000;
        unitIndex += 1;
    }

    while (true) {
        const decimals = amount < 10 ? 2 : amount < 100 ? 1 : 0;
        const rounded = Number(amount.toFixed(decimals));
        if (rounded >= 1000 && unitIndex < COMPACT_TOKEN_UNITS.length - 1) {
            amount = rounded / 1000;
            unitIndex += 1;
            continue;
        }
        const text = rounded.toFixed(decimals).replace(/\.0+$|(?<=\.[0-9])0+$/u, "");
        return `${text}${COMPACT_TOKEN_UNITS[unitIndex]}`;
    }
}

function exactTokenText(value) {
    return Math.max(0, Math.round(Number(value) || 0)).toLocaleString(uiLocale());
}

function relevantRecords(state, characterId, purposes) {
    const purposeSet = new Set(purposes);
    const now = state.telemetry.generatedAt || Date.now();
    const active = state.telemetry.active.filter((record) =>
        record.characterId === characterId && purposeSet.has(record.purpose));
    const recent = state.telemetry.recent.filter((record) =>
        record.characterId === characterId
        && purposeSet.has(record.purpose)
        && record.completedAt !== null
        && now - record.completedAt <= RECENT_DECAY_MS);
    return { active, recent, now };
}


function modelMetadata(state, modelId) {
    return state.models?.find((model) => model.id === modelId) ?? { id: modelId, label: modelId, provider: "unknown" };
}

function latestRouteAttempts(records) {
    const all = [...records.active, ...records.recent];
    if (all.length === 0) return [];
    const latest = all.reduce((best, record) => record.startedAt > best.startedAt ? record : best, all[0]);
    const byAttempt = new Map();
    for (const record of all) {
        if (record.requestId !== latest.requestId) continue;
        const key = `${record.fallbackIndex}:${record.modelId}`;
        const previous = byAttempt.get(key);
        if (!previous || record.startedAt >= previous.startedAt) byAttempt.set(key, record);
    }
    return [...byAttempt.values()].sort((a, b) =>
        a.fallbackIndex - b.fallbackIndex || a.startedAt - b.startedAt || a.modelId.localeCompare(b.modelId));
}

function recentWeight(record, now) {
    if (record.completedAt === null) return 0;
    const age = Math.max(0, now - record.completedAt);
    const decay = Math.max(0, 1 - age / RECENT_DECAY_MS);
    const tokens = Math.max(0, (record.inputTokens ?? 0) + (record.outputTokens ?? 0));
    const tokenFactor = Math.min(0.65, Math.log2(tokens + 1) / 18);
    const durationFactor = Math.min(0.35, Math.max(0, record.duration ?? 0) / 30000);
    const statusFactor = record.status === "completed" ? 1 : 0.78;
    return (0.32 + tokenFactor + durationFactor) * decay * statusFactor;
}

function recordContributions(records) {
    const contributions = new Map();
    for (const record of records.active) {
        const elapsed = Math.max(0, records.now - record.startedAt);
        const weight = 1.05 + Math.min(0.45, elapsed / 30000);
        contributions.set(record.modelId, (contributions.get(record.modelId) ?? 0) + weight);
    }
    for (const record of records.recent) {
        const weight = recentWeight(record, records.now);
        if (weight <= 0) continue;
        contributions.set(record.modelId, (contributions.get(record.modelId) ?? 0) + weight);
    }
    return [...contributions.entries()]
        .map(([modelId, weight]) => ({ modelId, weight }))
        .sort((a, b) => b.weight - a.weight || a.modelId.localeCompare(b.modelId));
}

function segmentModels(contributions, filled) {
    if (filled <= 0 || contributions.length === 0) return [];
    const total = contributions.reduce((sum, item) => sum + item.weight, 0);
    const result = [];
    for (let index = 0; index < filled; index++) {
        const target = ((index + 0.5) / filled) * total;
        let cumulative = 0;
        let chosen = contributions[contributions.length - 1].modelId;
        for (const item of contributions) {
            cumulative += item.weight;
            if (target <= cumulative) {
                chosen = item.modelId;
                break;
            }
        }
        result.push(chosen);
    }
    return result;
}

function tooltip(character, axis, records, state) {
    const lines = [`${character.name} / ${axisLabel(axis)}`];
    const ordered = [
        ...records.active.map((record) => ({ ...record, _active: true })),
        ...records.recent
            .slice()
            .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
            .slice(0, 8)
            .map((record) => ({ ...record, _active: false })),
    ];
    if (ordered.length === 0) return `${character.name} / ${axisLabel(axis)}\n${t("grid.idle")}`;
    for (const record of ordered.slice(0, 10)) {
        const duration = record._active
            ? Math.max(0, records.now - record.startedAt)
            : Math.max(0, record.duration ?? 0);
        const tokens = record.inputTokens === null && record.outputTokens === null
            ? "tokens -"
            : `tokens ${record.inputTokens ?? "-"}/${record.outputTokens ?? "-"}`;
        const meta = modelMetadata(state, record.modelId);
        lines.push(`${record.purpose} | ${meta.label} (${record.modelId}, ${meta.provider}) | ${record.status} | ${Math.round(duration)}ms | ${tokens} | fallbackIndex ${record.fallbackIndex}`);
    }
    return lines.join("\n");
}

/**
 * v0.8.15.125 (Tokens today shows today's totals as an equalizer; Most recent stays as it is): in the "Tokens today"
 * order a meter shows today's tokens of that Character and axis (the server's axesDay), coloured by model in proportion,
 * on a log scale against the largest meter of the grid; in "Most recent" it shows the live activity as before.
 */
function todayLevel(tokens, maxTokens) {
    if (!(tokens > 0) || !(maxTokens > 0)) return 0;
    return Math.max(1 / SEGMENT_COUNT, Math.log1p(tokens) / Math.log1p(maxTokens));
}
function todayMax(state) {
    let max = 0;
    for (const character of state.characters ?? []) for (const axis of state.monitor.axes) max = Math.max(max, character.axesDay?.[axis.id]?.total ?? 0);
    return max;
}
/** v0.8.19.15: the most calls of a meter that has calls and no tokens (such a meter is drawn by its calls against this). */
function todayMaxCalls(state) {
    let max = 0;
    for (const character of state.characters ?? []) for (const axis of state.monitor.axes) { const day = character.axesDay?.[axis.id]; if (day && !(day.total > 0)) max = Math.max(max, day.calls ?? 0); }
    return max;
}
function todayTooltip(character, axis, day) {
    const lines = [`${character.name} / ${axisLabel(axis)}`, t("grid.todayTotal", { value: exactTokenText(day?.total ?? 0) })];
    if (day?.calls > 0) lines.push(t("grid.todayCalls", { value: exactTokenText(day.calls) }));
    for (const item of day?.models ?? []) lines.push(`${item.modelId}: ${item.tokens > 0 ? exactTokenText(item.tokens) : t("grid.noTokens", { value: exactTokenText(item.calls ?? 0) })}`);
    return lines.join("\n");
}

/**
 * v0.8.19.228 (the light mode's meters as edgewise analog meters, lit warm by grain-of-wheat bulbs): one gauge per
 * Character and axis, kept from one drawing of the grid to the next (the grid is drawn anew; the gauge is moved into the new cell,
 * so its needle and band go on from where they are). The dark mode keeps the LED meter (style.css shows one of the two).
 * - The needle never jumps to its value: it follows it as a needle with weight on a spring does (a little past it, then back),
 *   on each frame while it moves (gaugeSpring); nothing runs when every needle is at rest.
 * - The band of the models' colors beside the scale (the LED meter's segments, the same notches and colors) moves as a
 *   chronometric instrument: it holds, and once every CHRONO_TICK_MS it jumps to the value of that moment in one quick step
 *   (style.css .edgewise-band-fill: a short snap with a little overshoot).
 * - With "reduce motion" asked by the system, the needle and the band are at their value at once.
 */
const GAUGE_SPRING = { omega: 11, damping: 0.72 }; // about 0.3 s to the value, a little past it (a meter's needle, not a pointer)
const CHRONO_TICK_MS = 500;
const GAUGE_REST = 0.0008;
const gauges = new Map();
let gaugeFrame = 0, gaugeTime = 0;

/** One step of the needle's spring: its place and speed after `dt` seconds towards `target` (0 to 1). */
function gaugeSpring(pos, vel, target, dt) {
    const { omega, damping } = GAUGE_SPRING;
    const acc = omega * omega * (target - pos) - 2 * damping * omega * vel;
    const nextVel = vel + acc * dt;
    return { pos: pos + nextVel * dt, vel: nextVel };
}
function gaugeAtRest(gauge) { return Math.abs(gauge.target - gauge.pos) < GAUGE_REST && Math.abs(gauge.vel) < GAUGE_REST; }
function gaugeStill() { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
function placeNeedle(gauge) { gauge.el.style.setProperty("--needle", String(Math.max(-0.02, Math.min(1.04, gauge.pos)))); }

/** The needles moved on to this frame (in steps of at most 1/60 s, so that a slow frame does not throw them). */
function moveNeedles(now) {
    const elapsed = Math.min(0.1, Math.max(0, (now - gaugeTime) / 1000));
    gaugeTime = now;
    let moving = false;
    for (const gauge of gauges.values()) {
        for (let left = elapsed; left > 0; left -= 1 / 60) Object.assign(gauge, gaugeSpring(gauge.pos, gauge.vel, gauge.target, Math.min(left, 1 / 60)));
        if (gaugeAtRest(gauge)) Object.assign(gauge, { pos: gauge.target, vel: 0 }); else moving = true;
        placeNeedle(gauge);
    }
    gaugeFrame = moving ? requestAnimationFrame(moveNeedles) : 0;
}
function wakeNeedles() {
    if (gaugeFrame || typeof requestAnimationFrame !== "function") return;
    gaugeTime = performance.now();
    gaugeFrame = requestAnimationFrame(moveNeedles);
}

/** The band's look for `filled` notches of `count` (SEGMENT_COUNT) and their models' colors: its height and its colors from the bottom. */
function bandLook(filled, count, colors) {
    if (!(filled > 0)) return { height: "0%", image: "none" };
    const stops = colors.map((color, index) => `${color} ${(index / filled) * 100}% ${((index + 1) / filled) * 100}%`);
    return { height: `${(filled / count) * 100}%`, image: `linear-gradient(to top, ${stops.join(", ")})` };
}
function showBand(gauge) {
    if (gauge.fanFill) showFanBand(gauge); // T314: a column of one meter has both, the vertical and the fan (fanMetersFit)
    const look = bandLook(gauge.bandTarget.filled, gauge.count, gauge.bandTarget.colors);
    gauge.fill.style.height = look.height;
    gauge.fill.style.backgroundImage = look.image;
    gauge.bandShown = gauge.bandTarget.key;
}
/**
 * T314 (the fan meter): the band as an arc inside the scale, the models' colors from the left. The arc (where it starts, how wide)
 * is style.css .edgewise-fan --fan-from and --fan-span alone: the band's stops are fractions of it.
 */
function showFanBand(gauge) {
    const { filled, colors } = gauge.bandTarget, step = 1 / gauge.count;
    const at = (fraction) => `calc(var(--fan-span) * ${fraction})`;
    const stops = filled > 0 ? colors.map((color, index) => `${color} ${at(index * step)} ${at((index + 1) * step)}`) : [];
    gauge.fanFill.style.setProperty("--band-to", String(filled > 0 ? filled * step : 0));
    gauge.fanFill.style.backgroundImage = stops.length ? `conic-gradient(from var(--fan-from), ${stops.join(", ")}, transparent 0)` : "none";
}
/** Each tick of the chronometric band: a band whose value changed jumps to it now (and only now). */
function tickBands() {
    for (const gauge of gauges.values()) {
        if (gauge.bandShown !== gauge.bandTarget.key) showBand(gauge);
        if (gauge.telltaleShown !== gauge.telltalePeak) showTelltale(gauge); // T289: the tell-tale moves with the band
    }
}
/** T289: the gauge's second hand (its tell-tale) put at its peak now, in one step. */
function showTelltale(gauge) {
    gauge.el.style.setProperty("--telltale", String(gauge.telltalePeak));
    gauge.telltaleShown = gauge.telltalePeak;
}

/**
 * T314 (the 70s columns of one meter as an audio VU meter): a wide face, its arc scale at the top (the vertical meter's ticks and red
 * quarter), the models' band an arc inside it, "Tokens" under the band, the needle's pivot under the straight lower cover that carries
 * the column's name `name` (style.css .edgewise-fan).
 */
function fanGaugeElement(name) {
    const part = (className, tag = "div") => { const node = document.createElement(tag); node.className = className; return node; };
    const el = part("edgewise edgewise-fan");
    el.setAttribute("aria-hidden", "true"); // the LED meter's label says the same (the dark mode's), and the cell's tooltip
    const face = part("edgewise-face"), fill = part("fan-band-fill"), telltale = part("fan-telltale"), unit = part("fan-unit");
    const cover = part("fan-cover"), label = part("fan-name", "span");
    telltale.hidden = true;
    unit.textContent = "Tokens";
    label.textContent = name;
    cover.appendChild(label);
    face.append(part("fan-band"), fill, part("fan-notches"),
        part("fan-arc"), part("fan-major"), part("fan-minor"), part("fan-arc fan-red"), part("fan-major fan-red"), part("fan-minor fan-red"),
        unit, telltale, part("fan-needle"), cover, part("edgewise-glass"));
    el.appendChild(face);
    return { el, fill, telltale };
}
/**
 * T314: a column of one meter holds its vertical meter and its fan meter in one box (display: contents) that carries the needle and
 * the tell-tale (--needle, --telltale) for both; the grid's class fan-meters shows the one or the other in every such column at once
 * (fanMetersFit). The column's name `name` is printed on the fan's cover.
 */
function dualGaugeElement(name) {
    const vertical = gaugeElement(), fan = fanGaugeElement(name);
    const el = document.createElement("div");
    el.className = "meter-dual";
    el.append(vertical.el, fan.el);
    return { el, fill: vertical.fill, telltale: vertical.telltale, fanFill: fan.fill, fanTelltale: fan.telltale };
}
/**
 * T314 (the width decides): the fan meters while the grid's narrowest axis column is at least FAN_ON_PX wide, the vertical meters again
 * under FAN_OFF_PX (between them, as it was: no flicker while the window is resized); on the first measure, FAN_AT_PX. One width for
 * the grid (from the columns the browser laid out), so the five columns never differ. The widths: the longest name on the cover
 * (Long-Term Memory, Memory Embedding) at least about 8 px high, at a window of about 980 px.
 */
const FAN_AT_PX = 117, FAN_ON_PX = 118, FAN_OFF_PX = 115;
let fanMeters = null;
function fanMetersFit() {
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").map(parseFloat).filter((width) => width > 0);
    if (columns.length < 2) return;
    const column = Math.min(...columns.slice(1));
    const next = fanMeters === null ? column >= FAN_AT_PX : fanMeters ? column >= FAN_OFF_PX : column >= FAN_ON_PX;
    if (next === fanMeters) return;
    fanMeters = next;
    grid.classList.toggle("fan-meters", next);
}
if (grid && typeof ResizeObserver === "function") new ResizeObserver(fanMetersFit).observe(grid);
function gaugeElement() {
    const el = document.createElement("div");
    el.className = "edgewise";
    el.setAttribute("aria-hidden", "true"); // the LED meter's label says the same (the dark mode's), and the cell's tooltip
    const face = document.createElement("div");
    face.className = "edgewise-face";
    const band = document.createElement("div");
    band.className = "edgewise-band";
    const fill = document.createElement("div");
    fill.className = "edgewise-band-fill";
    band.appendChild(fill);
    const [scale, glass, needle] = ["edgewise-scale", "edgewise-glass", "edgewise-needle"].map((name) => { const part = document.createElement("div"); part.className = name; return part; });
    face.append(band, scale, glass);
    const telltale = document.createElement("div"); // T289: the second hand at the peak, under the needle
    telltale.className = "edgewise-telltale";
    telltale.hidden = true;
    el.append(face, telltale, needle); // the needle over the face, its tip out past it (style.css)
    return { el, fill, telltale };
}
/**
 * The gauge of `key` (a Character and an axis), made the first time: its needle's value `level` (0 to 1) and its band's
 * `filled` notches of `count` in `colors` (the models' colors, from the bottom). Its element is put in the cell (meterCell).
 * T314: with the column's name `fan`, a column of one meter: the vertical meter and the fan meter (dualGaugeElement).
 */
function edgewiseGauge(key, level, filled, count, colors, fan = "") {
    let gauge = gauges.get(key);
    if (!gauge) {
        gauge = { ...(fan ? dualGaugeElement(fan) : gaugeElement()), pos: 0, vel: 0, target: 0, count, bandShown: "", bandTarget: { key: "0", filled: 0, colors: [] }, telltaleShown: null, telltalePeak: 0 };
        gauges.set(key, gauge);
        placeNeedle(gauge);
    }
    gauge.seen = true;
    gauge.target = Math.max(0, Math.min(1, Number(level) || 0));
    gauge.count = count;
    gauge.bandTarget = { key: `${filled}:${colors.join(",")}`, filled, colors };
    if (gaugeStill()) { Object.assign(gauge, { pos: gauge.target, vel: 0 }); placeNeedle(gauge); showBand(gauge); } else wakeNeedles();
    return gauge.el;
}
/** Before a drawing of the grid: none seen yet. After it: the gauges of Characters and axes no longer shown are let go. */
function gaugesDrawing() { for (const gauge of gauges.values()) gauge.seen = false; }
function gaugesDrawn() { for (const [key, gauge] of gauges) if (!gauge.seen) gauges.delete(key); }

if (typeof setInterval === "function" && typeof document !== "undefined") setInterval(tickBands, CHRONO_TICK_MS);

/**
 * T289 (a chronometric tachometer's tell-tale, in every era): on each meter, a mark of the highest value since it was put back.
 * The meter's value pushes it up when it goes above it; when the value falls it stays. Only in "Most recent" (the meter shows the
 * activity of the moment); in "Tokens today" it shows today's sum, which only grows: no tell-tale. Kept in the page only: a click
 * on the meter puts it back to the value now, a new operational date to 0, and a new page starts at 0. Drawn by era (style.css):
 * the 70s a second hand under the needle (moved at the band's ticks, tickBands), the 80s, the 90s and the millennium the LED segment
 * at the peak; the 2010s and the 2020s mark the peak of each graph (era-kit.js ERA.peakOf, with the keys of their own).
 */
const telltales = new Map(); // a meter's key (a Character and an axis, and its role) -> { level, modelId }
/** A65-01: the operational day the tell-tales are of: its date, and when it began (`startedAt`, the server's dailyTokenWindow). */
const telltaleDay = { date: null, startedAt: null };
// the grid is drawn anew at each poll: the meter or graph (a button) that had the keyboard's focus gets it back in the new drawing
const telltaleButtons = new WeakMap(); // a meter's or a graph's element -> its tell-tale's key
const telltaleFocus = { key: null, meter: null, colors: null };
/** Before a drawing of the grid: the key of the meter or graph that has the focus, or what the button of [Model colors] with it opens. After it: its new element focused. */
function telltaleFocusBefore() { Object.assign(telltaleFocus, { key: telltaleButtons.get(document.activeElement) ?? null, meter: document.activeElement === orderHold ? orderHold : null, colors: colorsOpenedBy(document.activeElement) }); } // T345: or the button that holds the order
function telltaleFocusAfter() {
    const { meter, colors } = telltaleFocus;
    (colors === null ? meter : [...grid.querySelectorAll("button")].find((button) => colorsOpenedBy(button) === colors))?.focus?.({ preventScroll: true });
}
/** What a button of a taste's own place opens [Model colors] at: a model's ID, "" for the list (colorsOpener); null: it is no such button of the grid. */
function colorsOpenedBy(node) {
    return node?.getAttribute?.("aria-controls") === "model-colors-panel" && grid.contains(node) ? node.dataset.modelId ?? "" : null;
}
/** The number of notches (of SEGMENT_COUNT) a meter's level (0 to 1) fills. */
function notchesOf(level) { return Math.max(0, Math.min(SEGMENT_COUNT, Math.round(level * SEGMENT_COUNT))); }
/** The tell-tale of `key` after a value `level` of the model `modelId`: pushed up when the value is above it, else held. */
function pushTelltale(key, level, modelId) {
    const peak = telltales.get(key) ?? { level: 0, modelId: null };
    if (level > peak.level) Object.assign(peak, { level, modelId });
    telltales.set(key, peak);
    return peak;
}
/**
 * The meter's reading with its tell-tale (`null` in "Tokens today"). A69-01: its value is the meter's level of the operational day's
 * calls (ofTelltaleDay): a call that ended before the new date, still fading in the meter, does not bring its peak back; its model is
 * the one of the top lamp those calls alone would light (as before the fix: the meter's own top lamp, which the day before's calls may
 * still light, only without them).
 */
function telltaleReading(key, reading) {
    if (reading.today) return { ...reading, telltale: null };
    const dayRecords = { ...reading.records, recent: reading.records.recent.filter((record) => ofTelltaleDay(record.completedAt)) };
    const day = recordContributions(dayRecords), dayLevel = meterLevel(false, false, day.reduce((sum, item) => sum + item.weight, 0), 0, 0);
    const now = { level: dayLevel, modelId: dayLevel > 0 ? segmentModels(day, notchesOf(dayLevel)).at(-1) ?? day[0]?.modelId ?? null : null };
    const peak = pushTelltale(key, now.level, now.modelId);
    return { ...reading, telltale: { level: peak.level, at: notchesOf(peak.level), modelId: peak.modelId, now } };
}
/** The operational day of the answer (its dailyTokenWindow): a new date puts every tell-tale back to 0. */
function telltalesOfDate(dayWindow) {
    const date = dayWindow?.operationalDate ?? null;
    if (telltaleDay.date !== null && date !== telltaleDay.date) telltales.clear();
    Object.assign(telltaleDay, { date, startedAt: dayWindow?.startedAt ?? null });
}
/**
 * A65-01, A69-01: the one rule of the operational day for the tell-tales of every era (the meters, the 2010s and 2020s graphs, the
 * 2030s ring round the nucleus): a moment `at` (a second's start, a call's end) counts when it is not before the day began. After a new date put
 * the tell-tales back to 0 (telltalesOfDate), what was of the day before, though still drawn, does not bring a peak back.
 */
function ofTelltaleDay(at) { return telltaleDay.startedAt === null || at >= telltaleDay.startedAt; }
/**
 * The values a tell-tale reads of a series `values` of the span `span` (Most recent): every second the graph draws (its 60 seconds),
 * so that no input drawn stands above the tell-tale, also one the server put in a second that an earlier drawing read before it was
 * there (a call's input is drawn at its start: its reported input, which an Embedding call has only once it ended) and the seconds
 * between two drawings far apart (a page in the background); a second of the day before is read as 0 (ofTelltaleDay).
 */
function telltaleSeconds(span, values) {
    const firstSecond = span.endAt - values.length * span.stepMs;
    return values.map((value, index) => (ofTelltaleDay(firstSecond + index * span.stepMs) ? value : 0));
}
/** The LED meter's segment at the tell-tale, when it is above the lit ones (the 80s, the 90s, the millennium). */
function markPeakSegment(meter, reading) {
    const { telltale } = reading;
    if (!telltale || telltale.at <= reading.filled) return;
    const segment = meter.children[telltale.at - 1];
    segment.classList.add("peak");
    if (telltale.modelId) segment.style.setProperty("--peak-color", modelColor(telltale.modelId));
}
/**
 * A meter or a graph that shows a tell-tale made a button that puts it back to the value now `now`: a click, or Enter or Space when
 * it has the focus; it gets the focus back after a drawing of the grid if it had it (telltaleFocusBefore). The eras' meters
 * (holdTelltale) and the 2010s and 2020s graphs (era-kit.js resettable); T290, T303: a 2030s Character (taste-2030s.js), whose
 * `now` (its output speed now) is read at the press.
 */
function telltaleButton(node, key, now) {
    node.setAttribute("role", "button");
    node.tabIndex = 0;
    telltaleButtons.set(node, key);
    if (key === telltaleFocus.key) telltaleFocus.meter = node;
    node.addEventListener("click", () => resetTelltale(key, now));
    node.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault(); // Space: not a scroll of the page
        resetTelltale(key, now);
    });
}
/**
 * The gauge's second hand at the tell-tale (hidden without one, or at 0), and the meter made a button that puts it back while it
 * shows a tell-tale (in "Most recent", above 0: a meter still at 0 is not a stop of the Tab key).
 */
function holdTelltale(meter, key, telltale) {
    const gauge = gauges.get(key), shown = telltale?.level > 0;
    gauge.telltale.hidden = !shown;
    if (gauge.fanTelltale) gauge.fanTelltale.hidden = !shown; // T314: the fan meter's too
    if (!shown) return;
    gauge.telltalePeak = telltale.level;
    if (gauge.telltaleShown === null || gaugeStill()) showTelltale(gauge);
    telltaleButton(meter, key, telltale.now);
}
/**
 * A click on a meter or a graph: its tell-tale back to the value now `now` ({ level, modelId }), with the model of that value (the
 * 90s draws the mark in its color when the value falls later), shown at once (the 70s second hand too, not at the next tick).
 */
function resetTelltale(key, now) {
    telltales.set(key, { level: now.level, modelId: now.modelId });
    const gauge = gauges.get(key);
    if (gauge) gauge.telltaleShown = null; // holdTelltale shows it in this drawing
    gridPressed = null; // a key does it while it is down: the press is done, and its drawing is not kept back
    if (lastState) renderGrid(lastState);
}

/** v0.8.19.228 (meterCell split by its roles): the models' share of a meter in "Tokens today" (by calls when no tokens were reported). */
function todayContributions(day, byCalls) {
    return (day?.models ?? []).map((item) => ({ modelId: item.modelId, weight: byCalls ? (item.calls ?? 0) : item.tokens })).filter((item) => item.weight > 0);
}
/** v0.8.19.228: a meter's level, 0 to 1: today's total on a log scale against the grid's largest, or the live activity. */
function meterLevel(today, byCalls, total, maxToday, maxCalls) {
    if (today) return byCalls ? todayLevel(total, maxCalls) : todayLevel(total, maxToday);
    return total <= 0 ? 0 : 1 - Math.exp(-0.92 * total);
}
/** v0.8.19.228: what a meter shows: its records, today's of its axis, the models' contributions, its level, notches and their models. */
function meterReading(character, axis, state, maxToday, maxCalls) {
    const records = relevantRecords(state, character.id, axis.purposes);
    const today = sortOrder === "tokens";
    const day = character.axesDay?.[axis.id];
    // v0.8.19.15: a meter whose calls reported no tokens (Embedding, Image Generation of a local server or Gemini) is
    // drawn by its calls, against the most calls of such meters
    const byCalls = today && !(day?.total > 0) && day?.calls > 0;
    const contributions = today ? todayContributions(day, byCalls) : recordContributions(records);
    const total = contributions.reduce((sum, item) => sum + item.weight, 0);
    const level = meterLevel(today, byCalls, total, maxToday, maxCalls);
    const filled = notchesOf(level);
    return { records, today, day, contributions, level, filled, colors: segmentModels(contributions, filled) };
}
/** v0.8.19.228: the LED meter (the dark mode's): SEGMENT_COUNT segments, the lit ones in their models' colors. */
function ledMeter(character, axis, reading) {
    const meter = document.createElement("div");
    meter.className = "meter";
    meter.setAttribute("aria-label", `${character.name} ${axisLabel(axis)}`);
    for (let index = 0; index < SEGMENT_COUNT; index++) {
        const segment = document.createElement("div");
        segment.className = "meter-segment";
        if (index < reading.filled) {
            const modelId = reading.colors[index] ?? reading.contributions[0]?.modelId;
            if (modelId) {
                segment.classList.add("on");
                segment.style.setProperty("--segment-color", modelColor(modelId));
            }
        }
        meter.appendChild(segment);
    }
    markPeakSegment(meter, reading); // T289
    return meter;
}
/** v0.8.19.228: one attempt of the latest route: its fallback index and model, in its model's color. */
function routeChip(record, state) {
    const meta = modelMetadata(state, record.modelId);
    const chip = document.createElement("div");
    chip.className = `route-chip status-${record.status}`;
    chip.style.setProperty("--route-color", modelColor(record.modelId));
    chip.title = `${meta.label} | ${meta.provider} | modelId ${record.modelId} | fallbackIndex ${record.fallbackIndex} | ${record.status}`;

    const indexBadge = document.createElement("span");
    indexBadge.className = "route-index";
    indexBadge.textContent = `F${record.fallbackIndex}`;
    indexBadge.title = `fallbackIndex ${record.fallbackIndex}`;

    const modelLabel = document.createElement("span");
    modelLabel.className = "route-model";
    modelLabel.textContent = meta.label;

    chip.append(indexBadge, modelLabel);
    return chip;
}
/** v0.8.19.228: the strip of the latest route under a meter, or null when it has none. */
function routeStrip(character, axis, records, state) {
    const routeAttempts = latestRouteAttempts(records);
    if (routeAttempts.length === 0) return null;
    const route = document.createElement("div");
    route.className = "route-strip";
    route.setAttribute("aria-label", t("grid.latestRoute", { name: character.name, axis: axisLabel(axis) }));
    for (const record of routeAttempts) route.appendChild(routeChip(record, state));
    return route;
}

/**
 * v0.8.19.228 (an axis whose calls use both the Character's main model and its auxModel: its meter in two, the same place,
 * "Main" and "Aux" above them): one half, a meter of the calls of the role's purposes and of today's of that role (the server's
 * axesDay[axis].main / .aux), its LED (dark mode) and its edgewise gauge (light mode), its tooltip.
 */
function roleHalf(character, axis, role, state, maxToday, maxCalls) {
    const purposes = role === "aux" ? axis.auxPurposes : axis.purposes.filter((purpose) => !axis.auxPurposes.includes(purpose));
    const roleAxis = { ...axis, purposes };
    const roleCharacter = { ...character, axesDay: { [axis.id]: character.axesDay?.[axis.id]?.[role] } };
    const key = `${character.id}\u0000${axis.id}\u0000${role}`;
    const reading = telltaleReading(key, meterReading(roleCharacter, roleAxis, state, maxToday, maxCalls));
    const half = document.createElement("div");
    half.className = `meter-half meter-${role}`;
    half.title = reading.today ? todayTooltip(roleCharacter, roleAxis, reading.day) : tooltip(roleCharacter, roleAxis, reading.records, state);
    const label = document.createElement("div");
    label.className = "meter-role";
    label.textContent = role === "aux" ? "Aux" : "Main";
    half.append(label, ledMeter(character, roleAxis, reading));
    half.appendChild(edgewiseGauge(key, reading.level, reading.filled, SEGMENT_COUNT, reading.colors.map(modelColor)));
    holdTelltale(half, key, reading.telltale); // T289: Main and Aux each their own
    return half;
}
/** v0.8.19.228: the cell of an axis in two (Main, Aux): the whole axis's state, tooltip and route as a cell of one meter. */
function splitMeterCell(character, axis, state, maxToday, maxCalls) {
    const records = relevantRecords(state, character.id, axis.purposes);
    const cell = document.createElement("div");
    cell.className = "grid-cell meter-cell split-meter-cell";
    if (records.active.length > 0) cell.classList.add("active");
    if (records.recent.some((record) => record.status !== "completed")) cell.classList.add("error");
    const pair = document.createElement("div");
    pair.className = "meter-pair";
    pair.append(roleHalf(character, axis, "main", state, maxToday, maxCalls), roleHalf(character, axis, "aux", state, maxToday, maxCalls));
    cell.appendChild(pair);
    const route = routeStrip(character, axis, records, state);
    if (route) cell.appendChild(route);
    return cell;
}
/** v0.8.19.228: an axis's cell: in two when its calls use both the main model and the auxModel (its auxPurposes), else one meter. */
function axisCell(character, axis, state, maxToday, maxCalls) {
    const own = CELL_DRAWINGS[look().cell]; // T288: a taste that draws each cell as a graph (the 2010s; era-kit.js CELL_DRAWINGS)
    if (own) return own(character, axis, state);
    return axis.auxPurposes?.length ? splitMeterCell(character, axis, state, maxToday, maxCalls) : meterCell(character, axis, state, maxToday, maxCalls);
}

function meterCell(character, axis, state, maxToday = 0, maxCalls = 0) {
    const key = `${character.id}\u0000${axis.id}`;
    const reading = telltaleReading(key, meterReading(character, axis, state, maxToday, maxCalls));
    const { records } = reading;
    const cell = document.createElement("div");
    cell.className = "grid-cell meter-cell";
    if (records.active.length > 0) cell.classList.add("active");
    if (records.recent.some((record) => record.status !== "completed")) cell.classList.add("error");
    cell.title = reading.today ? todayTooltip(character, axis, reading.day) : tooltip(character, axis, records, state);
    cell.appendChild(ledMeter(character, axis, reading));
    cell.appendChild(edgewiseGauge(key, reading.level, reading.filled, SEGMENT_COUNT, reading.colors.map(modelColor), axisLabel(axis))); // v0.8.19.228: the light mode's (T314: with its fan meter)
    holdTelltale(cell, key, reading.telltale); // T289
    const route = routeStrip(character, axis, records, state);
    if (route) cell.appendChild(route);
    return cell;
}

/** The legend's models, by ID: those of the records shown that have a Character (T225: out of renderLegend, for inkOrder too). */
function legendModelIds(state) {
    const records = [...state.telemetry.active, ...state.telemetry.recent];
    // v0.8.15.125: in "Tokens today", the models of today's tokens too (their colours are in the meters).
    const todayModels = sortOrder === "tokens" ? (state.characters ?? []).flatMap((character) => Object.values(character.axesDay ?? {}).flatMap((day) => day.models.map((item) => item.modelId))) : [];
    return [...new Set([...records
        .filter((record) => record.characterId !== null)
        .map((record) => record.modelId), ...todayModels])]
        .sort((a, b) => a.localeCompare(b));
}
function renderLegend(state) {
    const modelIds = legendModelIds(state);
    inkOrder = inkOrderOf(state, modelIds); // T225
    legend.replaceChildren();
    if (modelIds.length === 0) {
        const empty = document.createElement("span");
        empty.className = "legend-empty";
        empty.textContent = t("legend.empty");
        legend.appendChild(empty);
        return;
    }
    for (const modelId of modelIds) {
        const item = document.createElement("span");
        item.className = "legend-item";
        const swatch = document.createElement("span");
        swatch.className = "legend-swatch";
        swatch.style.setProperty("--model-color", modelColor(modelId));
        const meta = modelMetadata(state, modelId);
        const label = document.createElement("span");
        label.textContent = meta.label;
        item.title = `${meta.label} | ${meta.provider} | ${modelId}`;
        item.append(swatch, label);
        legend.appendChild(item);
    }
}

function characterDailyTotal(character) {
    return Math.max(0, Number(character.inputTokensDay) || 0)
        + Math.max(0, Number(character.outputTokensDay) || 0);
}

function sortedCharactersByDailyTokens(characters) {
    return [...characters].sort((a, b) => characterDailyTotal(b) - characterDailyTotal(a)
        || String(a.id).localeCompare(String(b.id)));
}

/** Latest LLM call start/finish of this Character (server-tracked, plus anything still visible in telemetry). */
function characterLastActivity(character, state) {
    let latest = Number.isFinite(character.lastActivityAt) ? character.lastActivityAt : null;
    const telemetry = state?.telemetry;
    for (const record of [...(telemetry?.active ?? []), ...(telemetry?.recent ?? [])]) {
        if (record.characterId !== character.id) continue;
        for (const at of [record.startedAt, record.completedAt]) {
            if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
        }
    }
    return latest;
}

/**
 * Most recent LLM activity first. Characters without any LLM activity seen yet follow, online (heartbeat) ones first,
 * then by ID. Heartbeat arrival times are not used as the key: they arrive every few seconds for every running
 * Character and would reshuffle idle rows constantly.
 */
function sortedCharactersByRecentActivity(characters, state) {
    const keyed = characters.map((character) => ({ character, at: characterLastActivity(character, state) }));
    return keyed.sort((a, b) => {
        if (a.at !== null || b.at !== null) {
            if (a.at === null) return 1;
            if (b.at === null) return -1;
            if (b.at !== a.at) return b.at - a.at;
        } else {
            const online = Number(b.character.independentCharacter?.online === true) - Number(a.character.independentCharacter?.online === true);
            if (online) return online;
        }
        return String(a.character.id).localeCompare(String(b.character.id));
    }).map((item) => item.character);
}

/** The order that follows the calls: the switch's (most recent, or most tokens today). */
function movingOrder(characters, state) {
    return sortOrder === "recent" ? sortedCharactersByRecentActivity(characters, state) : sortedCharactersByDailyTokens(characters);
}
/** The order the Characters are shown in, in every taste: the switch's, or the one held (T345). */
function sortedCharacters(characters, state) {
    const moving = movingOrder(characters, state);
    return heldOrder === null ? moving : inHeldOrder(moving);
}
/** T345: in the held order; a Character it does not have yet goes to its end, and a Character not shown now keeps its place. */
function inHeldOrder(characters) {
    const added = characters.map((character) => character.id).filter((id) => !heldOrder.includes(id));
    if (added.length) { heldOrder.push(...added); saveHeldOrder(); }
    return [...characters].sort((a, b) => heldOrder.indexOf(a.id) - heldOrder.indexOf(b.id));
}
/**
 * T345: the button that holds the order, one element: in the table's corner \u25BC while the order follows the calls and \u25B2 while it is
 * held; in the 2020s and the 2030s, which have no such corner, a pin right of the first Character's name (in the line their drawing
 * answers), an outline aslant and then upright and filled. It gets the keyboard's focus back after a drawing of the grid.
 */
const PIN_SHAPE = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.8 1.6h6.4L10.2 3.2v3.6l2.4 2.7H3.4l2.4-2.7V3.2zM8 9.5v5"/></svg>';
const orderHold = orderHoldButton();
/**
 * The grid is drawn anew at each poll, its buttons and meters too: not while one of them is pressed (a press that began before a
 * drawing and ends after it would be lost: renderGrid). `gridPressed`: the one pressed now, by the pointer or a key; null: none.
 */
let gridPressed = null;
for (const name of ["pointerdown", "keydown"]) grid.addEventListener?.(name, (event) => { if (!event.button) gridPressed = event.target.closest("button, [role='button']"); }, true);
for (const name of ["pointerup", "pointercancel", "contextmenu", "keyup", "click"]) document.addEventListener?.(name, () => { gridPressed = null; }, true);
// its own focus gone (a key's release goes elsewhere then); another element loses its focus at every press of the mouse, which goes on
document.addEventListener?.("focusout", (event) => { if (event.target === gridPressed) gridPressed = null; }, true);
/** T345: the Character a taste's drawing puts first whatever the order is (the 2030s' large one; null: the order's first stands first). */
let firstShown = null;
function orderHoldButton() {
    const button = document.createElement("button");
    button.className = "order-hold";
    button.type = "button";
    button.setAttribute("aria-label", t("order.label"));
    // in the 2030s it stands on a Character, a button too: what is done here is not done there
    for (const name of ["pointerdown", "keydown"]) button.addEventListener(name, (event) => event.stopPropagation());
    button.addEventListener("click", (event) => { event.stopPropagation(); toggleHeldOrder(); });
    return button;
}
// A press begun on the button and let go beside it is no press of the Character it stands on, to which the browser gives the click
// (event.detail 0: a click by the keyboard, after no press of the pointer).
let pressBeganOnHold = false;
document.addEventListener?.("pointerdown", (event) => { pressBeganOnHold = orderHold.contains(event.target); }, true);
document.addEventListener?.("click", (event) => {
    if (pressBeganOnHold && event.detail !== 0 && !orderHold.contains(event.target)) event.stopPropagation();
    pressBeganOnHold = false;
}, true);
/** The IDs of the Characters as `state` was just drawn (kept at each drawing: an answer can come that is not drawn). */
let drawnOrder = [];
function shownOrder(state) {
    const ids = sortedCharacters(state.characters, state).map((character) => character.id);
    return ids.includes(firstShown) ? [firstShown, ...ids.filter((id) => id !== firstShown)] : ids;
}
function toggleHeldOrder() {
    if (!lastState) return;
    heldOrder = heldOrder === null ? drawnOrder : null;
    saveHeldOrder();
    renderGrid(lastState);
}
/** The button shown in `place` (null: no Character is shown, and so no button), as a triangle or as a pin. */
function showOrderHold(place, pin) {
    if (!place) return;
    if (orderHold.parentNode !== place) place.appendChild(orderHold);
    const held = heldOrder !== null, face = pin ? PIN_SHAPE : (held ? "\u25B2" : "\u25BC");
    if (orderHold.dataset.face !== face) { orderHold.dataset.face = face; if (pin) orderHold.innerHTML = face; else orderHold.textContent = face; }
    orderHold.title = t(held ? "order.release" : "order.hold");
    orderHold.setAttribute("aria-pressed", String(held));
}
/** v0.8.19.228 (renderGrid split by its roles): the corner: "Character", and "Token/day" said once (v0.8.10.22). */
function gridCorner() {
    const corner = document.createElement("div");
    corner.className = "grid-cell axis-header character-heading";
    // v0.8.10.22: "Token/day" is said once here (after a blank line), so the rows only say Input / Output / Total.
    const cornerTitle = document.createElement("div");
    cornerTitle.className = "character-heading-title";
    cornerTitle.textContent = t("grid.character");
    const cornerUnit = document.createElement("div");
    cornerUnit.className = "character-heading-unit";
    cornerUnit.textContent = t("grid.unit");
    corner.append(cornerTitle, cornerUnit);
    showOrderHold(corner, false); // T345
    return corner;
}
/** v0.8.19.228: an axis's header: its name and today's tokens (or calls). */
function axisHeader(axis) {
    const header = document.createElement("div");
    header.className = "grid-cell axis-header";
    const label = document.createElement("div");
    label.className = "axis-label";
    label.textContent = axisLabel(axis);
    const total = document.createElement("div");
    total.className = "axis-token-total";
    total.textContent = t("grid.tokensDay", { value: formatCompactTokens(axis.tokensDay ?? 0) });
    total.title = t("grid.exactTokensDay", { value: exactTokenText(axis.tokensDay ?? 0) });
    // v0.8.19.28 (Token/day was 0 except Conversation though much was used): calls without tokens are said as calls
    if (!(axis.tokensDay > 0) && axis.callsDay > 0) { total.textContent = t("grid.callsDay", { value: String(axis.callsDay) }); total.title = t("grid.callsDayTitle", { value: String(axis.callsDay) }); }
    header.title = axis.purposes.join("\n");
    header.append(label, total);
    return header;
}
/** v0.8.19.228: a Character's tokens of today: Input, Output, Total (no tokens reported: its calls). */
function characterTokenStats(character) {
    const tokenStats = document.createElement("div");
    tokenStats.className = "character-token-stats";
    for (const [labelText, value] of [
        [t("grid.input"), character.inputTokensDay ?? 0],
        [t("grid.output"), character.outputTokensDay ?? 0],
        [t("grid.total"), characterDailyTotal(character)],
    ]) {
        const row = document.createElement("div");
        row.className = "token-stat-row";
        const label = document.createElement("span");
        label.className = "token-stat-label";
        label.textContent = labelText;
        const amount = document.createElement("span");
        amount.className = "token-stat-value";
        amount.textContent = formatCompactTokens(value);
        amount.title = t("grid.exact", { value: exactTokenText(value) });
        // v0.8.19.69 (a drawing model's Character showed 0): no tokens reported, today's calls (as the axis header, v0.8.19.28)
        if (labelText === t("grid.total") && !(value > 0) && character.callsDay > 0) { amount.textContent = t("grid.todayCalls", { value: String(character.callsDay) }); amount.title = t("grid.callsDayTitle", { value: String(character.callsDay) }); }
        row.append(label, amount);
        tokenStats.appendChild(row);
    }
    return tokenStats;
}
/** v0.8.19.228: a Character's cell at the left of its row: its name, its ID (when it has a name), its tokens of today. */
function characterNameCell(character, state) {
    const nameCell = document.createElement("div");
    nameCell.className = "grid-cell character-cell";
    const name = document.createElement("div");
    name.className = "character-name";
    name.textContent = character.name;
    name.title = character.name;
    const id = document.createElement("div");
    id.className = "character-id";
    id.textContent = character.id;
    id.title = character.id;
    // No display name known yet (name falls back to the ID): show the ID once, not twice.
    if (character.name === character.id) id.hidden = true;
    const window = state.monitor.dailyTokenWindow;
    if (window) {
        nameCell.title = `${window.operationalDate} / ${window.timeZone} ${String(window.boundaryHour).padStart(2, "0")}:00-${String(window.boundaryHour - 1).padStart(2, "0")}:59`;
    }
    nameCell.append(name, id, characterTokenStats(character));
    return nameCell;
}

function renderGrid(state) {
    if (gridPressed?.isConnected) { drawnAnswer = ""; return; } // T345: this answer is not drawn: the next one is, the same or not
    firstShown = null;
    const axes = state.monitor.axes;
    telltaleFocusBefore(); // T289
    gaugesDrawing(); // v0.8.19.228
    telltalesOfDate(state.monitor.dailyTokenWindow); // T289, A65-01
    // T288: a taste that draws the meters in a layout of its own (the 2020s tiles, T290: the 2030s lights; era-kit.js GRID_DRAWINGS)
    const own = GRID_DRAWINGS[look().grid];
    if (own) { showOrderHold(own(state), true); drawnOrder = shownOrder(state); gaugesDrawn(); telltaleFocusAfter(); return; } // T345: it answers the line of the first Character's name
    grid.replaceChildren();
    grid.appendChild(gridCorner());
    for (const axis of axes) grid.appendChild(axisHeader(axis));

    const characters = sortedCharacters(state.characters, state);
    const maxToday = sortOrder === "tokens" ? todayMax(state) : 0;
    const maxCalls = sortOrder === "tokens" ? todayMaxCalls(state) : 0; // v0.8.19.15

    for (const character of characters) {
        grid.appendChild(characterNameCell(character, state));
        for (const axis of axes) grid.appendChild(axisCell(character, axis, state, maxToday, maxCalls)); // v0.8.19.228: Main / Aux
    }
    drawnOrder = shownOrder(state); // T345
    gaugesDrawn(); // v0.8.19.228: the gauges no longer shown are let go
    telltaleFocusAfter(); // T289
}

/**
 * v0.8.19.139 (with a picture): the clock as a 7-segment LED. Each digit's seven segments are drawn, the lit ones
 * (style.css .seg-on, with a slight glow) over the unlit ones (.seg-off) as on a real display; the colons are two dots, in ASCII
 * digits whatever the language (a 7-segment display has no other). The time stays readable for screen readers.
 * v0.8.19.148: 12 hours (h:MM:SS, the first digit dark before 10), AM at the upper left and PM at the lower left of
 * the time, the one that holds lit in the digits' color and the other unlit as a segment.
 * v0.8.19.154 (as 80s audio equipment): hours and minutes only (h:MM); the colon blinks every second instead (lit on
 * an even second, unlit as a segment on an odd one), and it is wider (SEG.colon 4 -> 7: the hours and the minutes were hard to
 * tell apart).
 */
const SEVEN_SEGMENT_DIGITS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
/** v0.8.19.148: the lit segments of each character the clock shows: a digit, or a blank (" ", the first digit before 10) with none. */
const SEGMENTS_OF_CHAR = Object.assign({ " ": "" }, SEVEN_SEGMENT_DIGITS);
// v0.8.19.157 (as a monospaced font): the colon's cell is as wide as a digit's (colon = width), its dots in the middle
const SEG = { width: 11, height: 20, thick: 2.2, gap: 0.5, colon: 11, space: 1.5, meridiem: 12.5 }; // v0.8.19.154: colon 7 (was 4); v0.8.19.157: 11
/** v0.8.19.154: a colon lit (":") or unlit (";", the blink's other second). */
const COLONS = { ":": "on", ";": "off" };
function colonShapes(char, x) {
    const dots = `<circle cx="${x + SEG.colon / 2}" cy="6.5" r="1.3"/><circle cx="${x + SEG.colon / 2}" cy="13.5" r="1.3"/>`;
    return { on: "", off: "", [COLONS[char]]: dots };
}
/** Where each segment lies: horizontal or not, from, to (along it), and its line (across it). */
const SEGMENT_PLACES = (() => {
    const left = 1.4, right = SEG.width - 1.4, top = 1.4, middle = SEG.height / 2, bottom = SEG.height - 1.4, g = SEG.gap;
    return {
        a: [true, left + g, right - g, top], b: [false, top + g, middle - g, right], c: [false, middle + g, bottom - g, right],
        d: [true, left + g, right - g, bottom], e: [false, middle + g, bottom - g, left], f: [false, top + g, middle - g, left],
        g: [true, left + g, right - g, middle],
    };
})();
/** One segment, a long hexagon, at x. */
function segmentPolygon([horizontal, from, to, line], x) {
    const h = SEG.thick / 2;
    const along = [[from, line], [from + h, line - h], [to - h, line - h], [to, line], [to - h, line + h], [from + h, line + h]];
    return along.map(([a, b]) => (horizontal ? `${(a + x).toFixed(2)},${b.toFixed(2)}` : `${(b + x).toFixed(2)},${a.toFixed(2)}`)).join(" ");
}
function sevenSegmentDigit(digit, x) {
    const lit = SEGMENTS_OF_CHAR[digit];
    const shapes = (on) => Object.keys(SEGMENT_PLACES).filter((name) => lit.includes(name) === on).map((name) => `<polygon points="${segmentPolygon(SEGMENT_PLACES[name], x)}"/>`).join("");
    return { off: shapes(false), on: shapes(true) };
}
/** The digits and colons of `text` from x: the unlit and the lit shapes, and where they end. */
function sevenSegmentParts(text, x) {
    let off = "", on = "";
    for (const char of text) {
        if (char in COLONS) { const colon = colonShapes(char, x); off += colon.off; on += colon.on; x += SEG.colon + SEG.space; continue; } // v0.8.19.154: lit or unlit
        const digit = sevenSegmentDigit(char, x); // v0.8.19.148: by the character (a blank too)
        off += digit.off; on += digit.on; x += SEG.width + SEG.space;
    }
    return { off, on, x };
}
/** The display: the unlit shapes, and the lit ones with a slight glow, as wide as they reach. */
function sevenSegmentDisplay(off, on, x) {
    const width = (x - SEG.space).toFixed(2);
    return `<svg viewBox="0 0 ${width} ${SEG.height}" aria-hidden="true" focusable="false"><defs><filter id="seven-segment-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.55" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g class="seg-off">${off}</g><g class="seg-on" filter="url(#seven-segment-glow)">${on}</g></svg>`;
}
/** v0.8.19.148: AM above PM at the left, the one of `meridiem` lit in the digits' color, the other unlit. */
function meridiemMarks(meridiem) {
    const mark = (name, y) => `<text class="clock-meridiem" x="0" y="${y}">${name}</text>`;
    const marks = { AM: mark("AM", 8.2), PM: mark("PM", 18.6) };
    return { on: marks[meridiem], off: marks[meridiem === "AM" ? "PM" : "AM"] };
}
/** v0.8.19.148: the clock: AM / PM, then the time. */
function clockSvg(text, meridiem) {
    const marks = meridiemMarks(meridiem), parts = sevenSegmentParts(text, SEG.meridiem);
    return sevenSegmentDisplay(marks.off + parts.off, marks.on + parts.on, parts.x);
}
const two = (value) => String(value).padStart(2, "0");
/** The clock's time, h:MM in 12 hours (v0.8.19.154; h:MM:SS from v0.8.19.148, HH:MM:SS in 24 hours before), a blank before a single hour digit. */
function clockText(time) {
    return `${String((time.getHours() + 11) % 12 + 1).padStart(2, " ")}:${two(time.getMinutes())}`;
}
/** T135: the millennium taste's clock, HH:MM in 24 hours (a flip phone's). */
function clockText24(time) { return `${two(time.getHours())}:${two(time.getMinutes())}`; }
/**
 * v0.8.19.154: the colon blinks. v0.8.19.157 (as the 80s digital clocks, whose colon was driven by the 1 Hz
 * square wave): lit in the first half of every second, unlit in the second half, one cycle a second (0.8.19.154 to 156: lit on an
 * even second, unlit on an odd one, a cycle of two seconds).
 */
function blinking(text, time) { return time.getMilliseconds() >= 500 ? text.replace(":", ";") : text; }
/** v0.8.19.148: AM before noon, PM from noon. */
function meridiemOf(time) { return ["AM", "PM"][Math.floor(time.getHours() / 12)]; }
/**
 * T330: the clock and the times of the page are read in the time zone the server counts the day in (the answer's
 * monitor.dailyTokenWindow.timeZone: the one the chat window's globe sets for all chats); until an answer named one, or when
 * this browser does not know that time zone, in this browser's own.
 */
let pageTimeZone = "", wallFormat = null;
function rememberTimeZone(state) {
    const zone = state.monitor?.dailyTokenWindow?.timeZone;
    if (typeof zone !== "string" || !zone || zone === pageTimeZone) return;
    try {
        wallFormat = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
        pageTimeZone = zone;
    } catch { /* a time zone this browser does not know: the one it reads in stays */ }
}
/** `time` on the wall clock of the page's time zone: what the clock reads of a Date (hours, minutes, weekday, day, month). */
function wallClock(time) {
    if (!pageTimeZone) return time;
    const part = Object.fromEntries(wallFormat.formatToParts(time).map(({ type, value }) => [type, value]));
    return { getHours: () => Number(part.hour), getMinutes: () => Number(part.minute), getMilliseconds: () => time.getMilliseconds(),
        getDay: () => DAY_NAMES.indexOf(part.weekday), getDate: () => Number(part.day), getMonth: () => Number(part.month) - 1 };
}
function showClock(at) {
    const time = wallClock(at);
    if (look().clock === "plain") { showPlainClock(time); return; } // T288: the 2010s and 2020s (T290: and the 2030s)
    if (look().hours === 24) { showPhoneClock(time); return; } // T135: the millennium taste
    const text = clockText(time), meridiem = meridiemOf(time);
    updatedAt.innerHTML = clockSvg(blinking(text, time), meridiem); // v0.8.19.154: the colon blinks
    updatedAt.setAttribute("aria-label", `${text.trim()} ${meridiem}`);
}
/** T135: the flip phone's top band at the right: the time in 24 hours in its pixels, the battery mark after it (led-display.js). */
function showPhoneClock(time) {
    const text = clockText24(time);
    updatedAt.innerHTML = phoneClockSvg(text);
    updatedAt.setAttribute("aria-label", text);
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** T288: the clock of the 2010s and 2020s (T290: and the 2030s): HH:MM in 24 hours in plain digits, and the day (look().dateJoin after the weekday). */
function showPlainClock(time) {
    const text = clockText24(time), date = `${DAY_NAMES[time.getDay()]}${look().dateJoin}${time.getDate()} ${MONTH_NAMES[time.getMonth()]}`;
    updatedAt.innerHTML = `<span class="clock-time">${text}</span><span class="clock-date">${date}</span>`;
    updatedAt.setAttribute("aria-label", text);
}

/**
 * v0.8.19.153 (the clock stopped when the connection was lost; it is a clock running on standby power): it shows
 * the time every second by itself, connected or not (until 0.8.19.152 only the time of each answer, so it stood still while
 * LLM Activity's server did not answer). Its time is the server's (clockOffset), looked at every CLOCK_TICK_MS and drawn when
 * its second changed. v0.8.19.157: drawn when its half second changed (the colon), looked at every 50 ms so that the blink keeps time.
 */
const CLOCK_TICK_MS = 50;
const HALF_SECOND_MS = 500;
let shownHalf = NaN;
function clockTime() { return new Date(Date.now() + clockOffset); }
function tickClock() {
    const time = clockTime(), half = Math.floor(time.getTime() / HALF_SECOND_MS);
    if (document.hidden || half === shownHalf) return;
    shownHalf = half;
    showClock(time);
    followClock(); // v0.8.19.182: the light mode's Connecting blinks with the colon, Connected is written in its time
}
/**
 * v0.8.19.149: the words of the lamp lit: red (the names not all there yet), green. Disconnected when unlit.
 * v0.8.19.160: the word on a 12-digit display beside the clock, in its colors (led-display.js): in the dark mode a 5x7 dot
 * matrix on which "Connecting" runs from right to left. v0.8.23.23.1 (T133): in the light mode four legend lamps (annunciatorSvg; v0.8.23.24:
 * in three rows), the state's lit. The POWER icon's lamp says the same: unlit
 * (black, grey in the light mode: Disconnected), red (Connecting), green (Connected).
 */
const CONNECTION_STATES = ["connecting", "connected"];
const CONNECTION_WORD_KEYS = { disconnected: "status.disconnected", connecting: "status.connecting", connected: "status.connected", stopping: "status.stopping" };
/**
 * v0.8.19.191 (the screen said Disconnected while the rest was still stopping): "Stopping" from the moment everything is asked
 * to shut down (here, or the standby saying stop-all still runs) until it has; the lamp red, the word moving as Connecting's.
 * The POWER icon then only says so (a start asked meanwhile ran start-all in the middle of stop-all).
 */
const MOVING_STATES = new Set(["connecting", "stopping"]);
const POWER_LABEL_KEYS = { disconnected: "power.start", stopping: "status.stopping" };
const STOP_WAIT_MS = 120_000;
let stoppingUntil = 0, standbyStopping = false;
const MARQUEE_STEP_MS = 70;
let connectionState = "connecting", marqueeStep = 0, drawnConnection = "", startingUntil = 0, akaneChatUrl = "";
/**
 * T135 (AI Model Activity no longer follows the light or dark mode of the other screens; taste.js gives each taste its brightness): what
 * each era taste draws. connection: "lamps", the 70s annunciator (T133); "dots", the 80s fluorescent 5x7 dots, the word running while
 * it moves (until T135 the dark mode's); "lcd", the 90s boombox's LCD dots, the word standing, Connecting and Stopping blinking as the
 * lamps; "antenna", the millennium flip phone's antenna and its bars, or the two characters of "kengai" (out of range, in Japanese) when it is not connected. hours: the clock's, 12 (AM / PM) or 24.
 */
const TASTE_LOOKS = {
    "70s": { connection: "lamps", hours: 12 },
    "80s": { connection: "dots", hours: 12 },
    "90s": { connection: "lcd", hours: 12 },
    millennium: { connection: "antenna", hours: 24 },
    // T288: the 2010s (flat, a graph in each cell of the table), the 2020s (dark tiles), T290: the 2030s (each Character a cloud of light):
    // the connection as a word with a dot ("badge", styled by the taste), the clock in plain digits, the models' colors brighter as
    // the taste is darker; cell or grid: the drawing of era-kit.js's tables that draws the cells or the whole grid.
    "2010s": { connection: "badge", hours: 24, clock: "plain", dateJoin: ", ", modelShade: { s: 62, l: 50 }, cell: "graph" },
    "2020s": { connection: "badge", hours: 24, clock: "plain", dateJoin: " ", modelShade: { s: 85, l: 66 }, grid: "tiles" },
    "2030s": { connection: "badge", hours: 24, clock: "plain", dateJoin: " ", modelShade: { s: 95, l: 68 }, grid: "lights" },
};
/** T288: the drawings a taste uses instead of the table's (filled by era-kit.js and the taste's file, loaded after this one). */
const GRID_DRAWINGS = {}, CELL_DRAWINGS = {};
/** The look of the taste shown (data-taste on <html>, taste.js); the file's own, the 70s, for a taste this page does not know. */
function look() { return TASTE_LOOKS[document.documentElement.dataset.taste] ?? TASTE_LOOKS["70s"]; }
function runningDots() { return look().connection === "dots"; }
/**
 * v0.8.19.220: the dark mode's dot matrix (T135: the 80s taste's) says "Connecting to Characters" (a word running through the display
 * may be long; this screen waits for the Characters). The other displays keep "Connecting" (they stand still), and so does what is read out.
 */
function pictureWord(word) { return runningDots() && connectionState === "connecting" ? t("status.connectingDark") : word; }
/** The word runs (the 80s taste's dot matrix, Connecting and Stopping). */
function marqueeRuns() { return MOVING_STATES.has(connectionState) && runningDots(); }
/**
 * v0.8.19.203: the picture of what the display shows now, made once while it stays the same (the mode, the word shown, the
 * marquee's step). It was made again for every answer of the server (every 400 ms) and then found to be the one already shown.
 */
let keptPicture = { key: "", svg: "" };
function connectionSvg(word) {
    const key = pictureKey(word);
    if (keptPicture.key !== key) keptPicture = { key, svg: wordPicture(word) };
    return keptPicture.svg;
}
function pictureKey(word) { const { connection } = look(); return [connection, marqueeRuns() && marqueeStep, CONNECTION_PICTURES[connection].key(word)].join("|"); }
function wordPicture(word) { return CONNECTION_PICTURES[look().connection].draw(word); }
/** T135: each display's drawing of the connection (draw), and what it changes with (key: the same key, the same drawing). */
const CONNECTION_PICTURES = {
    lamps: { key: () => litLamp(), draw: () => annunciatorSvg(lampLegends(), litLamp()) }, // v0.8.23.23.1 (T133): Connecting and Stopping blink
    dots: { key: (word) => word, draw: (word) => dotMatrixSvg(marqueeRuns() ? marqueeColumns(word, marqueeStep) : statusColumns(word)) },
    lcd: { key: (word) => (litLamp() ? word : ""), draw: (word) => dotMatrixSvg(statusColumns(litLamp() ? word : "")) },
    antenna: { key: () => antennaBars(), draw: () => antennaSvg(antennaBars()) },
    badge: { key: (word) => `${connectionState}|${word}`, draw: (word) => `<span class="conn-badge conn-${connectionState}"><span class="conn-dot"></span><span class="conn-word">${word}</span></span>` }, // T288
};
/**
 * T135: the flip phone's bars: 3 connected; while connecting one more every half second (0 to 3, searching), as the lamps blink with
 * the clock's colon; stopping 1, blinking; disconnected none: "kengai", out of range (null).
 */
const ANTENNA_BARS = { connected: () => 3, connecting: (half) => half % 4, stopping: (half) => half % 2, disconnected: () => null };
function antennaBars() { return ANTENNA_BARS[connectionState](Math.floor(clockTime().getTime() / HALF_SECOND_MS)); }
/**
 * v0.8.19.182: Connecting turning Connected. The dark mode sweeps the dots to the left, blinks, spreads them into Connected
 * (led-display.js connectedFrame, drawn every ARRIVAL_TICK_MS). v0.8.23.23.1 (T133): the light mode's lamps only change (0.8.19.182 to
 * 0.8.23.21.6 wrote Connected a letter every half second on the 14-segment LED).
 */
const ARRIVAL_TICK_MS = 30;
let arrival = null;
/** What the change from `from` to Connected shows: the dark mode's dots shown at that moment (the light mode shows no change). */
function arrivalFrom(from) {
    if (from !== "connecting" || !runningDots()) return null;
    return { from: marqueeColumns(t("status.connectingDark"), marqueeStep), started: Date.now() };
}
function arrivalOf(state) { return state === "connected" ? arrivalFrom(connectionState) : null; }
function changeConnection(state) {
    arrival = arrivalOf(state);
    marqueeStep = 0;
}
/** The drawing of the change now, or null once it is over (or the mode changed meanwhile). */
function arrivalSvg(word) {
    if (!runningDots()) return null;
    const frame = connectedFrame(arrival.from, statusColumns(word), Date.now() - arrival.started);
    return frame && dotMatrixSvg(frame);
}
function shownSvg(word) {
    const moving = arrival && arrivalSvg(word);
    if (moving) return moving;
    arrival = null;
    return connectionSvg(word);
}
/**
 * Light: the lamp lit now. Connecting's and Stopping's (v0.8.23.23.1: Stopping blinks too) are unlit in the second half of
 * each second, as the clock's colon.
 */
function litLamp() { return MOVING_STATES.has(connectionState) && clockTime().getMilliseconds() >= HALF_SECOND_MS ? "" : connectionState; }
/** The lamps' words, in the order of the lamps (CONNECTION_WORD_KEYS: Disconnected, Connecting, Connected, Stopping). */
function lampLegends() { return Object.entries(CONNECTION_WORD_KEYS).map(([state, key]) => [state, t(key)]); }
function followClock() { if (!runningDots()) drawConnection(); }
function tickArrival() { if (arrival && !document.hidden) drawConnection(); }
function drawConnection() {
    const word = t(CONNECTION_WORD_KEYS[connectionState]), svg = shownSvg(pictureWord(word));
    // v0.8.19.187: the word is read out even when the picture stays the same (Connected's first frame is as blank as Connecting's
    // second half second: the label stayed "Connecting")
    connectionText.setAttribute("aria-label", word);
    if (svg === drawnConnection) return;
    drawnConnection = svg;
    connectionText.innerHTML = svg;
}
function showConnection(state) {
    if (state !== connectionState) changeConnection(state); // v0.8.19.182: and the change to Connected shown
    connectionState = state;
    const label = t(POWER_LABEL_KEYS[state] ?? "power.quit"); // v0.8.19.191: Stopping
    powerButton.dataset.state = state;
    powerButton.title = label;
    powerButton.setAttribute("aria-label", label);
    drawConnection();
}
/**
 * No answer: Disconnected, or still Connecting while the start the POWER icon asked for is awaited; v0.8.19.191: Stopping while
 * the standby says stop-all still runs, or, before the standby answers, while the shutdown asked here is awaited.
 */
function lostState() {
    if (Date.now() < startingUntil) return "connecting";
    return standbyStopping || (!onStandby && Date.now() < stoppingUntil) ? "stopping" : "disconnected";
}
function showLost() { showConnection(lostState()); }
/** v0.8.19.191: an answer of AI Model Activity: Connecting or Connected, or Stopping when it is about to stop (asked here). */
function answeredState(state) { return Date.now() < stoppingUntil ? "stopping" : CONNECTION_STATES[Number(state.namesSettled === true)]; }
/** Akane Chat's address (/api/state), kept for the POWER icon while this server does not answer. */
function rememberAkaneChat(state) { if (typeof state.akaneChatUrl === "string" && state.akaneChatUrl) akaneChatUrl = state.akaneChatUrl; }
function tickMarquee() {
    if (!marqueeRuns() || document.hidden) return;
    marqueeStep++;
    drawConnection();
}
/** T135: the connection and the clock drawn again when the taste changes (taste.js data-taste; until T135 the light or dark mode). */
function followTaste() {
    if (typeof MutationObserver !== "function") return;
    new MutationObserver(() => { shownHalf = NaN; tickClock(); drawConnection(); redrawTaste(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-taste"] });
}
/** T288: the last answer drawn again in the taste shown (the tastes since the 2010s draw the meters in layouts of their own). */
function redrawTaste() { if (lastState) render(lastState); }
/**
 * v0.8.19.203: an answer of the server is drawn when it says something else than the one drawn, or while something moves (a
 * call is running, or a finished call's bar is still fading). The legend and the whole grid were built again for every answer
 * (every 400 ms) also when nothing had changed for hours; the clock, the lamp and the display are kept up either way.
 */
let drawnAnswer = "";
let metersMoved = false; // the answer before this one had something moving: this one is drawn too (the bar's last, faded state)
const ANSWER_TIMES = new Set(["generatedAt", "receivedAt", "sentAt", "endAt"]); // when the answer or a heartbeat was made: not what is drawn (T288: endAt, the end of the history's steps)
/** What is drawn of an answer: its times left out, and its history (T288) too in a taste that draws no graph of it (the four tastes of the meters). */
function answerKey(state) {
    const drawsHistory = Boolean(look().cell || look().grid);
    return JSON.stringify(state, (key, value) => (ANSWER_TIMES.has(key) || (key === "history" && !drawsHistory) ? undefined : value));
}
function metersMoving(state) {
    const now = state.telemetry.generatedAt || Date.now();
    return state.telemetry.active.length > 0 || state.telemetry.recent.some((record) => record.completedAt !== null && now - record.completedAt <= RECENT_DECAY_MS);
}
function renderAnswer(state) {
    rememberTimeZone(state); // T330
    const key = answerKey(state), moving = metersMoving(state);
    const same = key === drawnAnswer && !moving && !metersMoved;
    drawnAnswer = key;
    metersMoved = moving;
    if (same) keepStatus(state); else render(state);
}
function render(state) {
    chosenColors = state.modelColors && typeof state.modelColors === "object" ? state.modelColors : {}; // v0.8.19.59
    renderLegend(state);
    renderGrid(state);
    renderTimings(state); // T122
    keepStatus(state);
}
/** The answer kept, and what follows every answer: the clock's offset, Akane Chat's address, the lamp and the display. */
function keepStatus(state) {
    lastState = state;
    clockOffset = new Date(state.generatedAt || Date.now()).getTime() - Date.now(); // v0.8.19.153: the clock then keeps time by itself
    showClock(clockTime()); // v0.8.19.139
    rememberAkaneChat(state); // v0.8.19.160: for the POWER icon
    // v0.8.19.148: red, then green once the names are all there; v0.8.19.149: red "Connecting" (the Characters and
    // LLM Activity connecting), green "Connected"; v0.8.19.160: the POWER icon's lamp and the 12-digit display
    showConnection(answeredState(state)); // v0.8.19.191: or Stopping
}

/**
 * v0.8.19.167: /api/state's answer. A 503 of AI Model Activity's standby (standby.ts; everything was shut down) says so: the
 * POWER icon then asks the standby, and it is asked every 5 seconds only (it has nothing new to say).
 */
const STANDBY_POLL_MS = 5000;
let onStandby = false, nextStandbyPoll = 0;
/**
 * T228: the standby took the start (202) and nothing has answered /api/state since: the standby lets its address go at once, so an
 * /api/state that is not answered then keeps the screen on the standby (standbyWhileLost), and POWER pressed again asks the standby.
 */
let standbyStarting = false;
async function stateOf(response) {
    const body = await response.json().catch(() => ({}));
    onStandby = response.status === 503 && body.standby === true;
    if (!onStandby) standbyStarting = false; // an answer that is not the standby's (a standby that answers keeps it: its start may be on its way)
    standbyStopping = stillStopping(body); // v0.8.19.191
    nextStandbyPoll = Date.now() + STANDBY_POLL_MS;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return body;
}
/** T228: an /api/state not answered: the screen is on the standby only while the standby's start is on its way. */
function standbyWhileLost() { return onStandby && standbyStarting; }
/** v0.8.19.191: the standby says stop-all still runs (standby.ts). */
function stillStopping(body) { return onStandby && body.stopping === true; }
function pollDue() { return !polling && !document.hidden && (!onStandby || Date.now() >= nextStandbyPoll); }

async function poll() {
    // v0.8.15.149 (O148-02 of the efficiency review of v0.8.15.148): nothing is fetched or drawn while the page is not
    // shown; it is fetched at once when it is shown again.
    if (!pollDue()) return;
    polling = true;
    try {
        const response = await fetch(`/api/state?recent=${RECENT_LIMIT}`, { cache: "no-store" }).catch((error) => { onStandby = standbyWhileLost(); throw error; });
        const state = await stateOf(response);
        // v0.8.15.150 (O149-02): an answer that came after the page was hidden is not drawn (it is fetched again when shown).
        if (!document.hidden) renderAnswer(state);
    } catch (error) {
        drawnAnswer = ""; // what comes after a lost answer is drawn
        showLost(); // v0.8.19.160
        if (!lastState) {
            grid.textContent = error instanceof Error ? error.message : String(error);
        }
    } finally {
        polling = false;
    }
}

if (sortToggle) {
    sortToggle.checked = sortOrder === "recent";
    sortToggle.addEventListener("change", () => {
        sortOrder = sortToggle.checked ? "recent" : "tokens";
        saveSortOrder(sortOrder);
        if (lastState) { renderLegend(lastState); renderGrid(lastState); renderTimings(lastState); } // T225: the shades follow the legend
    });
}

// v0.8.19.59: [Model colors] opens the list of the models seen (this screen's, today's and those with a color),
// each with a color picker and [Default]. It is drawn when opened and after a change, not at each poll (a picker stays open).
const colorsButton = document.getElementById("model-colors-button");
const colorsPanel = document.getElementById("model-colors-panel");
const colorsList = document.getElementById("model-colors-list");
const colorsError = document.getElementById("model-colors-error");
function knownModelIds(state) {
    const ids = new Set([...Object.keys(chosenColors), ...answeredModelIds(state ?? {})]);
    return [...ids].filter(Boolean).sort(byModelLabel(state ?? {}));
}
/** The models the answer names: its list of models, the records shown and today's tokens of each Character (T54: out of knownModelIds). */
function answeredModelIds(state) {
    const listed = (state.models ?? []).map((model) => model.id);
    const recorded = [...(state.telemetry?.active ?? []), ...(state.telemetry?.recent ?? [])].map((record) => record.modelId);
    const today = (state.characters ?? []).flatMap((character) => Object.values(character.axesDay ?? {}).flatMap((day) => (day.models ?? []).map((item) => item.modelId)));
    return [...listed, ...recorded, ...today];
}
/** The order of [Model colors]: by the models' names, then by ID (T54: out of knownModelIds). */
function byModelLabel(state) {
    return (a, b) => modelMetadata(state, a).label.localeCompare(modelMetadata(state, b).label) || a.localeCompare(b);
}
// v0.8.19.232 (how a chosen color was settled could not be told: the browser's color window has no OK, and the color was kept only
// when that window closed): the color is shown and kept as it is picked (COLOR_KEEP_DELAY_MS after the last move); the list is drawn
// again only when the color window closes ("change"), so a window still open is not taken away (the callers draw it)
const COLOR_KEEP_DELAY_MS = 300;
let colorKeepTimer = null;
async function chooseColor(modelId, color) {
    colorsError.hidden = true;
    try {
        const response = await fetch("/api/model-colors", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelId, color }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
        chosenColors = body.modelColors ?? {};
        if (lastState) { lastState.modelColors = chosenColors; renderLegend(lastState); renderGrid(lastState); }
    } catch (error) {
        colorsError.textContent = `The color could not be kept: ${error instanceof Error ? error.message : String(error)}`;
        colorsError.hidden = false;
    }
}
function renderColorList() {
    colorsList.replaceChildren();
    const ids = knownModelIds(lastState);
    if (ids.length === 0) {
        const empty = document.createElement("span");
        empty.className = "legend-empty";
        empty.textContent = t("legend.empty");
        colorsList.appendChild(empty);
        return;
    }
    for (const modelId of ids) colorsList.appendChild(colorRow(modelId)); // v0.8.19.232: colorRow
}
/** A model's row in [Model colors]: its swatch, name, color picker and [Default] (v0.8.19.232: out of renderColorList). */
function colorRow(modelId) {
    const meta = modelMetadata(lastState ?? {}, modelId);
    const row = document.createElement("label");
    row.className = "model-color-row";
    row.dataset.modelId = modelId; // T298: showModelColor opens the list at this row
    row.title = `${meta.label} | ${meta.provider} | ${modelId}`;
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.setProperty("--model-color", pickedColor(modelId)); // T225: the color it chooses, in the 90s too
    const name = document.createElement("span");
    name.className = "model-color-name";
    name.textContent = meta.label;
    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = chosenColors[modelId] ?? idColorHex(modelId);
    picker.setAttribute("aria-label", `Color of ${meta.label}`);
    picker.addEventListener("input", () => { // v0.8.19.232: shown and kept as it is picked
        swatch.style.setProperty("--model-color", picker.value);
        clearTimeout(colorKeepTimer);
        colorKeepTimer = setTimeout(() => { void chooseColor(modelId, picker.value).then(() => { reset.disabled = !Object.hasOwn(chosenColors, modelId); }); }, COLOR_KEEP_DELAY_MS);
    });
    picker.addEventListener("change", () => { clearTimeout(colorKeepTimer); void chooseColor(modelId, picker.value).then(renderColorList); });
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "small-button";
    reset.textContent = "Default";
    reset.disabled = !Object.hasOwn(chosenColors, modelId);
    reset.addEventListener("click", (event) => { event.preventDefault(); clearTimeout(colorKeepTimer); void chooseColor(modelId, null).then(renderColorList); });
    row.append(swatch, name, picker, reset);
    return row;
}
function showColorPanel(open) {
    colorsPanel.hidden = !open;
    for (const opener of document.querySelectorAll("[aria-controls='model-colors-panel'][aria-expanded]")) opener.setAttribute("aria-expanded", open ? "true" : "false"); // T298: the tastes' own too
    if (open) { colorsError.hidden = true; renderColorList(); }
}
// T298 (the 2020s showed no way to change a model's color): the tastes that do not show the legend panel (2020s,
// 2030s) open the same list from their own places, with these: [Model colors] in the taste's own look, and a model's name as a
// button that opens the list at that model's picker
/** [Model colors] for a taste's own place: the legend's button, its words and what it does. */
function colorsOpener(className) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = colorsButton.textContent;
    button.title = colorsButton.title;
    button.setAttribute("aria-controls", "model-colors-panel");
    button.setAttribute("aria-expanded", colorsPanel.hidden ? "false" : "true");
    button.addEventListener("click", toggleColorPanel);
    return button;
}
/** A model's name as a button: it opens [Model colors] at the model's picker. */
function modelColorButton(className, modelId) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.modelId = modelId;
    button.title = `Choose the color of ${modelId}`;
    button.setAttribute("aria-controls", "model-colors-panel");
    button.addEventListener("click", () => showModelColor(modelId));
    return button;
}
/** Every opener of [Model colors] (the legend's, colorsOpener's): open the list in sight, or close it. */
function toggleColorPanel() {
    if (colorsPanel.hidden) showModelColor(null); else showColorPanel(false);
}
/** The list opened (or kept open) in sight, with the focus in it: at a model's row and its picker when a model is given, else the
 * first model's picker ([Close] with no model). T298 review: the 2030s opener is below the Characters, far under the list near
 * the top of the page, so the list opened out of the window and nothing seemed to happen; so here, for every opener and taste.
 * Scrolled smoothly unless the person asks for less motion (gaugeStill: prefers-reduced-motion). */
function showModelColor(modelId) {
    if (colorsPanel.hidden) showColorPanel(true);
    const row = modelId === null ? null : [...colorsList.querySelectorAll(".model-color-row")].find((item) => item.dataset.modelId === modelId);
    (row ?? colorsPanel).scrollIntoView({ block: "nearest", behavior: gaugeStill() ? "auto" : "smooth" });
    ((row ?? colorsList).querySelector("input[type='color']") ?? document.getElementById("model-colors-close"))?.focus({ preventScroll: true });
}
colorsButton?.addEventListener("click", toggleColorPanel);
document.getElementById("model-colors-close")?.addEventListener("click", () => showColorPanel(false));

void poll();
setInterval(() => { void poll(); }, POLL_INTERVAL_MS);
tickClock(); setInterval(tickClock, CLOCK_TICK_MS); // v0.8.19.153: the clock on standby power
showConnection(connectionState); followTaste(); setInterval(tickMarquee, MARQUEE_STEP_MS); // v0.8.19.160
setInterval(tickArrival, ARRIVAL_TICK_MS); // v0.8.19.182: the dark mode's sweep to Connected
document.addEventListener?.("visibilitychange", () => { if (!document.hidden) void poll(); });

/**
 * v0.8.19.193 (the header went to two rows with room to spare): the narrow layout (style.css .topbar.narrow) only when the
 * title, the switch with Monthly usage, and the POWER button with the panel do not fit one row: laid out in one row, a part
 * that wrapped starts below the title. Measured again when the header or its parts change size (ResizeObserver, at the next
 * frame; no timer), so fonts and the month list are counted as they are.
 */
const topbar = document.querySelector(".topbar");
function fitHeader() {
    topbar.classList.remove("narrow", "stacked");
    const titleBox = topbar.querySelector(".topbar-left > div"), title = titleBox.getBoundingClientRect();
    const wrapped = [".header-controls", ".status-area"].some((selector) => topbar.querySelector(selector).getBoundingClientRect().top >= title.bottom);
    topbar.classList.toggle("narrow", wrapped);
    // T298: the status area under the title when, beside it, the title's words run out of the room left to them
    topbar.classList.toggle("stacked", wrapped && titleBox.scrollWidth > titleBox.clientWidth + 1);
}
let headerFitAsked = false;
function askFitHeader() {
    if (headerFitAsked) return;
    headerFitAsked = true;
    requestAnimationFrame(() => { headerFitAsked = false; fitHeader(); });
}
if (topbar && typeof ResizeObserver === "function") {
    const watch = new ResizeObserver(askFitHeader);
    for (const part of [topbar, topbar.querySelector(".header-controls"), topbar.querySelector(".status-area")]) watch.observe(part);
}

// v0.8.15.123 (totals per month, downloadable as a CSV file): the months of the call
// log (newest first; this month even before its first call), and the chosen month's usage as a CSV file.
const usageMonth = document.getElementById("usage-month");
const usageDownload = document.getElementById("usage-download");
function setUsageLink() {
    const month = usageMonth.value;
    usageDownload.setAttribute("aria-disabled", month ? "false" : "true");
    usageDownload.href = month ? `/api/usage.csv?month=${encodeURIComponent(month)}` : "/api/usage.csv";
}
// v0.8.15.124 (of the memory review of v0.8.15.123): one request at a time, given up after 10 s, so requests never pile up.
let loadingUsageMonths = false;
// v0.8.19.203: not on standby (the standby has no months to give; it was asked every minute and answered 404)
function monthsWanted() { return !document.hidden && !onStandby; }
function loadUsageMonthsShown() { if (monthsWanted()) void loadUsageMonths(); }
async function loadUsageMonths() {
    if (loadingUsageMonths) return;
    loadingUsageMonths = true;
    try {
        const response = await fetch("/api/usage/months", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { current, months } = await response.json();
        const list = [...new Set([current, ...months])].filter(Boolean).sort().reverse();
        const chosen = usageMonth.value || current;
        usageMonth.replaceChildren(...list.map((month) => { const option = document.createElement("option"); option.value = month; option.textContent = month; return option; }));
        usageMonth.value = list.includes(chosen) ? chosen : list[0] ?? "";
    } catch { /* the list stays as it was; the next try may work */ }
    finally { loadingUsageMonths = false; }
    setUsageLink();
}
if (usageMonth && usageDownload) {
    usageMonth.addEventListener("change", setUsageLink);
    void loadUsageMonths();
    // v0.8.19.164: not while the page is hidden (a phone's battery); asked again when it is shown
    setInterval(loadUsageMonthsShown, 60_000);
    document.addEventListener?.("visibilitychange", loadUsageMonthsShown);
}

// v0.8.19.160 (× and the lamp made one POWER icon, the lamp's color in its see-through glyph — black (grey in the light
// mode), red, green; unlit, it starts the servers of AI Model Activity, the chat and Settings if it can; lit, it does what the
// burger menu's POWER does): in Akane Chat's chat screen (?embedded=1: the pane) the chat screen's own Quit dialog opens
// (llm-pane.js, "yaori-llm-activity-power"); in a tab of its own, the same choices here, asked of Akane Chat (its address from
// /api/state). Unlit, Akane Chat is asked to start AI Model Activity and Heaven's Door (Settings). v0.8.19.167: after everything
// was shut down, AI Model Activity's standby answers on this address and is asked instead: it starts everything (start-all, AI
// Model Activity and Settings; no BANned Character). Until 0.8.19.159 × closed this view only.
const embedded = (() => { try { return window.parent !== window && new URLSearchParams(location.search).has("embedded"); } catch { return false; } })();
const powerDialog = document.getElementById("power-dialog");
const powerNotice = document.getElementById("power-notice");
const START_WAIT_MS = 30_000;
const STARTED_BY_POWER = ["llmActivity", "heavensDoor"];
function showNotice(text) {
    document.getElementById("power-notice-message").textContent = text;
    powerNotice.showModal();
}
/** A POST to Akane Chat; its error's words when it answers with one. A TypeError: it did not answer. */
async function askAkaneChat(pathname) {
    if (!akaneChatUrl) throw new TypeError("Akane Chat's address is not known");
    const response = await fetch(`${akaneChatUrl}${pathname}`, { method: "POST", cache: "no-store" });
    if (response.ok) return;
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${response.status}`);
}
/**
 * v0.8.19.167: the standby on this page's own address is asked to start everything (standby.ts). T228: the screen stays on the
 * standby until /api/state answers otherwise (stateOf), so that a POWER pressed again while nothing answers, or after the
 * standby took the address again because the start failed, asks the standby again, not Akane Chat (also while /api/state is not
 * answered: standbyWhileLost); it is asked at once.
 */
async function askStandby() {
    const response = await fetch("/api/power/start", { method: "POST", cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    standbyStarting = true;
    nextStandbyPoll = 0;
}
function startRequests() {
    return onStandby ? askStandby() : Promise.all(STARTED_BY_POWER.map((id) => askAkaneChat(`/api/admin/services/${id}/start`)));
}
const powerFailure = (error) => (error instanceof TypeError ? t("power.noChat") : t("power.failed", { message: error.message }));
async function powerOn() {
    startingUntil = Date.now() + START_WAIT_MS;
    stoppingUntil = 0;
    showConnection("connecting");
    try {
        await startRequests();
        void poll();
    } catch (error) {
        startingUntil = 0;
        showConnection("disconnected");
        showNotice(powerFailure(error));
    }
}
function powerOff() {
    if (embedded) { window.parent.postMessage({ type: "yaori-llm-activity-power" }, "*"); return; }
    document.getElementById("power-dialog-message").hidden = true;
    for (const button of powerDialog.querySelectorAll("button")) button.disabled = false;
    powerDialog.showModal();
}
/**
 * After Akane Chat took the request: everything is stopping, or the chat only. v0.8.19.167: this screen stays either way (until
 * 0.8.19.166 it was replaced by a "shutting down" screen); with everything stopped its POWER icon, unlit, starts it again.
 */
function quitting(scope) { showNotice(t(scope === "chat" ? "power.chatQuitting" : "power.allStays")); }
async function quit(scope) {
    const buttons = [...powerDialog.querySelectorAll("button")];
    for (const button of buttons) button.disabled = true;
    try {
        await askAkaneChat(scope === "chat" ? "/api/admin/shutdown" : "/api/admin/shutdown-all");
        stoppingFor(scope); // v0.8.19.191
        powerDialog.close();
        quitting(scope);
    } catch (error) {
        const message = document.getElementById("power-dialog-message");
        message.textContent = powerFailure(error);
        message.hidden = false;
        for (const button of buttons) button.disabled = false;
    }
}
/** v0.8.19.191: everything shutting down (asked here): Stopping until the standby has taken the address and says it is done. */
function stoppingFor(scope) {
    stoppingUntil = scope === "chat" ? 0 : Date.now() + STOP_WAIT_MS;
    showConnection(answeredState(lastState ?? {}));
}
/** Unlit: start; lit: the Quit choices; v0.8.19.191: while stopping, only says so (a start then would run in the middle of stop-all). */
function pressPower() {
    if (connectionState === "stopping") { showNotice(t("power.stillStopping")); return; }
    if (connectionState === "disconnected") void powerOn(); else powerOff();
}
powerButton.addEventListener("click", pressPower);
for (const button of document.querySelectorAll("[data-power-scope]")) button.addEventListener("click", () => { void quit(button.dataset.powerScope); });
document.getElementById("power-cancel")?.addEventListener("click", () => powerDialog.close());
document.getElementById("power-notice-ok")?.addEventListener("click", () => powerNotice.close());

// T122: Reply timing. Each reply a row (its time, the Character, the chat, its AI calls with their tokens, the total) that
// opens to its steps and the calls of AI models in it (purpose, model, IN and OUT tokens), each a bar on the reply's time line
// with its seconds. The rows that were open stay open; the newest opens by itself once. The rows are made again only when
// the timings, the names or the colors change: the page draws every 400 ms while a call runs, and rows made again under the
// pointer lost the click that opens them (0.8.23.10.1: only the closed rows were ever seen).
const timingsList = document.getElementById("reply-timings");
const openTimings = new Set();
let seenTimings = new Set();
let drawnTimings = "";
/** T229: the bars of the AI calls drawn, with their models: their colors follow the 90s shades' order without the rows made again. */
let timingBars = [];
for (const [id, key] of [["timing-note", "timing.note"], ["timing-empty", "timing.empty"]]) { const element = document.getElementById(id); if (element) element.textContent = t(key); }
function seconds(ms) { return `${(ms / 1000).toFixed(1)} s`; }
/** T288: who replied, and where (the reply's row; the 2020s taste's Now). */
function replyPlace(timing, name) { return `${name} → ${timing.spokeIn ?? timing.chatId}`; }
/** A call's tokens; "—" for a number its AI service did not report. T73: and, when the server told it, the input it did not read again. */
function tokensText(call) {
    const count = (value) => (value === null ? "—" : exactTokenText(value));
    const values = { input: count(call.inputTokens), output: count(call.outputTokens) };
    return call.reusedInputTokens === null ? t("timing.tokens", values) : t("timing.tokensReused", { ...values, reused: count(call.reusedInputTokens) });
}
/** The reply's AI calls and their tokens together, for its row: "—" when no call reported the number, the reported sum
 * followed by " + —" when some calls did not (an unreported number is not counted as 0). */
function callsText(timing) {
    const total = (key) => {
        const reported = timing.calls.filter((call) => call[key] !== null);
        if (!reported.length) return "—";
        const sum = exactTokenText(reported.reduce((count, call) => count + call[key], 0));
        return reported.length < timing.calls.length ? `${sum} + —` : sum;
    };
    const values = { count: timing.calls.length, input: total("inputTokens"), output: total("outputTokens") };
    return t(timing.calls.length === 1 ? "timing.oneCall" : "timing.calls", values);
}
function timingRow(rows, label, part, totalMs, call) {
    const name = document.createElement("span");
    name.className = call ? "timing-label is-call" : "timing-label";
    name.textContent = label;
    name.title = label;
    const track = document.createElement("span");
    track.className = "timing-track";
    const bar = document.createElement("span");
    bar.className = `timing-bar${call ? " is-call" : ""}${part.failed || (call && part.status !== "completed") ? " is-failed" : ""}`; // T225: is-call
    bar.style.setProperty("--bar-start", String(totalMs > 0 ? part.startMs / totalMs : 0));
    bar.style.setProperty("--bar-width", String(totalMs > 0 ? part.durationMs / totalMs : 0));
    if (call) { const color = modelColor(call.modelId); bar.style.setProperty("--bar-color", color); timingBars.push({ bar, modelId: call.modelId, color }); } // T229
    bar.title = t("timing.bar", { label, seconds: seconds(part.durationMs), start: seconds(part.startMs) });
    track.append(bar);
    const value = document.createElement("span");
    value.className = "timing-seconds";
    value.textContent = seconds(part.durationMs);
    const tokens = document.createElement("span");
    tokens.className = "timing-tokens";
    tokens.textContent = call ? tokensText(call) : "";
    rows.append(name, track, value, tokens);
}
function timingEntry(timing, names) {
    const details = document.createElement("details");
    details.className = "reply-timing";
    details.open = openTimings.has(timing.timingId);
    details.addEventListener("toggle", () => { if (details.open) openTimings.add(timing.timingId); else openTimings.delete(timing.timingId); });
    const summary = document.createElement("summary");
    const when = document.createElement("span");
    when.textContent = new Date(timing.startedAt).toLocaleTimeString("en-GB", pageTimeZone ? { timeZone: pageTimeZone } : undefined); // T330
    const who = document.createElement("span");
    who.textContent = replyPlace(timing, names.get(timing.characterId) ?? timing.characterId);
    const total = document.createElement("span");
    total.className = "timing-total";
    total.textContent = t("timing.total", { value: seconds(timing.totalMs) });
    const calls = document.createElement("span");
    calls.className = "timing-calls";
    calls.textContent = callsText(timing);
    summary.append(when, who, calls, total);
    const rows = document.createElement("div");
    rows.className = "timing-rows";
    const parts = [...timing.steps.map((step) => ({ step })), ...timing.calls.map((call) => ({ call }))]
        .sort((a, b) => (a.step ?? a.call).startMs - (b.step ?? b.call).startMs);
    for (const { step, call } of parts) {
        if (step) timingRow(rows, step.name, step, timing.totalMs, null);
        else timingRow(rows, t("timing.call", { purpose: call.purpose, model: call.modelId }), call, timing.totalMs, call);
    }
    details.append(summary, rows);
    return details;
}
function renderTimings(state) {
    if (!timingsList) return;
    const timings = state.replyTimings;
    if (!timings?.length) return; // none yet: "No reply timed yet." stays
    const names = new Map(state.characters.map((character) => [character.id, character.name]));
    // T229: not the order of the 90s shades (inkOrder): a model coming or going in the legend changed it, and the rows were made
    // again under the pointer; the bars' colors follow it where they are (recolorTimings)
    const key = JSON.stringify([timings.map((timing) => timing.timingId), [...names], chosenColors]);
    if (key === drawnTimings) { recolorTimings(); return; }
    drawnTimings = key;
    timingBars = [];
    if (!seenTimings.has(timings[0].timingId)) openTimings.add(timings[0].timingId);
    seenTimings = new Set(timings.map((timing) => timing.timingId));
    timingsList.replaceChildren(...timings.map((timing) => timingEntry(timing, names)));
}
/** T229: each AI call's bar takes its model's color as it is now (only the 90s shades change with inkOrder); one that is the same is left. */
function recolorTimings() {
    for (const drawn of timingBars) {
        const color = modelColor(drawn.modelId);
        if (color !== drawn.color) { drawn.bar.style.setProperty("--bar-color", color); drawn.color = color; }
    }
}

// T293: Reply timing's height, chosen with the line above it (index.html #timing-divider): dragged with a mouse, a finger or a pen,
// or its keys (Up and Down a step, Home folded to its heading, End the highest). Reply timing goes from its heading line alone to
// the height that leaves the Characters CHARACTERS_MIN_HEIGHT; a double click or a double tap on the line gives back its own height
// (its content, up to 38% of the window: style.css). The height chosen is kept in this browser, as the row order is.
const TIMING_HEIGHT_STORAGE_KEY = "llm-activity.reply-timing-height";
const CHARACTERS_MIN_HEIGHT = 120; // the column headings and the top of one Character's row, in every taste
const TIMING_KEY_STEP = 24;
const DOUBLE_TAP_MS = 400;
const timingDivider = document.getElementById("timing-divider");
let pageShell = null, charactersPanel = null, timingPanel = null; // the line's page, and the panels above and below it
/** The height kept: null when none was chosen (or this browser keeps nothing); a kept value that is not a whole number of pixels is
 * said in the console and not used, and stays as it is until a height is chosen again. */
function storedTimingHeight() {
    let text;
    try { text = localStorage.getItem(TIMING_HEIGHT_STORAGE_KEY); } catch { return null; } // storage turned off: nothing can be kept
    if (text === null) return null;
    if (!/^[1-9][0-9]*$/u.test(text)) { console.error(`[ReplyTiming] the kept height of Reply timing (${TIMING_HEIGHT_STORAGE_KEY} = ${JSON.stringify(text)}) cannot be read: not used`); return null; }
    return Number(text);
}
function keepTimingHeight(height) {
    try { if (height === null) localStorage.removeItem(TIMING_HEIGHT_STORAGE_KEY); else localStorage.setItem(TIMING_HEIGHT_STORAGE_KEY, String(height)); } catch { /* not kept; the line still works */ }
}
let timingHeight = null; // null: Reply timing's own height
/** From the heading line alone (the panel's padding and borders around its heading) to what leaves the Characters their least. */
function timingBounds() {
    const box = getComputedStyle(timingPanel), px = (name) => parseFloat(box[name]) || 0;
    const min = Math.ceil(timingPanel.querySelector(".timing-head").getBoundingClientRect().height + px("paddingTop") + px("paddingBottom") + px("borderTopWidth") + px("borderBottomWidth"));
    // the room of the two panels: from the Characters' top to the page's last line, less the space the line takes between them
    const shell = pageShell.getBoundingClientRect(), characters = charactersPanel.getBoundingClientRect();
    const room = shell.bottom - parseFloat(getComputedStyle(pageShell).paddingBottom) - characters.top - (timingPanel.getBoundingClientRect().top - characters.bottom);
    return { min, max: Math.max(min, Math.floor(room - CHARACTERS_MIN_HEIGHT)) };
}
/** A67-01: whether Reply timing is folded to its heading, and where its rows were scrolled when it was folded. */
const timingFold = { folded: false, scrollTop: 0 };
/** Reply timing's height, its folding and the line's values: the one place that sets them (a choice, a drag, the window's size). */
function layoutTiming() {
    const { min, max } = timingBounds(), height = timingHeight === null ? null : Math.min(max, Math.max(min, timingHeight));
    pageShell.classList.toggle("timing-sized", height !== null);
    if (height !== null) pageShell.style.setProperty("--timing-height", `${height}px`);
    foldTiming(height !== null && height <= min);
    timingDivider.setAttribute("aria-valuemin", String(min));
    timingDivider.setAttribute("aria-valuemax", String(max));
    timingDivider.setAttribute("aria-valuenow", String(Math.round(timingPanel.getBoundingClientRect().height))); // as it is drawn
}
/** Folded (style.css .timing-folded): the rows clipped at their top (a clipped box does not scroll), where they were kept first;
 * opened again: back where they were. */
function foldTiming(folded) {
    if (folded === timingFold.folded) return;
    if (folded) timingFold.scrollTop = timingsList.scrollTop;
    timingFold.folded = folded;
    pageShell.classList.toggle("timing-folded", folded);
    if (!folded) timingsList.scrollTop = timingFold.scrollTop;
}
/** A height chosen: within the bounds of now, and shown (kept by the key that chose it, or at the end of the drag: once). */
function chooseTimingHeight(height) {
    const { min, max } = timingBounds();
    timingHeight = Math.round(Math.min(max, Math.max(min, height)));
    layoutTiming();
}
function resetTimingHeight() { timingHeight = null; keepTimingHeight(null); layoutTiming(); }
let timingDrag = null, lastTimingTap = 0;
function startTimingDrag(event) {
    timingDrag = { y: event.clientY, height: timingPanel.getBoundingClientRect().height, moved: false };
    timingDivider.setPointerCapture?.(event.pointerId);
    timingDivider.classList.add("dragging");
    event.preventDefault();
}
function moveTimingDrag(event) {
    if (!timingDrag) return;
    if (Math.abs(event.clientY - timingDrag.y) > 3) timingDrag.moved = true;
    if (timingDrag.moved) chooseTimingHeight(timingDrag.height - (event.clientY - timingDrag.y)); // the line up: Reply timing higher
}
function endTimingDrag(event) {
    if (!timingDrag) return;
    const { moved } = timingDrag, tapped = !moved && event.type === "pointerup";
    timingDrag = null;
    timingDivider.classList.remove("dragging");
    if (moved) keepTimingHeight(timingHeight);
    if (!tapped) { lastTimingTap = 0; return; }
    if (event.timeStamp - lastTimingTap < DOUBLE_TAP_MS) { lastTimingTap = 0; resetTimingHeight(); } else lastTimingTap = event.timeStamp;
}
function timingKey(event) {
    const { min, max } = timingBounds(), now = timingPanel.getBoundingClientRect().height;
    const height = { ArrowUp: now + TIMING_KEY_STEP, ArrowDown: now - TIMING_KEY_STEP, Home: min, End: max }[event.key];
    if (height === undefined) return;
    event.preventDefault();
    chooseTimingHeight(height);
    keepTimingHeight(timingHeight);
}
/** The line's handlers, and its first layout (as fitHeader, where the browser measures sizes). */
function installTimingDivider() {
    pageShell = document.querySelector(".page-shell"); charactersPanel = document.querySelector(".equalizer-panel"); timingPanel = document.getElementById("timing-panel");
    timingHeight = storedTimingHeight();
    timingDivider.addEventListener("pointerdown", startTimingDrag);
    timingDivider.addEventListener("pointermove", moveTimingDrag);
    timingDivider.addEventListener("pointerup", endTimingDrag);
    timingDivider.addEventListener("pointercancel", endTimingDrag);
    timingDivider.addEventListener("keydown", timingKey);
    // the window's size changes the room (the page is the window's height); Reply timing's own height follows its rows
    const watch = new ResizeObserver(layoutTiming);
    watch.observe(pageShell); watch.observe(timingPanel);
    layoutTiming();
}
if (timingDivider && typeof ResizeObserver === "function") installTimingDivider();
