// v0.8.19.219 (the row "OpenAI-compatible router" of [API keys / local LLM settings]: a router's URL and API key; its list of
// models received with [Update list], the ones to use checked, and those become AI models of the pull-downs [Default AI model] and
// [AI model]): the router's window. It shows what is set (GET /api/admin/router: the URL, whether a key is saved, the models
// checked), receives the list (POST /api/admin/router/models; the key typed, else the one saved) and saves: the models checked
// (PUT /api/admin/router; Akane Chat receives the list again, with the key typed, and makes, changes and removes the AI models),
// then the key typed as every API key is (PUT /api/admin/api-keys, slot router; v0.8.19.222: this order, before the key first).
// A model checked before that the router no longer lists stays in the list,
// marked. v0.8.22.43: a router that gives no list (the list failed, or has no model): the window asks for the names of the models
// to use (a field, and [+] for one more); [Save] sends them, and Akane Chat saves those that generate a small message at the
// router's URL. v0.8.22.45: the router's Embedding models are in the list too, marked "Embedding" (checked, they are Embedding
// models an AI model's [Detailed settings] can choose); a name typed is of a model to talk with or of an Embedding model (the
// pull-down at its left), and an Embedding model typed is saved when it embeds a short text. v0.8.22.48: the router's image models
// too, marked "Image"; one typed by name is saved when it draws one picture. The same file in Heaven's Door and Akane Chat. Every text is set as text, never HTML.
// v0.8.22.61 (several routers): the URL is a pull-down of the routers saved, with [+ Add], [Edit] and [Remove] (asked first;
// DELETE /api/admin/router) at its right. [+ Add] and [Edit] open a popup with the URL's field; the URL typed
// there is the pull-down's, marked not saved, until [Save]. The key, the list and the models checked, and [Icon picture] are the chosen router's: every
// request says which (`slot`: "router", "router_2" …; "" for a new one), and the key typed is saved in that router's slot.

import { loadUserIcons, userIconButton } from "./user-icons.js"; // v0.8.19.221: the router's [Icon picture]
import { companyAt, neverSent } from "./key-entry.js"; // T350: a company's name for its router; the keys that are sent nowhere
import { keyAsCopied } from "./key-company.js";
import { usd } from "./model-price.js"; // a price per 1M tokens as the AI model pull-downs show it
import { keptList, refusedList } from "./said-words.js"; // v0.8.22.75: the reasons in the reader's language

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
/** The context length in thousands of tokens ("128K"), or in millions ("1M", "1.05M"). */
const tokens = (value) => (value >= 1e6 ? `${Number((value / 1e6).toFixed(2))}M` : `${Math.round(value / 1000)}K`);

export function installRouterSettings({ t, request, failureText, onDone }) {
    let dialog = null, parts = null, listed = [], chosen = new Set(), saved = [], busy = false, readable = false;
    let unread = ""; // T338: why what is set could not be read ("": it was)
    // v0.8.22.61: the routers saved (GET /api/admin/router), the one chosen ({ slot, url }; slot "" while a new one is added), and
    // whether its URL is being typed ("add": a new router; "edit": the chosen one's again; "": it is the pull-down's)
    let routers = [], current = { slot: "", url: "" }, typing = "", typed = "", icon = null, urlPopup = null, brought = ""; // brought (T350): the key pasted into the page's field, for a new router
    // v0.8.22.45: the router's Embedding models, beside the models to talk with: the list's, the ones checked, the ones saved
    let listedEmbeddings = [], chosenEmbeddings = new Set(), savedEmbeddings = [];
    // v0.8.22.48: and the router's image models, the same way
    let listedImages = [], chosenImages = new Set(), savedImages = [];
    const EMBEDDING = "embedding", CHAT = "chat", IMAGE = "image";
    /** The models checked, of each kind; and what a row says of a model that is not one to talk with. */
    const PICKED = { [CHAT]: () => chosen, [EMBEDDING]: () => chosenEmbeddings, [IMAGE]: () => chosenImages };
    const KIND_MARKS = { [EMBEDDING]: "apiKey.router.embedding", [IMAGE]: "apiKey.router.image" };
    const pickedOf = (model) => PICKED[model.kind]();
    const send = (url, method, body) => request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    /** The window, made once (the page's dialog classes). */
    function build() {
        dialog = el("dialog", "editor-dialog wide-dialog router-dialog");
        dialog.id = "router-dialog";
        const form = el("form", "editor-form");
        // v0.8.22.61: the routers, and at their right [+ Add] [Edit] [Remove]
        const choice = el("select"); choice.id = "router-choice"; choice.setAttribute("aria-label", t("apiKey.router.url"));
        const add = el("button", "small-button", t("apiKey.router.add")); add.type = "button"; add.id = "router-add";
        const edit = el("button", "small-button", t("apiKey.router.edit")); edit.type = "button"; edit.id = "router-edit";
        const remove = el("button", "small-button", t("apiKey.router.remove")); remove.type = "button"; remove.id = "router-remove";
        const choiceRow = el("div", "router-choice-row"); choiceRow.append(choice, add, edit, remove);
        const key = el("input"); key.type = "password"; key.id = "router-key"; key.autocomplete = "new-password"; key.maxLength = 4096;
        const update = el("button", "small-button", t("apiKey.router.update")); update.type = "button"; update.id = "router-update";
        const filter = el("input"); filter.type = "search"; filter.id = "router-filter"; filter.placeholder = t("apiKey.router.filter");
        const status = el("p", "form-note router-status"); status.setAttribute("aria-live", "polite");
        const list = el("div", "router-list"); list.id = "router-list";
        // v0.8.22.43: the models typed by name (shown when the router gave no list)
        const named = el("div", "router-named"); named.id = "router-named"; named.hidden = true;
        const names = el("div", "router-named-models");
        const more = el("button", "small-button", t("apiKey.router.namedAdd")); more.type = "button"; more.id = "router-named-add";
        named.append(el("p", "form-note", t("apiKey.router.namedHint")), names, more);
        const message = el("div", "dialog-message"); message.hidden = true;
        const cancel = el("button", "ghost-button", t("common.cancel")); cancel.type = "button";
        const save = el("button", "small-button primary", t("common.save")); save.type = "submit"; save.id = "router-save";
        const field = (labelKey, input) => { const label = el("label"); label.append(el("span", "", t(labelKey)), input); return label; };
        // v0.8.19.221 (as the local LLMs' window, v0.8.19.149): [Icon picture] at the left, the picture of the company "router",
        // shown for the row "OpenAI-compatible router" and the router's AI models without their own
        // v0.8.22.61: the chosen router's picture (none while a new one is added: it has no slot yet)
        void loadUserIcons();
        icon = userIconButton({ t, target: iconTarget });
        const actions = el("div", "dialog-actions"); actions.append(icon.element, cancel, save);
        const listRow = el("div", "router-list-row"); listRow.append(filter, update);
        const urlField = el("label"); urlField.append(el("span", "", t("apiKey.router.url")), choiceRow);
        form.append(el("h2", "", t("apiKey.router.title")), urlField, field("apiKey.value", key), el("p", "form-note", t("apiKey.router.note")), listRow, status, list, named, message, actions);
        dialog.append(form);
        document.body.append(dialog);
        urlPopup = buildUrlPopup();
        parts = { key, update, filter, status, list, named, names, message, save, choice, add, edit, remove };
        choice.addEventListener("change", () => choose(routers.find((router) => router.slot === choice.value)));
        add.addEventListener("click", () => askUrl("add"));
        edit.addEventListener("click", () => askUrl("edit"));
        remove.addEventListener("click", () => { void removeChosen(); });
        more.addEventListener("click", () => nameField("", CHAT).focus());
        cancel.addEventListener("click", () => dialog.close());
        update.addEventListener("click", () => { void receive(); });
        filter.addEventListener("input", render);
        form.addEventListener("submit", (event) => { event.preventDefault(); void store(); });
    }
    /** v0.8.22.43: one more field for a model's name at the router. */
    function nameField(value, kind) {
        const input = el("input"); input.type = "text"; input.className = "router-named-model"; input.value = value;
        input.placeholder = t("apiKey.router.namedModel"); input.autocomplete = "off"; input.maxLength = 160; // the longest name models.json takes
        const row = el("div", "router-named-row"); row.append(kindSelect(kind), input);
        parts.names.append(row);
        return input;
    }
    /** v0.8.22.45: what a model typed by name is (one to talk with, or an Embedding model), chosen at the left of its name. */
    function kindSelect(kind) {
        const kinds = el("select", "router-named-kind"); kinds.setAttribute("aria-label", t("apiKey.router.namedKind"));
        for (const [value, key] of [[CHAT, "apiKey.router.namedKindChat"], [EMBEDDING, "apiKey.router.embedding"], [IMAGE, "apiKey.router.image"]]) { const option = el("option", "", t(key)); option.value = value; kinds.append(option); }
        kinds.value = kind;
        return kinds;
    }
    /** v0.8.22.43: the names are asked for when the router gave no list (one empty field to begin with); else they are not shown. */
    function askNames(show) {
        parts.named.hidden = !show;
        if (show && !parts.names.childElementCount) nameField("", CHAT);
    }
    /** The names typed (shown ones; each once, empty fields left out). */
    const typedNames = (kind) => (parts.named.hidden ? [] : [...new Set([...parts.names.children].filter((row) => row.children[0].value === kind).map((row) => row.children[1].value.trim()).filter((name) => name !== ""))]);
    /** What the window says; T338: while what is set could not be read, that reason stays wherever nothing else is said. */
    function say(text) { parts.message.textContent = text || unread; parts.message.hidden = !parts.message.textContent; }
    /** The rows: the list received (or, before it, the models checked), those checked that the router no longer lists marked. */
    function rows() {
        return [...rowsOf(saved, listed, CHAT), ...rowsOf(savedEmbeddings, listedEmbeddings, EMBEDDING), ...rowsOf(savedImages, listedImages, IMAGE)];
    }
    /** How many models the router's list holds, of every kind. */
    const listedCount = () => listed.length + listedEmbeddings.length + listedImages.length;
    /** The rows of one kind (v0.8.22.45: the models to talk with, then the Embedding models; v0.8.22.48: then the image models). */
    function rowsOf(savedOnes, listedOnes, kind) {
        const ids = new Set(listedOnes.map((model) => model.id));
        const missing = savedOnes.filter((model) => !ids.has(model.id)).map((model) => ({ id: model.id, name: model.label, unlisted: listedCount() > 0 }));
        return [...missing, ...listedOnes].map((model) => ({ ...model, kind }));
    }
    /** What a row says under its name: its id, its kind when it is an Embedding model, and what the list says of it. */
    function factsOf(model) {
        const facts = [model.id];
        if (KIND_MARKS[model.kind]) facts.push(t(KIND_MARKS[model.kind]));
        if (model.input !== undefined) facts.push(model.output === undefined ? t("apiKey.router.priceInput", { input: usd(model.input) }) : t("apiKey.router.price", { input: usd(model.input), output: usd(model.output) }));
        if (model.contextWindowTokens) facts.push(t("apiKey.router.context", { tokens: tokens(model.contextWindowTokens) }));
        if (model.images) facts.push(t("apiKey.router.images"));
        if (model.unlisted) facts.push(t("apiKey.router.unlisted"));
        return facts;
    }
    function rowOf(model) {
        const row = el("label", "router-row");
        const picked = pickedOf(model);
        const box = el("input"); box.type = "checkbox"; box.value = model.id; box.checked = picked.has(model.id);
        box.addEventListener("change", () => { if (box.checked) picked.add(model.id); else picked.delete(model.id); counted(); });
        row.classList.toggle("unlisted", Boolean(model.unlisted));
        row.append(box, el("span", "router-name", model.name), el("span", "router-facts", factsOf(model).join(" · ")));
        return row;
    }
    function counted(shown = parts.list.childElementCount) { parts.status.textContent = t("apiKey.router.count", { shown, total: rows().length, checked: chosen.size + chosenEmbeddings.size + chosenImages.size }); }
    function render() {
        const words = parts.filter.value.trim().toLowerCase().split(/\s+/u).filter(Boolean);
        const shown = rows().filter((model) => words.every((word) => `${model.name} ${model.id}`.toLowerCase().includes(word)));
        parts.list.replaceChildren(...shown.map(rowOf));
        counted(shown.length);
    }
    /** Whether the router may be asked: there is a URL, and the key typed is none that is sent nowhere (T350: as in the field for every key); else why not is said. */
    function mayAsk() {
        const why = urlNow() ? neverSent(t, keyAsCopied(parts.key.value)) : t("apiKey.router.needUrl");
        if (why) say(why);
        return !why;
    }
    /** [Update list]: the router's list with the key typed (else the one saved). */
    async function receive() {
        if (busy) return;
        if (!mayAsk()) return;
        busy = true; say(""); parts.update.disabled = true; parts.status.textContent = t("apiKey.router.receiving");
        try {
            const lists = await send("/api/admin/router/models", "POST", { slot: current.slot, url: urlNow(), key: parts.key.value });
            listed = lists.models; listedEmbeddings = lists.embeddings; listedImages = lists.images; // v0.8.22.45: with the Embedding models; v0.8.22.48: and the image models
            render(); askNames(listedCount() === 0);
        }
        catch (error) { say(failureText(error)); counted(); askNames(true); } // v0.8.22.75: by its name, in the reader's language
        finally { busy = false; parts.update.disabled = false; }
    }
    /** What the save says: how many, and what was kept, left out or not handed to a Character. */
    function outcome(body) {
        const router = routerIn(body.routers, body.slot); // v0.8.22.61: the router saved
        const lines = [t("apiKey.router.saved", { count: router.models.length + router.embeddings.length + router.images.length })]; // v0.8.22.45: the Embedding models too; v0.8.22.48: the image models
        if (body.kept?.length) lines.push(t("apiKey.router.kept", { names: keptList(t, body.kept) })); // v0.8.22.75: what each is used as, in the reader's language
        if (body.taken?.length) lines.push(t("apiKey.router.taken", { names: body.taken.join(", ") }));
        if (body.skipped?.length) lines.push(t("apiKey.notSaved", { names: body.skipped.map((item) => item.name).join(", ") }));
        return lines.join(" ");
    }
    /**
     * [Save]: the models checked (their list asked with the key typed), then the key typed (as every API key). v0.8.19.222 (static
     * analysis of 0.8.19.221, 05): in this order, a failure of the models leaves the key as it was too (before, the key was saved
     * first and stayed changed). A refusal says which step failed and what is as it was, with the reason after (v0.8.19.221;
     * v0.8.22.42: `failureText`, as the window of every API key says it: a key that was refused, whose router gave no answer,
     * or that could not be checked, in the reader's language).
     */
    async function store() {
        if (busy) return;
        if (!mayAsk()) return;
        busy = true; say(""); parts.save.disabled = true;
        const key = parts.key.value.trim();
        let failed = "apiKey.router.notSaved", refused = "";
        try {
            const body = await send("/api/admin/router", "PUT", { slot: current.slot, url: urlNow(), models: [...chosen], named: typedNames(CHAT), embeddings: [...chosenEmbeddings], namedEmbeddings: typedNames(EMBEDDING), images: [...chosenImages], namedImages: typedNames(IMAGE), key });
            failed = keyFailure(body);
            routers = body.routers; current = savedChoice(body.slot); typing = ""; // v0.8.22.61: a new router has its slot now
            refused = keepRefused(body);
            showChoice(routerIn(routers, current.slot).keySet); icon.render(); // v0.8.22.61: the router saved is the pull-down's (and its picture's), whether its key's step goes or not
            await keyStep(key, body.slot);
            finish(body, refused, key);
        } catch (error) { say(sentences(t(failed, { error: failureText(error) }), refused)); }
        finally { busy = false; parts.save.disabled = !readable; }
    }
    /**
     * The key's step of a save: the key typed is saved, as every API key. (v0.8.22.47: the key of a former router is taken
     * away by the save of the models itself, `keyRemoved`; v0.8.22.46 did it here, with a second request.)
     */
    async function keyStep(key, slot) {
        if (!key) return;
        await send("/api/admin/api-keys", "PUT", { slot, key }); // v0.8.22.61: the slot of the router saved
        brought = "";
        parts.key.placeholder = t("apiKey.router.keySaved"); // the window may stay open (names refused): the key is saved now
    }
    /** The sentence of a key that was not saved: when the save took the former router's key away, it says so (the key is not "as it was"). */
    const keyFailure = (body) => (body.keyRemoved ? "apiKey.router.keyNotSavedMoved" : "apiKey.router.keyNotSaved");
    /** What the save says, and (v0.8.22.47) that the former router's key was taken away when it was. */
    const outcomeWithKey = (body) => sentences(outcome(body), body.keyRemoved ? t("apiKey.router.formerKeyRemoved") : "");
    const sentences = (...texts) => texts.filter((text) => text !== "").join(" ");
    /**
     * v0.8.22.43: the models typed by name that did not generate a small message (`refused` of the save's answer: not saved)
     * stay in their fields, the models that were saved are in the list, and the sentence that says which were refused and why
     * is given ("" when none was refused).
     */
    function keepRefused(body) {
        if (!body.refused?.length) return "";
        keepSaved(body);
        parts.names.replaceChildren();
        for (const item of body.refused) nameField(item.id, item.kind);
        render();
        return t("apiKey.router.namedRefused", { names: refusedList(t, body.refused) }); // v0.8.22.75: what each answered, in the reader's language
    }
    /** The models that are saved are the ones checked, of every kind. */
    function checkSaved() {
        const idsOf = (models) => new Set(models.map((model) => model.id));
        chosen = idsOf(saved); chosenEmbeddings = idsOf(savedEmbeddings); chosenImages = idsOf(savedImages);
    }
    /** What is saved, and checked with it: the models to talk with, (v0.8.22.45) the Embedding models and (v0.8.22.48) the image models. v0.8.22.61: of the chosen router. */
    function keepSaved(state) {
        const router = routerIn(state.routers, current.slot);
        saved = router.models; savedEmbeddings = router.embeddings; savedImages = router.images;
        checkSaved();
    }
    /** v0.8.22.43: after a save. The window closes and the page says what was saved (and is given the `key` that was saved, "" when none was typed); with names that were refused it stays open and says them. */
    function finish(body, refused, key) {
        if (!refused) { dialog.close(); onDone(outcomeWithKey(body), key); return; }
        say(sentences(outcomeWithKey(body), refused));
    }
    /** v0.8.22.61: the router of `slot` among `list` (as saved; none there: one with nothing saved). */
    const routerIn = (list, slot) => list.find((router) => router.slot === slot) ?? { keySet: false, models: [], embeddings: [], images: [] };
    /**
     * v0.8.22.62: what the window has chosen after a save: the router saved, with its URL as saved (the server's standard form,
     * not as typed). v0.8.22.63: a save always leaves its router in the list (one that would leave it no model is refused).
     */
    const savedChoice = (slot) => ({ slot, url: routerIn(routers, slot).url });
    /** v0.8.22.61: what [Icon picture] sets: the chosen router's picture (none while a new one is added: it has no slot yet). */
    function iconTarget() {
        if (!current.slot) return null;
        return { kind: "provider", key: current.slot, name: companyAt(current.url) ?? (current.url || t("apiKey.router.title")) };
    }
    /** v0.8.22.61: the URL the window asks and saves: the one typed (a new router, or the chosen one's typed again), else the chosen router's. */
    const urlNow = () => (typing ? typed : current.url);
    /**
     * v0.8.22.61: the popup of the URL (over the router's window): its field, [Cancel] and [OK]. [OK] with a URL typed closes it and
     * gives the URL to `done`; with none it says that a URL is needed. [Cancel] changes nothing.
     */
    function buildUrlPopup() {
        const popup = el("dialog", "editor-dialog router-url-dialog"); popup.id = "router-url-dialog";
        const form = el("form", "editor-form"), title = el("h2");
        const url = el("input"); url.type = "url"; url.id = "router-url"; url.placeholder = "https://openrouter.ai/api/v1"; url.autocomplete = "off";
        const note = el("div", "dialog-message"); note.hidden = true;
        const cancel = el("button", "ghost-button", t("common.cancel")); cancel.type = "button";
        const ok = el("button", "small-button primary", t("apiKey.router.urlOk")); ok.type = "submit"; ok.id = "router-url-ok";
        const label = el("label"); label.append(el("span", "", t("apiKey.router.url")), url);
        const actions = el("div", "dialog-actions"); actions.append(cancel, ok);
        form.append(title, label, note, actions); popup.append(form); document.body.append(popup);
        let done = null;
        cancel.addEventListener("click", () => popup.close());
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const value = url.value.trim();
            note.textContent = value ? "" : t("apiKey.router.needUrl"); note.hidden = Boolean(value);
            if (value) { popup.close(); done(value); }
        });
        return { url, ask(heading, value, then) { title.textContent = heading; url.value = value; note.hidden = true; done = then; popup.showModal(); url.focus(); } };
    }
    /** v0.8.22.61: [+ Add] (`kind` "add") and [Edit] ("edit"): the URL asked in the popup, then a new router, or the chosen one's URL typed again. */
    function askUrl(kind) {
        const editing = kind === "edit";
        urlPopup.ask(t(editing ? "apiKey.router.urlEdit" : "apiKey.router.urlAdd"), editing ? urlNow() : "", (value) => (editing ? editUrl(value) : startAdding(value)));
    }
    /**
     * v0.8.22.61: the window as it is for `router` (one of the routers saved; none: a new one is added): its key's placeholder,
     * the models it has checked, no list received, no names typed, the URL its own (the field hidden).
     */
    function choose(router) {
        if (!router) { startAdding(""); return; }
        current = { slot: router.slot, url: router.url }; typing = "";
        showChoice(router.keySet);
        saved = router.models; savedEmbeddings = router.embeddings; savedImages = router.images;
        afresh();
    }
    /** What a router's window begins with: no list, no filter, no key typed, no names, what it saved checked. */
    function afresh() {
        listed = []; listedEmbeddings = []; listedImages = []; parts.filter.value = ""; parts.key.value = typing === "add" ? brought : "";
        parts.names.replaceChildren(); askNames(false);
        checkSaved();
        render();
        icon.render();
    }
    /**
     * The pull-down of the routers and the buttons as `typing` says: a URL typed in the popup is the pull-down's (a new router's at
     * its end, or the chosen router's), marked not saved; meanwhile no other router is chosen. [+ Add] and [Edit] open the popup again.
     */
    function showChoice(keySet) {
        const options = routers.map((router) => { const option = el("option", "", shownUrl(router)); option.value = router.slot; return option; });
        if (typing === "add") { const option = el("option", "", typed ? t("apiKey.router.unsaved", { url: typed }) : t("apiKey.router.newRouter")); option.value = ""; options.push(option); }
        parts.choice.replaceChildren(...options);
        parts.choice.value = current.slot;
        parts.choice.disabled = Boolean(typing) || !readable;
        parts.add.disabled = typing === "edit";
        parts.edit.disabled = typing === "add" || !current.slot || !readable;
        parts.remove.disabled = (!current.slot && typing !== "add") || !readable; // while a new one is added, [Remove] drops it
        parts.key.placeholder = t(keySet ? "apiKey.router.keySaved" : "apiKey.placeholder");
    }
    /** A router as the pull-down shows it: its URL, or the URL typed for it in the popup, marked not saved. */
    const shownUrl = (router) => (typing === "edit" && router.slot === current.slot ? t("apiKey.router.unsaved", { url: typed }) : router.url);
    /** [+ Add]: a new router (`url`: typed in the popup; "" none yet): nothing of it is saved yet. */
    function startAdding(url) {
        current = { slot: "", url: "" }; typing = "add"; typed = url; say("");
        showChoice(false);
        saved = []; savedEmbeddings = []; savedImages = [];
        afresh();
    }
    /** [Edit]: the chosen router's URL typed again in the popup (its key, its models and its picture stay its own). */
    function editUrl(url) {
        if (!current.slot) { startAdding(url); return; }
        typing = "edit"; typed = url; say("");
        showChoice(routerIn(routers, current.slot).keySet);
    }
    /**
     * [Remove]: the chosen router, asked first (its models, its key and its picture go: DELETE /api/admin/router). While a new one
     * is added, [Remove] drops it (nothing of it was saved). A refusal (a model of it in use) says why, and nothing is removed.
     */
    async function removeChosen() {
        if (busy) return;
        if (!current.slot) { choose(routers[0]); return; }
        busy = true; say(""); parts.remove.disabled = true;
        try {
            const gone = await remove(current);
            if (gone) { routers = gone.routers; choose(routers[0]); say(gone.text); }
        } catch (error) { say(t("apiKey.router.notRemoved", { error: failureText(error) })); }
        finally { busy = false; showChoice(routerIn(routers, current.slot).keySet); }
    }
    /** A router removed, asked first by the name of its row (null: not wanted): the routers left and what is said; the page says it too, and its pull-downs are read again. */
    async function remove({ slot, url }) {
        if (!window.confirm(t("apiKey.router.removeConfirm", { url: companyAt(url) ?? url }))) return null;
        const body = await send("/api/admin/router", "DELETE", { slot }), text = t("apiKey.router.removed", { url: companyAt(body.url) ?? body.url, count: body.removed });
        onDone(text);
        return { routers: body.routers, text };
    }
    /** The window: of the router of `slot` ([Edit] in its row), or a new one with the `key` pasted into the page's field (T350). */
    async function open({ slot = "", key = "" } = {}) {
        if (!dialog) build();
        brought = key; unread = "";
        say("");
        try { routers = (await request("/api/admin/router")).routers; readable = true; }
        catch (error) { routers = []; readable = false; unread = t("apiKey.router.notRead", { error: failureText(error) }); }
        // v0.8.19.222 (static analysis of 0.8.19.221, 02): what is set could not be read, so nothing is saved from this window (an
        // empty choice would have removed every AI model of the router not in use); the list can still be looked at
        parts.save.disabled = !readable;
        if (readable && slot) choose(routers.find((router) => router.slot === slot)); else startAdding("");
        dialog.showModal();
        if (typing && readable) askUrl("add"); else queueMicrotask(() => parts.update.focus()); // no router yet: its URL first (T338: not over the reason when none could be read)
    }
    return { open, remove };
}
