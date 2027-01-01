// v0.8.19.50 (in the cloud AI model pull-downs, the price for pay-as-you-go and the limit for a flat rate): the name of a model in the AI model pull-downs, with its price from models.json `pricing` (models-file.ts
// ModelPricing). The same file in Heaven's Door and Akane Chat. `t` is the character editor's (keys without "characterEditor.").
// v0.8.19.53 (one shorter form throughout, the columns of the pull-down lined up as far as possible):
// "<name> - input $4 / output $20" (pay-as-you-go, the period now; a price ends at its `until`) or "<name> - monthly $20 to $200"
// (a flat rate, by plan); what the numbers are (US dollars per 1M tokens, the monthly price by plan) is in the descriptions
// (modelPrice.note, shown with [Show descriptions]). The parts of a name are joined with an invisible separator (COLUMN), which
// alignModelChoices turns into spaces so that the columns of a pull-down start at one place, as far as the font allows.
// A model with no price known now keeps the name of its contract after it (Sakana's two keys); OpenAI's and Anthropic's
// subscription credits' keys of v0.8.19.50 to 52 are gone (the key is the same one).
const TWO_KEYS = {
    sakana: { second: "NAMAZU_API_KEY", secondLabel: "modelPrice.payg", firstLabel: "modelPrice.subscription" },
};
/** U+2063 INVISIBLE SEPARATOR: where a column of a pull-down's name begins (nothing is drawn for it). */
export const COLUMN = "⁣";
/** v0.8.19.61: the column of a local model's place (in the column of the prices). */
const LOCAL_COLUMN = " - Local: ";

/** The label key of the contract of a maker with two keys, or null. */
function contractLabelKey(model) {
    const two = TWO_KEYS[model?.provider];
    if (!two) return null;
    return model.apiKeyEnv === two.second ? two.secondLabel : two.firstLabel;
}

/**
 * The pay-as-you-go price of the period now ({ input, output } US dollars per 1M tokens), or null when none is known.
 * v0.8.19.189 (GPT-5.6 Sol's price went from the pull-downs once its last period had ended): when every period has ended, the last
 * price there was (a period without a price, such as one before a price is announced, still shows none).
 */
export function currentPrice(pricing, now = Date.now()) {
    const periods = Array.isArray(pricing?.usdPer1MTokens) ? pricing.usdPer1MTokens : [];
    const period = periodNow(periods, now);
    return period && Number.isFinite(period.input) && Number.isFinite(period.output) ? { input: period.input, output: period.output } : null;
}

/** The period of `now`, or the last one when every period has ended (v0.8.19.189). */
function periodNow(periods, now) { return periods.find((item) => !item?.until || Date.parse(item.until) > now) ?? periods.at(-1); }

/**
 * A price in US dollars as the pull-downs and the router's window show it: "3", "0.50", "0.95", and a price finer than a cent as it
 * is saved, to six decimals without the zeros at its end ("0.075", "0.004": a router's list gives such prices, router-models.ts).
 */
export const usd = (value) => (Number.isInteger(value) ? String(value) : Number(value.toFixed(2)) === Number(value.toFixed(6)) ? value.toFixed(2) : value.toFixed(6).replace(/0+$/u, ""));

/** The columns of a model's name: [name] or [name, price] or [name, input, output]. */
export function modelChoiceColumns(model, t, now = Date.now()) {
    const label = model.label ?? model.id;
    const monthly = model.pricing?.subscriptionUsdPerMonth;
    if (Array.isArray(monthly) && monthly.length === 2 && monthly.every(Number.isFinite)) return [label, ` - ${t("modelPrice.monthly", { min: usd(monthly[0]), max: usd(monthly[1]) })}`];
    const price = currentPrice(model.pricing, now);
    if (price) return [label, ` - ${t("modelPrice.input", { value: usd(price.input) })}`, ` / ${t("modelPrice.output", { value: usd(price.output) })}`];
    // v0.8.19.61 (a local model shown in the same form as the prices): a local model's place, named by the servers
    // "<name> (local:<address>[, aux])" (local-label.js), goes in the column of the prices: "<name> - Local: <address>".
    const local = /^(.*\S)\s*\(local:([^()]*)\)\s*$/u.exec(label);
    if (local) return [local[1], `${LOCAL_COLUMN}${local[2].trim()}`];
    const contract = contractLabelKey(model);
    return contract ? [label, ` - ${t(contract)}`] : [label];
}

/**
 * v0.8.19.133 (the Embedding and image models' pay-as-you-go prices too): the price columns of an Embedding or image
 * model, [] when none is known: [" - input $0.02"] (an Embedding model: no output price), [" - input $5", " / output $30"] (an image
 * model by tokens; its output is the picture's tokens) or [" - $0.04 per picture", " to $0.06"] (in the UI language) (by picture, pricing.usdPerImage).
 */
export function priceColumns(pricing, t, now = Date.now()) {
    const perImage = pricing?.usdPerImage;
    if (Array.isArray(perImage) && perImage.length === 2 && perImage.every(Number.isFinite)) return perImageColumns(perImage, t);
    const price = currentPrice(pricing, now);
    if (!price) return [];
    const input = ` - ${t("modelPrice.input", { value: usd(price.input) })}`;
    return price.output > 0 ? [input, ` / ${t("modelPrice.output", { value: usd(price.output) })}`] : [input];
}
// the least as one column, the most (when it differs) as the next, so they line up with input and output
const perImageColumns = ([least, most], t) => [` - ${t("modelPrice.perImage", { value: usd(least) })}`, ...(least === most ? [] : [` ${t("modelPrice.perImageMax", { value: usd(most) })}`])];
/** v0.8.19.133: the price as one text after a name ("" when none is known). */
export const priceText = (pricing, t, now = Date.now()) => priceColumns(pricing, t, now).join("");

/** The name in a pull-down (its columns joined by COLUMN; alignModelChoices lines them up). */
export function modelChoiceLabel(model, t, now = Date.now()) {
    return modelChoiceColumns(model, t, now).join(COLUMN);
}
/**
 * T191: what a pull-down puts after the name of an AI service's model whose price is not known (one its service lists, and the list
 * says no price), in the column of the prices; "" for the others, a router's and a local one. Not for a name elsewhere (a fallback order).
 */
export function unknownPrice(model, t, now = Date.now()) {
    const service = model.provider && !["local", "router"].includes(model.provider);
    return service && modelChoiceColumns(model, t, now).length === 1 ? `${COLUMN} - ${t("modelPrice.unknown")}` : "";
}

const PADS = [" ", " ", " "]; // en space, thin space, hair space: never collapsed in an option's text
/**
 * v0.8.19.215 (a local LLM's long name pushed the cloud models' prices far from their names): the rows whose widths set the
 * columns: the cloud models' only (a local model's row is filled to them where it is shorter), or every row when all are local.
 */
function columnRows(rows) {
    const cloud = rows.filter(({ parts }) => !parts[1]?.startsWith(LOCAL_COLUMN));
    return cloud.length ? cloud : rows;
}

/**
 * Lines up the columns of a pull-down's names (modelChoiceLabel): each column but the last is filled with spaces to the
 * widest one, measured in the pull-down's own font. A pull-down not yet on the page is done when it is (at most 3
 * frames later). Names without columns ("Auto"; v0.8.19.61: a local LLM has its place as a column) stay as they are. Safe to call again: the name is kept
 * (data-choice) and lined up anew.
 */
export function alignModelChoices(select, tries = 3) {
    try {
        if (!select?.options) return;
        const view = select.ownerDocument?.defaultView;
        if (!select.isConnected) { alignWhenOnPage(select, view, tries); return; }
        const rows = choiceRows(select);
        if (!rows.length) return;
        const context = measuringContext(select, view);
        if (!context) { for (const { option, parts } of rows) option.textContent = parts.join(""); return; }
        lineUpRows(rows, context);
    } catch { /* a pull-down whose names cannot be measured keeps them as they are */ }
}

/** A pull-down not yet on the page: tried again on the next frame, while tries are left. */
function alignWhenOnPage(select, view, tries) {
    if (tries > 0 && view?.requestAnimationFrame) view.requestAnimationFrame(() => alignModelChoices(select, tries - 1));
}

/** The pull-down's names that have columns, as { option, parts }; each keeps its name in data-choice. */
function choiceRows(select) {
    const rows = [];
    for (const option of select.options) {
        const text = option.dataset.choice ?? option.textContent ?? "";
        if (!text.includes(COLUMN)) continue;
        option.dataset.choice = text;
        rows.push({ option, parts: text.split(COLUMN) });
    }
    return rows;
}

/** A canvas context set to the pull-down's own font, or null when there is none. */
function measuringContext(select, view) {
    const style = view.getComputedStyle(select);
    alignModelChoices.canvas ??= select.ownerDocument.createElement("canvas");
    const context = alignModelChoices.canvas.getContext("2d");
    if (!context) return null;
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return context;
}

/** Spaces (PADS, widest first) that fill a gap as nearly as the font allows. */
function padFiller(width) {
    const pads = PADS.map((pad) => [pad, width(pad)]).filter(([, w]) => w > 0);
    return (gap) => {
        let text = "";
        for (const [pad, w] of pads) while (gap >= w - 0.01) { text += pad; gap -= w; }
        return text;
    };
}

/** The width of each column but the last: the widest of the rows that set the columns (columnRows). */
function columnWidths(rows, width) {
    const widest = [];
    for (const { parts } of columnRows(rows)) parts.slice(0, -1).forEach((part, index) => { widest[index] = Math.max(widest[index] ?? 0, width(part)); });
    return widest;
}

/** Writes each row's name with every column but the last filled to its column's width. */
function lineUpRows(rows, context) {
    const width = (text) => context.measureText(text).width;
    const fill = padFiller(width);
    const widest = columnWidths(rows, width);
    for (const { option, parts } of rows) {
        option.textContent = parts.map((part, index) => (index < parts.length - 1 ? part + fill(widest[index] - width(part)) : part)).join("");
    }
}
