// v0.8.19.153 (narrowing the page, the default AI model's pull-down showed its provider only and the AI model could not be
// read): the Settings page's pull-downs and their buttons go on two lines (the pull-down on one, the buttons on the next) when the
// default AI model's row does not fit on one line as it is shown: its picture and words (the chosen AI model, uncut) and its three
// buttons. One measure for every such row of the page (.manage-pick-row, .default-model-row: settings-app.pick-rows-stacked), taken
// again when the page's width or that row changes (another AI model, its picture, the words of another language).
// (0.8.19.152 went to two lines at a fixed 480px, which cut the AI model's name above that width.)
const STACKED = "pick-rows-stacked";

/**
 * The width the row needs on one line: a hidden copy of it laid out in one line, with nothing of its text cut. v0.8.22.66 (the
 * request: every pull-down's buttons went to the next line): a pull-down of the copy has only the choice chosen, as the row shows
 * it: a pull-down is as wide as its longest choice, and one long choice not chosen (a router, an AI model with a long name) put
 * every row of the page on two lines.
 */
export function oneLineWidth(row) {
    const probe = row.cloneNode(true);
    keepChosenOnly(row, probe);
    for (const element of [probe, ...probe.querySelectorAll("[id]")]) element.removeAttribute("id");
    probe.classList.add("pick-row-probe");
    probe.setAttribute("aria-hidden", "true");
    probe.inert = true;
    row.parentElement.append(probe);
    const width = Math.ceil(probe.getBoundingClientRect().width);
    probe.remove();
    return width;
}

/** v0.8.22.66: each pull-down of the copy with the choice its row's pull-down has chosen, and no other. */
function keepChosenOnly(row, probe) {
    const shown = [...row.querySelectorAll("select")];
    [...probe.querySelectorAll("select")].forEach((select, index) => {
        const chosen = shown[index]?.selectedOptions[0];
        select.replaceChildren(...(chosen ? [chosen.cloneNode(true)] : []));
    });
}

/** Keeps the page's rows on one line while the default AI model's row fits there, else on two. */
export function installPickRowFit(root = document.querySelector(".settings-app"), row = document.querySelector(".default-model-row")) {
    if (!root || !row?.parentElement) return;
    let queued = false;
    const fit = () => {
        queued = false;
        root.classList.toggle(STACKED, row.parentElement.clientWidth < oneLineWidth(row));
    };
    const later = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(fit);
    };
    new ResizeObserver(later).observe(row.parentElement);
    new MutationObserver(later).observe(row, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["src", "value"] });
    row.addEventListener("change", later);
    later();
}
