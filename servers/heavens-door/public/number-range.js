// v0.8.10.18.1: number fields only take values in their range (no error message). A value above the maximum becomes
// the maximum, one below the minimum becomes the minimum. An empty or unreadable value goes back to what the field had
// before. The same file is used by Akane Chat, Heaven's Door and Gold Experience.
// v0.8.10.19: the value is rounded to the field's step (counted from min): no step = whole numbers, step="0.05" =
// multiples of 0.05 (without float noise such as 0.30000000000000004), step="any" = not rounded.

const decimals = (number) => { const [, fraction = "", exponent = "0"] = /^-?\d*(?:\.(\d+))?(?:e([+-]?\d+))?$/iu.exec(String(number)) ?? []; return Math.max(0, fraction.length - Number(exponent)); };

/** Rounds value to the nearest multiple of step counted from base, keeping only the decimals step and base have. */
export function roundToStep(value, step, base = 0) {
    const rounded = base + Math.round((value - base) / step) * step;
    return Number(rounded.toFixed(Math.min(20, Math.max(decimals(step), decimals(base)))));
}

/** A value within min / max put on the field's step (counted from min; whole numbers when the step is empty or unreadable), kept within them. */
function onStep(value, stepText, min, max) {
    const parsed = stepText === "" ? 1 : Number(stepText), step = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const base = Number.isFinite(min) ? min : 0;
    const rounded = roundToStep(value, step, base);
    if (rounded > max) return roundToStep(rounded - step, step, base);
    if (rounded < min) return roundToStep(rounded + step, step, base);
    return rounded;
}

/** Keeps one number field within its min / max, on its step (whole numbers when it has none; not rounded for step="any"). */
export function clampNumberInput(input, fallback = input.dataset.lastValue ?? "") {
    const raw = input.value.trim();
    if (raw === "") { input.value = fallback; return; }
    let value = Number(raw);
    if (!Number.isFinite(value)) { input.value = fallback; return; }
    const min = input.min === "" ? -Infinity : Number(input.min);
    const max = input.max === "" ? Infinity : Number(input.max);
    value = Math.min(max, Math.max(min, value));
    if (input.step !== "any") value = onStep(value, input.step, min, max);
    input.value = String(value);
    input.dataset.lastValue = input.value;
}

/** Applies clampNumberInput to every number field under root when its value is committed. */
export function installNumberRange(root = document) {
    root.addEventListener("focusin", (event) => {
        const input = event.target;
        if (input instanceof HTMLInputElement && input.type === "number") input.dataset.lastValue = input.value;
    });
    root.addEventListener("change", (event) => {
        const input = event.target;
        if (input instanceof HTMLInputElement && input.type === "number") clampNumberInput(input);
    }, true);
}
