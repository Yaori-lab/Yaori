/**
 * v0.8.22.65 (every screen that sets the size of a picture takes it alike: a width field and a height field, the size used when
 * they are empty shown in grey in them; one side typed alone takes the other side of that size, never an error for it). Until
 * 0.8.22.64 some screens took "WIDTHxHEIGHT" in one field or a list of sizes, and some refused a side typed alone while the
 * other showed its value in grey. Each screen checks the size it gets with its own rules (the sizes a model takes); the server
 * checks it again. The same file in Akane Chat and Heaven's Door (a test checks it). Every text is set as text, never HTML.
 */

/** The width field and the height field, each a whole number from 64 (`max`: the largest side), with their labels, in one row. */
export function sizeFields({ width, height }, { max = 2048 } = {}) {
    const row = document.createElement("fieldset"); // the two fields as one group (disabled as one)
    row.className = "image-size-fields";
    const field = (text) => {
        const label = document.createElement("label");
        const span = document.createElement("span");
        span.textContent = text;
        const input = document.createElement("input");
        input.type = "number"; input.min = "64"; input.max = String(max); input.step = "1"; input.inputMode = "numeric";
        label.append(span, input);
        row.append(label);
        return input;
    };
    return { row, width: field(width), height: field(height) };
}

/**
 * v0.8.22.76: what holds a field's title and its control on a screen: a `label` for one control, and for the width and height
 * fields (a group, `sizeFields`) a `div`, the group named by the title (`aria-labelledby`): a label holds one control, and the
 * group's labels inside an outer label doubled the name read out (0.8.22.65 to 0.8.22.75). `title` is the title's element,
 * `between` what stands between it and the control (a hint), `className` the holder's class. Every screen's row of a title and
 * its control is made here ([Detailed settings] `subField`, the local servers window).
 */
let titles = 0;
export function titledRow(control, title, className, ...between) {
    const group = control.tagName?.toLowerCase() === "fieldset";
    const holder = document.createElement(group ? "div" : "label");
    if (group) {
        title.id ||= `size-fields-title-${++titles}`;
        control.setAttribute("aria-labelledby", title.id);
    }
    holder.className = className;
    holder.append(title, ...between, control);
    return holder;
}

/** The size used when the fields are empty ("WIDTHxHEIGHT"), shown in grey in them. */
export function showSizeDefault(fields, size) {
    const [width, height] = String(size ?? "").split("x");
    fields.width.placeholder = width ?? "";
    fields.height.placeholder = height ?? "";
}

/** The fields set to a size ("WIDTHxHEIGHT"; "" or none: both empty). */
export function setSizeFields(fields, size) {
    const [width, height] = size ? String(size).split("x") : ["", ""];
    fields.width.value = width ?? "";
    fields.height.value = height ?? "";
}

/**
 * The size the fields say ("WIDTHxHEIGHT"): "" when both are empty (the default is used); a side left empty takes the
 * default's (the grey value in it). Not checked here: each screen checks the size with its own rules.
 */
export function sizeOfFields(fields) {
    const width = fields.width.value.trim(), height = fields.height.value.trim();
    if (!width && !height) return "";
    return `${Number(width || fields.width.placeholder)}x${Number(height || fields.height.placeholder)}`;
}

/**
 * The size the fields stand for ("WIDTHxHEIGHT"): as sizeOfFields, and when both are empty the size in grey ("" when none is
 * shown). For a screen that saves or sends the size the fields show rather than leave it to the server.
 */
export function sizeUsed(fields) {
    const grey = fields.width.placeholder && fields.height.placeholder ? `${fields.width.placeholder}x${fields.height.placeholder}` : "";
    return sizeOfFields(fields) || grey;
}

/** The three sizes an OpenAI image model (GPT Image) draws (the image server and Akane Chat take no other for it). */
export const OPENAI_IMAGE_SIZES = ["1024x1024", "1536x1024", "1024x1536"];
/**
 * Why a size ("WIDTHxHEIGHT") cannot be used with an image model (its `provider` and `bestSize`), or null: "best" (a model
 * with a best size: each side a whole number from 64 to 4096, its pixels at most those of the best size; v0.8.19.77),
 * "range" (each side a whole number from 64 to 2048), "openai" (an OpenAI model: one of OPENAI_IMAGE_SIZES). Each screen says
 * it in its own words.
 */
export function sizeProblem(size, model) {
    const [width, height] = String(size).split("x").map(Number);
    const sides = (max) => [width, height].every((side) => Number.isInteger(side) && side >= 64 && side <= max);
    if (model?.bestSize) {
        const [bestWidth, bestHeight] = model.bestSize.split("x").map(Number);
        return sides(4096) && width * height <= bestWidth * bestHeight ? null : "best";
    }
    if (!sides(2048)) return "range";
    return model?.provider === "openai" && !OPENAI_IMAGE_SIZES.includes(`${width}x${height}`) ? "openai" : null;
}
