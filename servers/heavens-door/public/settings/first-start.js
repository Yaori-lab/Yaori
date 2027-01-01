// T346: the first screen, while there is neither an API key nor a local AI: the three ways to start on one page. One field for a key of
// any company (key-entry.js, as in [API keys / local LLM settings]), the AI of this device, the copy from SillyTavern / RisuAI; and the
// update of an earlier version. A key pasted anywhere on the page goes into it; Akane Chat saves it only when its company takes it,
// and the page goes on to the chat. What did not work is said on the same page with what to do next.
import { keyEntry, wayButton } from "../key-entry.js";

/**
 * Whether a diagnosis of this device (GET /api/admin/local-setup/detect) found one GPU that gives a model 10 GB or more, as its name on the button says: the
 * memory a GPU may take (budgetMiB: on a Mac its share of the unified memory), to the nearest GB (a 10 GB card says a little less).
 */
function holdsLocalAi(found) { return found.gpus.some((gpu) => Math.round((gpu.budgetMiB ?? 0) / 1024) >= 10); }

/**
 * `request(url, options)`: Akane Chat asked; `onSaved()`: a key was saved; `openLocal`, `openCopy`, `openRouter(key)`: the windows that are there
 * already; `diagnose(refresh)`: the kept diagnosis of this device (made when there is none), or a new one. `leave`: given when another
 * AI is added to those there are: back to the chat.
 */
export function installFirstStart({ t, root, request, onSaved, openLocal, openCopy, openRouter, diagnose, leave = null }) {
    const $ = (selector) => root.querySelector(selector), all = (selector) => [...root.querySelectorAll(selector)];
    let active = false, busy = false, localAi = null; // localAi: whether this device holds one; null until it was looked at
    const { button: local, line } = wayButton(t, "first-start-local", "characterEditor.apiKey.entry.local");
    line.dataset.i18n = "firstStart.localNote"; local.disabled = true;
    $("#first-start-copy").before(local);
    const entry = keyEntry({ t, id: "first-start-any", label: "firstStart.ownKey", hint: "characterEditor.apiKey.entry.hint", request, onSaved, openRouter,
        withLocal: () => localAi && [t("characterEditor.apiKey.entry.local"), openLocal], onBusy: setBusy });
    entry.form.classList.add("first-start-panel");
    $("#first-start-key").append(entry.form, entry.note);

    /** While a key is checked nothing else on the page can be pressed. */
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
    /** Pasted anywhere on the page (not while a window is over it, nor into a field: the key's own takes it itself): taken as a key. */
    document.addEventListener("paste", (event) => {
        if (!active || document.querySelector("dialog[open]") || (event.target instanceof Element && event.target.closest("input, textarea"))) return;
        const text = event.clipboardData?.getData("text") ?? "";
        if (text.trim()) { event.preventDefault(); entry.takeKey(text); }
    });
    local.addEventListener("click", openLocal);
    $("#first-start-copy").addEventListener("click", openCopy);
    if (leave) { $("#first-start-leave").hidden = false; $("#first-start-leave").addEventListener("click", leave); $("#first-start-title").dataset.i18n = "firstStart.addTitle"; $("#first-start-lead").dataset.i18n = "firstStart.addLead"; }
    const update = $("#first-start-update"), updateBox = document.querySelector("#update-box");
    update.addEventListener("click", () => { const open = updateBox.classList.toggle("open"); update.setAttribute("aria-expanded", String(open)); if (open) updateBox.scrollIntoView({ block: "nearest" }); });
    return {
        setActive(on) { active = on; root.hidden = !on; if (on) void lookForLocalAi(); },
        /** Something that failed outside this page's own steps (the copy that could not be opened). */
        report(text) { if (text) entry.say(t("characterEditor.apiKey.entry.otherTitle"), text); else entry.clear(); },
        /** The copy ended and brought no key that can be used. */
        copiedWithoutKey() { entry.say(t("firstStart.copiedTitle"), t("firstStart.copied"), [], false); },
    };
}
