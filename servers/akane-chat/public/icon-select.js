// v0.8.15.118 (icons in the USER, Character and group pull-downs of the menu and the settings
// screen). A standard <select> cannot show an image in its options, so the pull-down is drawn by this small part: a
// button showing the chosen option's icon and name, and a list of the options with theirs.
//
// The <select> stays the one place of the value: the code that fills it, reads `.value` and listens to "change" is
// unchanged. It is hidden; this part draws what the select holds (its options, the chosen one, `disabled`) whenever
// they change, and choosing an option sets the select's value and sends it a "change" event, as the select would.
// The icons of the list are made only when the list is opened.

let opened = null;
document.addEventListener("pointerdown", (event) => { if (opened && !opened.wrap.contains(event.target)) opened.close(false); }, true);

/**
 * @param {HTMLSelectElement} select
 * @param {(option: HTMLOptionElement) => Element | null} icon the icon of an option (null: none)
 * @param {string} [variant] a class for this one (v0.8.15.119: the small one in the chat screen's header)
 */
export function installIconSelect(select, icon, variant = "") {
    const wrap = document.createElement("div"); wrap.className = `icon-select ${variant}`.trim();
    const button = document.createElement("button"); button.type = "button"; button.className = "icon-select-button";
    button.id = `${select.id}-button`;
    button.setAttribute("aria-haspopup", "listbox"); button.setAttribute("aria-expanded", "false");
    const list = document.createElement("ul"); list.className = "icon-select-list"; list.id = `${select.id}-list`;
    list.setAttribute("role", "listbox"); list.tabIndex = -1; list.hidden = true;
    button.setAttribute("aria-controls", list.id);
    select.before(wrap); wrap.append(select, button, list);
    select.hidden = true; select.tabIndex = -1;
    // A <label for="…"> of the select now names and focuses the button (kept here: the select has no label after this).
    const labels = [...(select.labels ?? [])];
    for (const label of labels) { label.htmlFor = button.id; label.addEventListener("click", (event) => labelPressed(label, event)); }
    /**
     * As the label of a select: a press on it focuses the button and opens nothing (a label presses its button). A choice made in
     * the list, when the label is around it, does not open the list again. What else can be pressed in the label works as it does.
     */
    function labelPressed(label, event) {
        const own = event.target.closest("a, button, input, select, textarea, summary");
        if (own && label.contains(own)) return;
        event.preventDefault();
        if (!wrap.contains(event.target)) button.focus();
    }

    let active = -1;
    const options = () => [...select.options];
    const name = () => labels[0]?.textContent?.trim() || select.getAttribute("aria-label") || "";
    const content = (option) => {
        const parts = [];
        const image = option ? icon(option) : null;
        if (image) { image.classList.add("icon-select-icon"); parts.push(image); }
        const text = document.createElement("span"); text.className = "icon-select-text"; text.textContent = option?.textContent ?? "";
        parts.push(text);
        return parts;
    };
    function render() {
        const chosen = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
        button.replaceChildren(...content(chosen));
        const chevron = document.createElement("span"); chevron.className = "icon-select-chevron"; chevron.setAttribute("aria-hidden", "true"); chevron.textContent = "▾";
        button.append(chevron);
        button.disabled = select.disabled;
        button.setAttribute("aria-label", [name(), chosen?.textContent ?? ""].filter(Boolean).join(": "));
        if (select.disabled && !list.hidden) close(false);
        else if (!list.hidden) fill();
    }
    function fill() {
        const items = options().map((option, index) => {
            const item = document.createElement("li"); item.className = "icon-select-option"; item.id = `${list.id}-${index}`;
            item.setAttribute("role", "option"); item.setAttribute("aria-selected", String(index === select.selectedIndex));
            if (option.disabled) item.setAttribute("aria-disabled", "true");
            item.append(...content(option));
            item.addEventListener("click", () => choose(index));
            item.addEventListener("pointermove", () => highlight(index));
            return item;
        });
        list.replaceChildren(...items);
        list.setAttribute("aria-label", name());
        highlight(Math.min(Math.max(active, 0), items.length - 1));
    }
    function highlight(index) {
        active = index;
        for (const [i, item] of [...list.children].entries()) item.classList.toggle("active", i === index);
        const item = list.children[index];
        if (item) {
            list.setAttribute("aria-activedescendant", item.id);
            // Only the list scrolls to the item (scrollIntoView would scroll the page and the menu too).
            if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
            else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
        }
        else list.removeAttribute("aria-activedescendant");
    }
    function open() {
        if (select.disabled || !list.hidden) return;
        if (opened && opened !== handle) opened.close(false);
        active = select.selectedIndex; list.hidden = false; button.setAttribute("aria-expanded", "true"); wrap.classList.add("open");
        opened = handle; fill(); list.focus({ preventScroll: true });
    }
    function close(focus = true) {
        if (list.hidden) return;
        list.hidden = true; button.setAttribute("aria-expanded", "false"); wrap.classList.remove("open"); list.replaceChildren();
        if (opened === handle) opened = null;
        if (focus) button.focus();
    }
    function choose(index) {
        const option = select.options[index];
        if (!option || option.disabled) return;
        close();
        if (select.selectedIndex === index) return;
        select.selectedIndex = index;
        // v0.8.15.120 (E118-01 of the efficiency review): drawn once, by the "change" listener below (it runs
        // during dispatchEvent; drawing here too drew the button twice).
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    button.addEventListener("click", () => (list.hidden ? open() : close()));
    button.addEventListener("keydown", (event) => {
        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); open(); }
    });
    list.addEventListener("keydown", (event) => {
        const count = list.children.length;
        if (event.key === "ArrowDown") { event.preventDefault(); highlight(Math.min(count - 1, active + 1)); }
        else if (event.key === "ArrowUp") { event.preventDefault(); highlight(Math.max(0, active - 1)); }
        else if (event.key === "Home") { event.preventDefault(); highlight(0); }
        else if (event.key === "End") { event.preventDefault(); highlight(count - 1); }
        else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(active); }
        else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
        else if (event.key === "Tab") close(false);
    });
    new MutationObserver(render).observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled"] });
    select.addEventListener("change", render);
    const handle = { wrap, close, render };
    render();
    return handle;
}
