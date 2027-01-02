import { formatLocale } from "./i18n-core.js";

/** On-demand, read-only character diagnostics (asked of the Character through Akane Chat). No research or attention mutation API is used. */
export function installCognitionHover({ root, t, isActive = () => true, document: doc = document,
    window: win = window, fetch: fetcher = (...args) => fetch(...args), refreshMs = 2000, hoverMs = 180 }) {
    if (!root) return { hide() {}, open() {}, destroy() {} };
    const panel = doc.createElement("div");
    panel.id = "cognition-hover";
    panel.className = "cognition-hover";
    panel.setAttribute("role", "tooltip");
    panel.hidden = true;
    doc.body.appendChild(panel);
    let anchor = null, generation = 0, request = null, openTimer = null, closeTimer = null, refreshTimer = null;
    let inWindow = false; // T336: a pointer that hovers (not a finger) is in the window
    let previousDescription = null;
    const listeners = [];
    const listen = (element, event, handler, options) => {
        element.addEventListener(event, handler, options);
        listeners.push(() => element.removeEventListener(event, handler, options));
    };
    const tr = (key, values) => t(`cognitionHover.${key}`, values);
    const inside = (element, target) => !!target && !!element?.contains(target);
    const targetAvatar = (target) => {
        const avatar = target?.closest?.("[data-cognition-character-id]");
        return avatar && root.contains(avatar) ? avatar : null;
    };
    const clearTimers = () => {
        for (const timer of [openTimer, closeTimer, refreshTimer]) if (timer !== null) win.clearTimeout(timer);
        openTimer = closeTimer = refreshTimer = null;
    };
    function hide() {
        generation++;
        clearTimers();
        request?.abort(); request = null;
        if (anchor) {
            if (previousDescription === null) anchor.removeAttribute("aria-describedby");
            else anchor.setAttribute("aria-describedby", previousDescription);
        }
        anchor = null; previousDescription = null; inWindow = false;
        panel.hidden = true;
        panel.replaceChildren();
    }
    function position() {
        if (!anchor || panel.hidden) return;
        const box = anchor.getBoundingClientRect(), width = panel.offsetWidth, height = panel.offsetHeight;
        // T166 (v0.9.2): beside the anchor on its end side (its right, or its left in a right-to-left language), counted from the
        // window's inline start
        const page = doc.documentElement;
        const after = page.dir === "rtl" ? page.clientWidth - box.left + 10 : box.right + 10;
        const start = Math.max(8, Math.min(after, win.innerWidth - width - 8));
        const top = Math.max(8, Math.min(box.top, win.innerHeight - height - 8));
        panel.style.insetInlineStart = `${start}px`; panel.style.top = `${top}px`;
    }
    const textNode = (tag, value, className = "") => {
        const node = doc.createElement(tag); node.className = className;
        node.textContent = String(value); return node;
    };
    const number = (value) => Number(value).toFixed(3);
    // 0.9.56 (T54, R24: render was 18): the list of interests, the list of Acquired Identity and the time the status was taken,
    // each its own step; render puts them in the panel. The same panel.
    /** The interests in the Active Context, by activation as the Character reports them (research candidates marked). */
    function attentionList(attention) {
        const list = doc.createElement("ol"); list.className = "cognition-hover-list";
        for (const item of attention.items) {
            const row = doc.createElement("li");
            if (item.researchCandidate) row.classList.add("cognition-candidate");
            const score = textNode("span", number(item.activation), "cognition-hover-score");
            const summary = textNode("span", item.text, "cognition-hover-topic");
            row.append(score, summary);
            if (item.researchCandidate) row.appendChild(textNode("span", tr("candidate"), "cognition-hover-badge"));
            list.appendChild(row);
        }
        if (!attention.items.length) list.appendChild(textNode("li", tr(attention.enabled ? "empty" : "inactive"), "cognition-hover-empty"));
        return list;
    }
    /** v0.8.10.9.1: Acquired Identity (self-understanding formed through experience), core items first; up to 64 well-formed items. */
    function identityList(data) {
        const identities = doc.createElement("ul"); identities.className = "cognition-hover-identities";
        const identityItems = Array.isArray(data.acquiredIdentity?.items) ? data.acquiredIdentity.items
            .filter((item) => typeof item?.statement === "string" && Number.isFinite(item.confidence) && Number.isFinite(item.centrality) && Number.isFinite(item.stability)).slice(0, 64) : [];
        for (const item of identityItems) {
            const row = doc.createElement("li");
            row.appendChild(textNode("span", item.statement, "cognition-hover-topic"));
            if (item.core === true) row.appendChild(textNode("span", tr("identityCore"), "cognition-hover-badge"));
            row.appendChild(textNode("div", tr("identityMetrics", { confidence: number(item.confidence), centrality: number(item.centrality), stability: number(item.stability) }), "cognition-hover-metrics"));
            identities.appendChild(row);
        }
        // T335: with none to list, it says so when the Character holds identities that are not core ones
        const notCore = Number.isInteger(data.acquiredIdentity?.notCore) ? data.acquiredIdentity.notCore : 0;
        if (!identityItems.length) identities.appendChild(textNode("li", notCore > 0 ? tr("identityNoCore", { count: notCore }) : tr("identityEmpty"), "cognition-hover-empty"));
        return identities;
    }
    /** When the status was taken, in the Character's research time zone (the exact ISO instant when it cannot be shown so). */
    function sampledTime(asOf, timeZone) {
        try { return new Intl.DateTimeFormat(formatLocale(doc.documentElement?.lang), { // T291: the UI language, Gregorian, ASCII digits
            timeZone, year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
        }).format(new Date(asOf)) + ` ${timeZone}`; } catch { return asOf; }
    }
    function render(data) {
        const scrolled = (name) => panel.querySelector(name)?.scrollTop ?? 0;
        const listAt = scrolled(".cognition-hover-list"), identitiesAt = scrolled(".cognition-hover-identities"); // T338: this list too: each refresh took it back to its top
        const heading = textNode("strong", tr("title", { name: data.characterName }), "cognition-hover-title");
        const threshold = textNode("div", tr("threshold", { value: number(data.attention.threshold), count: data.attention.items.length }), "cognition-hover-threshold");
        const state = textNode("div", tr("stateLine", { state: tr(`states.${data.research.state}`) }), "cognition-hover-state");
        if (data.research.executing) state.classList.add("is-running");
        const detail = data.research.mode ? tr(`modes.${data.research.mode}`) : tr(`reasons.${data.research.reason}`);
        const reason = textNode("div", detail, "cognition-hover-detail");
        const list = attentionList(data.attention);
        const identityTitle = textNode("div", tr("identityTitle"), "cognition-hover-section");
        const identities = identityList(data);
        const attentionTitle = textNode("div", tr("attentionTitle"), "cognition-hover-section");
        const stamp = textNode("div", tr("sampled", { time: sampledTime(data.asOf, data.research.timeZone) }), "cognition-hover-stamp");
        const note = textNode("div", tr("readOnly"), "cognition-hover-note");
        // All supplied text is textContent, never model-controlled HTML/Markdown.
        panel.replaceChildren(heading, identityTitle, identities, attentionTitle, threshold, state, reason, list, stamp, note);
        list.scrollTop = listAt; identities.scrollTop = identitiesAt;
        panel.setAttribute("aria-busy", "false");
        position();
    }
    function valid(data, id) {
        return data?.characterId === id && typeof data.characterName === "string" && typeof data.asOf === "string"
            && Number.isFinite(data.attention?.threshold) && Array.isArray(data.attention?.items)
            && data.attention.items.length <= 64
            && data.attention.items.every(item => typeof item.text === "string" && Number.isFinite(item.activation))
            && ["ineligible", "off", "idle", "queued", "running", "pausing", "finishing"].includes(data.research?.state);
    }
    // 0.9.55.7 (T54, R24: refresh was 19): what Akane Chat says of the Character, whether the panel still shows the one asked
    // for, what it shows when the answer is not there, and when it asks again, each its own step; the same behaviour.
    /** The Character's status as Akane Chat answers it (an error when it does not answer with 2xx). */
    async function statusOf(id, signal) {
        const response = await fetcher(`/api/cognition/status?characterId=${encodeURIComponent(id)}`, {
            method: "GET", cache: "no-store", credentials: "same-origin", signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }
    /** Whether the panel still shows the avatar this refresh was for. */
    function stillShown(expected) {
        return expected === generation && Boolean(anchor) && !doc.hidden && isActive();
    }
    /** The panel says the status is not there (for the avatar this refresh was for only). */
    function showUnavailable(expected) {
        if (expected !== generation || !anchor) return;
        panel.replaceChildren(textNode("div", tr("unavailable"), "cognition-hover-empty"));
        panel.setAttribute("aria-busy", "false"); position();
    }
    /** The next refresh, while the panel shows the same avatar. */
    function refreshAgain(expected) {
        if (expected === generation && anchor && !panel.hidden) {
            refreshTimer = win.setTimeout(() => { refreshTimer = null; void refresh(expected); }, refreshMs);
        }
    }
    async function refresh(expected) {
        if (expected !== generation) return;
        if (!anchor || !anchor.isConnected || !isActive() || doc.hidden) { hide(); return; }
        const id = anchor.dataset.cognitionCharacterId;
        const controller = new AbortController(); request = controller;
        const timeout = win.setTimeout(() => controller.abort(), 10000);
        try {
            const data = await statusOf(id, controller.signal);
            if (!stillShown(expected)) return;
            if (!valid(data, id)) throw new Error("Invalid diagnostic response");
            render(data);
        } catch {
            showUnavailable(expected);
        } finally {
            win.clearTimeout(timeout);
            if (request === controller) request = null;
            refreshAgain(expected);
        }
    }
    function show(element, immediate = false) {
        if (!element || !isActive() || doc.hidden) return;
        if (element === anchor) {
            if (closeTimer !== null) win.clearTimeout(closeTimer);
            closeTimer = null;
            if (immediate && openTimer !== null) openNow(); // T336: the focus came while the pointer's time had not
            return;
        }
        hide(); anchor = element;
        previousDescription = element.getAttribute("aria-describedby");
        if (immediate) openNow(); else openTimer = win.setTimeout(openNow, hoverMs);
    }
    /** The window of the anchor, now (the timer of the pointer is cleared whenever the anchor changes: hide). */
    function openNow() {
        if (openTimer !== null) win.clearTimeout(openTimer);
        openTimer = null;
        if (!anchor.isConnected || !isActive() || doc.hidden) { hide(); return; }
        anchor.setAttribute("aria-describedby", [previousDescription, panel.id].filter(Boolean).join(" "));
        panel.replaceChildren(textNode("div", tr("loading"), "cognition-hover-detail"));
        panel.setAttribute("aria-busy", "true"); panel.hidden = false; position(); void refresh(generation);
    }
    function leave(event) {
        if (inside(anchor, event.relatedTarget) || inside(panel, event.relatedTarget)) return;
        if (openTimer !== null) { hide(); return; } // T336: gone before the window was due: it does not open
        // what still holds it open: the focus on the avatar, or (T336: a press in the window takes the focus) the pointer in the window
        if (event.type === "focusout" ? inWindow : doc.activeElement === anchor) return;
        if (closeTimer !== null) win.clearTimeout(closeTimer);
        closeTimer = win.setTimeout(hide, 160);
    }
    listen(root, "pointerover", event => { if (event.pointerType !== "touch") show(targetAvatar(event.target)); });
    // v0.8.19.237 (a long press opens it with a finger): a finger's pointerout comes when it is lifted; it is not leaving
    const notFinger = (handler) => (event) => { if (event.pointerType !== "touch") handler(event); };
    listen(root, "pointerout", notFinger(event => { if (inside(anchor, event.target)) leave(event); }));
    listen(root, "focusin", event => show(targetAvatar(event.target), true));
    listen(root, "focusout", event => { if (inside(anchor, event.target)) leave(event); }); // T336: of its own avatar, as the pointerout above
    listen(panel, "pointerover", event => { inWindow = event.pointerType !== "touch"; if (closeTimer !== null) win.clearTimeout(closeTimer); closeTimer = null; });
    listen(panel, "pointerout", notFinger(event => { inWindow = inside(panel, event.relatedTarget); leave(event); }));
    listen(doc, "keydown", event => {
        if (!anchor) return;
        if (event.key === "Escape") { event.preventDefault(); hide(); }
        else if (doc.activeElement === anchor && ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key)) {
            const list = panel.querySelector(".cognition-hover-list");
            if (list) { event.preventDefault(); list.scrollTop += (event.key.endsWith("Down") ? 1 : -1) * (event.key.startsWith("Page") ? list.clientHeight : 48); }
        }
    });
    listen(doc, "visibilitychange", () => { if (doc.hidden) hide(); });
    listen(win, "blur", hide);
    listen(win, "resize", position);
    listen(doc, "scroll", event => { if (!inside(panel, event.target)) hide(); }, true);
    const observer = win.MutationObserver ? new win.MutationObserver(() => { if (anchor && !anchor.isConnected) hide(); }) : null;
    observer?.observe(root, { childList: true, subtree: true });
    // v0.8.19.237: open(avatar): shown at once for an icon (a long press with a finger, side-chat.js; a finger has no hover)
    return { hide, open: (element) => show(element, true), destroy() { hide(); observer?.disconnect(); for (const remove of listeners) remove(); panel.remove(); } };
}
