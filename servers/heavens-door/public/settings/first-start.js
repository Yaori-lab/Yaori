// T346: the first screen, while there is neither an API key nor a local AI: everything a start needs on one page. OpenRouter's sign-in
// (one press; the key comes by itself), one field for a key of any company, the AI of this device, the copy from SillyTavern / RisuAI, and the update of an earlier version. A key
// pasted anywhere on the page is checked at once; Akane Chat saves it only when its company takes it, and the page goes on to the chat.
// What did not work is said on the same page with what to do next.
import { companiesToAsk, companyOfKey, keyAsCopied } from "./key-company.js";
import { errorWords } from "../said-words.js";

/** The names of the services used as a router: they have no entry among the companies' names of the dictionary. */
const ROUTER_NAMES = { openrouter: "OpenRouter", groq: "Groq" };
const SIGN_IN = "/api/admin/first-start/openrouter";
/** What kind of failure a refusal of a key is, of those the page has words for. */
export function failureKind(refused) {
    if (refused.kind === "notAllowed" || refused.kind === "unreachable") return refused.kind;
    const { status } = refused;
    if (status === 402 || /location is not supported/iu.test(refused.message ?? "")) return "noFree";
    return status === 429 || status >= 500 ? "busy" : "refused";
}
/**
 * Whether a diagnosis of this device (GET /api/admin/local-setup/detect) found one GPU that gives a model 10 GB or more, as its name on the button says: the
 * memory a GPU may take (budgetMiB: on a Mac its share of the unified memory), to the nearest GB (a 10 GB card says a little less).
 */
function holdsLocalAi(found) { return found.gpus.some((gpu) => Math.round((gpu.budgetMiB ?? 0) / 1024) >= 10); }
/** Only a browser on Yaori's own device can come back from OpenRouter to Yaori. */
function onSameDevice(hostname) { return hostname === "localhost" || hostname === "[::1]" || /^127\./u.test(hostname); }

/**
 * `save(slot, key)`: PUT of a key; `signIn(path, body)`: POST to the sign-in; `onSaved()`: a key was saved; `openLocal`, `openCopy`, `openRouter`:
 * the windows that are there already; `diagnose(refresh)`: the kept diagnosis of this device (made when there is none), or a new one; `leavePage(url)`: to OpenRouter's page. `leave`: given when another AI is added to those there are: back to
 * the chat; OpenRouter's sign-in, which leaves the chat's page, is not offered then.
 */
export function installFirstStart({ t, root, location, save, signIn, onSaved, openLocal, openCopy, openRouter, diagnose, leavePage, leave = null }) {
    const $ = (selector) => root.querySelector(selector), all = (selector) => [...root.querySelectorAll(selector)];
    const note = $("#first-start-note"), noteTitle = $("#first-start-note-title"), noteText = $("#first-start-note-text"), noteActions = $("#first-start-note-actions");
    const local = $("#first-start-local");
    let active = false, busy = false, signInId = "", localAi = null; // localAi: whether this device holds one; null until it was looked at
    const vendor = (slot) => ROUTER_NAMES[slot] ?? t(`characterEditor.apiKey.providers.${{ sakana_payg: "sakanaPayg", sakana_subscription: "sakanaSubscription" }[slot] ?? slot}`);

    function show(view) {
        for (const part of all("[data-first-start-view]")) part.hidden = part.dataset.firstStartView !== view;
        $(`[data-first-start-view="${view}"] h1`).focus();
    }
    function home() { clearNote(); show("home"); }
    function clearNote() { note.hidden = true; }
    /** What happened, and the buttons of what to do next ([words, what it does], the first one first). */
    function say(title, text, actions = [], failed = true) {
        noteTitle.textContent = title; noteText.textContent = text; noteText.hidden = !text;
        noteActions.replaceChildren(...actions.filter(Boolean).map((item) => item instanceof Node ? item : actionButton(...item)));
        note.classList.toggle("failed", failed);
        note.hidden = false;
        note.scrollIntoView({ block: "nearest" });
    }
    function actionButton(words, act) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "small-button"; button.textContent = words;
        button.addEventListener("click", act);
        return button;
    }
    function setBusy(on) { busy = on; root.toggleAttribute("aria-busy", on); for (const control of all("button, input, select")) control.disabled = on || (control === local && !localAi); }
    /** [AI on this device] can be pressed once a GPU that holds one was found. A kept diagnosis without one is made again, once: a GPU or its driver may be new. */
    async function lookForLocalAi() {
        if (localAi !== null) return;
        localAi = false;
        try {
            const found = await diagnose(false);
            localAi = holdsLocalAi(found) || (found.kept && holdsLocalAi(await diagnose(true)));
        } catch (error) { console.warn(`This device could not be looked at for its GPUs: ${error.message}`); }
        local.disabled = busy || !localAi;
    }
    const withOpenRouter = () => !leave && [t("firstStart.openrouter"), () => { home(); void startOpenRouter(); }], withLocal = () => localAi && [t("firstStart.local"), openLocal];
    const pasteAgain = () => [t("firstStart.pasteKey"), () => { home(); all(".first-start-key").find((input) => input.offsetParent)?.focus(); }];

    /** What each kind of failure offers next (`again`: the same once more). */
    const NEXT = {
        refused: (slot) => [(slot === "openrouter" && withOpenRouter()) || pasteAgain()],
        busy: (_slot, again) => [[t("firstStart.again"), again], withLocal()],
        unreachable: (slot, again) => [[t("firstStart.again"), again], ...(slot === "openrouter" ? [pasteAgain()] : [withOpenRouter()]), withLocal()],
        notAllowed: () => [withOpenRouter(), pasteAgain()],
        noFree: (slot) => [slot === "openrouter" ? pasteAgain() : withOpenRouter(), withLocal()],
    };
    function sayFailure(slot, error, again) {
        const { refused } = error;
        if (!refused) { say(t("firstStart.otherTitle"), errorWords(t, error), [[t("firstStart.again"), again]]); return; }
        const kind = failureKind(refused), stopped = refused.stoppedAt ? t(`apiKey.stoppedAt.${refused.stoppedAt}`) : refused.message;
        say(t(`firstStart.${kind}Title`), t(`firstStart.${kind}`, { vendor: vendor(slot), stopped }), NEXT[kind](slot, again));
    }
    /** One request that saves a key: the page waits for it, then goes on, or says why not. */
    async function saving(slot, words, ask, again) {
        say(words, "", [], false); setBusy(true);
        let failure = null;
        try { await ask(); } catch (error) { failure = error; }
        setBusy(false);
        if (failure) { sayFailure(slot, failure, again); return; }
        for (const input of all(".first-start-key")) input.value = "";
        await onSaved();
    }
    function tryKey(key, slot) { return saving(slot, t("firstStart.checking", { vendor: vendor(slot) }), () => save(slot, key), () => { void tryKey(key, slot); }); }
    /** A key pasted or typed: its company by its shape, else the user is asked. */
    function takeKey(text) {
        const key = keyAsCopied(text);
        if (!key || busy) return;
        const slot = companyOfKey(key);
        if (slot) void tryKey(key, slot); else askCompany(key);
    }
    function askCompany(key) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", t("firstStart.chooseCompany"));
        select.append(new Option(t("firstStart.chooseCompany"), ""), ...companiesToAsk(key).map((slot) => new Option(vendor(slot), slot)));
        select.addEventListener("change", () => { if (select.value === "router") openRouter(); else if (select.value) void tryKey(key, select.value); });
        say(t("firstStart.unknownTitle"), t("firstStart.unknown"), [select]);
        select.focus();
    }

    /** On this device: to OpenRouter's page and back here. On another: its page beside this one, and the code it shows pasted here. */
    async function startOpenRouter() {
        const sameDevice = onSameDevice(location.hostname);
        setBusy(true); clearNote();
        try {
            const begun = await signIn(SIGN_IN, { sameDevice });
            // the browser's Back from OpenRouter's page may show this page as it was left: it is left ready to press
            if (sameDevice) { window.addEventListener("pagehide", () => setBusy(false), { once: true }); leavePage(begun.url); return; }
            signInId = begun.id; $("#first-start-openrouter-page").href = begun.url;
            setBusy(false); show("openrouter");
        } catch (error) { setBusy(false); sayFailure("openrouter", error, () => { void startOpenRouter(); }); }
    }
    function receiveKey(id, code) {
        return saving("openrouter", t("firstStart.receiving"), () => signIn(`${SIGN_IN}/key`, { id, code }), () => { home(); void startOpenRouter(); });
    }
    /** Back from OpenRouter (`id`: the sign-in's, or "notAllowed"). */
    function backFromOpenRouter(id) {
        if (id === "notAllowed") sayFailure("openrouter", { refused: { kind: "notAllowed" } }); else void receiveKey(id, "");
    }

    /** What is in the field, or what was copied, is taken: the button beside each field, and Enter in it. */
    async function takeField(form) {
        const input = form.querySelector("input");
        if (!input.value.trim()) { try { input.value = await navigator.clipboard.readText(); } catch { /* the browser does not let a page read what was copied: pasted by hand */ } }
        if (!input.value.trim()) { input.focus(); return; }
        take(form, input.value);
    }
    function take(form, text) { if (form.dataset.firstStartField === "code") void receiveKey(signInId, keyAsCopied(text)); else takeKey(text); }
    for (const form of all("[data-first-start-field]")) form.addEventListener("submit", (event) => { event.preventDefault(); void takeField(form); });
    /** Pasted anywhere on the page (not while a window is over it, nor into another field): into the field shown, and taken. */
    document.addEventListener("paste", (event) => {
        if (!active || busy || document.querySelector("dialog[open]")) return;
        const into = event.target instanceof Element ? event.target.closest("input, textarea") : null;
        const form = all("[data-first-start-field]").find((item) => item.offsetParent), input = form?.querySelector("input");
        const text = event.clipboardData?.getData("text") ?? "";
        if (!input || (into && into !== input) || !text.trim()) return;
        event.preventDefault(); input.value = keyAsCopied(text); take(form, text);
    });

    $("#first-start-openrouter").addEventListener("click", () => { void startOpenRouter(); });
    local.addEventListener("click", openLocal);
    $("#first-start-copy").addEventListener("click", openCopy);
    for (const button of all("[data-first-start-back]")) button.addEventListener("click", home);
    if (leave) { $("#first-start-leave").hidden = false; $("#first-start-leave").addEventListener("click", leave); $("#first-start-title").dataset.i18n = "firstStart.addTitle"; $("#first-start-lead").dataset.i18n = "firstStart.addLead"; }
    const update = $("#first-start-update"), updateBox = document.querySelector("#update-box");
    update.addEventListener("click", () => { const open = updateBox.classList.toggle("open"); update.setAttribute("aria-expanded", String(open)); if (open) updateBox.scrollIntoView({ block: "nearest" }); });
    return {
        setActive(on) { active = on; root.hidden = !on; if (on) void lookForLocalAi(); },
        backFromOpenRouter,
        /** Something that failed outside this page's own steps (the copy that could not be opened). */
        report(text) { if (text) say(t("firstStart.otherTitle"), text); else clearNote(); },
        /** The copy ended and brought no key that can be used. */
        copiedWithoutKey() { say(t("firstStart.copiedTitle"), t("firstStart.copied"), [], false); },
    };
}
