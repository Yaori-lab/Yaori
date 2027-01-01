// v0.8.15.75: [Detailed settings] — the settings of one AI model's entry in a models.json, in a dialog.
// Only what the model allows is offered (the server sends model-capabilities.ts's table with the entry); the server
// checks the whole file again before it writes (models-file.ts, the Characters' own startup check). Reused by the
// character editors (v0.8.15.77 and later): `endpoint` is where the entry is read (GET) and saved (PUT { fields }).
// v0.8.15.77: one dialog for the page (the settings and the character editor share it; the last open() owns it); the
// note under the title is given by the caller, and an entry already saved for the next start says so.
// v0.8.15.78: [Detailed settings] of the Aux model beside its select (a second dialog on top; it offers
// no further one), when the caller gives urlFor(modelId); "Show explanations" at the top right like the other screens;
// the ↑ ↓ of the fallback order on the left of the name (docs UI-GUIDELINES: up / down arrows go on the left).
// v0.8.15.125 (the Embedding model chosen in [Detailed settings]): a caller may add a section of its own
// at the bottom (`options.extra`: render(box) → { save() }); [Save] saves it first, then the entry: the Embedding model
// (embedding-editor.js); the Aux model's dialog never has one. v0.8.15.135: the settings'
// [Detailed settings] gives it too (the two screens are the same), and the order is fallback, Aux model, Embedding model.
// v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): Heaven's Door and Gold Experience too.
// v0.8.15.152 (the speech model on a local LLM too / Web search with a local LLM too): a local LLM's server URL
// (baseUrl) and the URL of the SearXNG it searches with (searchUrl) at the top (capabilities.serverUrls); empty is left out.
// v0.8.18.11 (the AI model is the whole set: speech, Aux, Embedding and image; its pull-down name can be changed in the details; saved under a new name it is a custom model beside the default, saved under the same name it changes the default; a custom one has a [Remove]): the name at the top. Saved under the same name, the
// entry changes as before; under another name, a custom AI model is made (`options.customUrl`, POST { base, label, fields,
// embedding }) and the entry it was made from does not change. A custom one has [Remove] (DELETE `${customUrl}?model=`).
// The image model is a field of the entry (the section's value, sent with the fields); the sections give their values.
// Every text is set as text, never HTML.
import { localAddButton, localSetupPanel } from "./image-server-editor.js"; // v0.8.16.3: "Install on this PC" under a local LLM's URLs; v0.8.19.152: [+ Add]
import { readAgainWhenLocalServersClose } from "./image-server-editor.js"; // A82-02: [+ Add]'s window closed
import { companyIn, followModelIcons, modelIconButton } from "./user-icons.js"; // v0.8.19.121: the model's own picture (v0.8.19.125: one button); v0.8.19.151: the pull-downs' pictures
import { alignModelChoices, modelChoiceLabel, unknownPrice } from "./model-price.js"; // v0.8.19.51: the choices named as the pull-downs (price or contract; v0.8.19.53: lined up)

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
// A number field's value (empty: null).
const numberOf = (input) => input.value.trim() === "" ? null : Number(input.value);
// v0.8.15.152: a local LLM's URL field.
const urlInput = (value, placeholder) => { const node = el("input"); node.type = "url"; node.value = typeof value === "string" ? value : ""; node.placeholder = placeholder; node.spellcheck = false; return node; };

function effortsFor(capabilities, enabled) {
    if (enabled === false) return capabilities.effortsWhenDisabled ?? capabilities.efforts;
    if (enabled === true) return capabilities.effortsWhenEnabled ?? capabilities.efforts;
    return capabilities.efforts;
}
function temperatureOffered(capabilities, enabled, effort) {
    if (!capabilities.temperature) return false;
    if (!capabilities.temperatureOnlyWithoutReasoning) return true;
    return effort === "none" || (enabled === false && effort === undefined);
}
// Values the file has that this screen does not offer for this model, in the order of the fields: [key, value] pairs.
function notOffered(capabilities, fields, reasoning) {
    const removed = [];
    if (reasoning.enabled !== undefined && !capabilities.reasoningEnabled.includes(reasoning.enabled)) removed.push(["reasoningEnabled", String(reasoning.enabled)]);
    if (reasoning.effort !== undefined && !capabilities.efforts.includes(reasoning.effort)) removed.push(["effort", reasoning.effort]);
    if (!capabilities.temperature && fields.temperature !== undefined) removed.push(["temperature", String(fields.temperature)]);
    if (!capabilities.verbosity.length && fields.verbosity !== undefined) removed.push(["verbosity", String(fields.verbosity)]);
    return removed;
}

/**
 * T336: a value the browser refuses when `form` is sent is shown even when it is in a closed group: the browser says why only at a
 * field that can be seen, and [Save] did nothing and said nothing. Also Heaven's Door's editor and form of a new Character.
 */
export function showRefusedFields(form) {
    form.addEventListener("invalid", ({ target }) => { for (let group = target.closest("details"); group; group = group.parentElement.closest("details")) group.open = true; }, true);
}

function sharedDialog(id) {
    const existing = document.getElementById(id);
    if (existing) return { dialog: existing, form: existing.querySelector("form") };
    const dialog = el("dialog", "editor-dialog wide-dialog model-details-dialog");
    dialog.id = id;
    const form = el("form", "editor-form model-details-form");
    form.method = "dialog";
    showRefusedFields(form);
    dialog.append(form);
    document.body.append(dialog);
    return { dialog, form };
}

/**
 * v0.8.19.155: the top right of the AI model's [Detailed settings]: "Show explanations", then [Cancel] and [Save] — the same
 * as the ones at the bottom ([Save] submits the form; [Cancel] closes the dialog without saving).
 */
function titleActions(t, dialog, help) {
    const box = el("div", "dialog-title-actions");
    const cancel = el("button", "ghost-button", t("common.cancel")); cancel.type = "button"; cancel.addEventListener("click", () => dialog.close());
    const save = el("button", "small-button primary model-details-save", t("common.save")); save.type = "submit";
    box.append(help, cancel, save);
    return box;
}
/** v0.8.19.155: every [Save] of the form waits while a save runs; returns what lets them be pressed again (T336: these ones, not a later showing's). */
function savingButtons(form) {
    const buttons = [...form.querySelectorAll(".model-details-save")];
    for (const button of buttons) button.disabled = true;
    return () => { for (const button of buttons) button.disabled = false; };
}

export function createModelDetailsDialog({ t, request, id = "model-details-dialog" }) {
    const { dialog, form } = sharedDialog(id);
    let endpoint = "", details = null, onSaved = null, note = "", urlFor = null, auxDialog = null, extra = null, extraSection = null, setupUrl = null, customUrl = null;
    // v0.8.23.21 (T130): `options.jurisdiction` ({ on, model, url }) of the Character that has jurisdictionSwitch; null: not shown
    let jurisdiction = null, jurisdictionRows = null;
    // v0.8.15.126 (SA125-01 of the static review of v0.8.15.125): every open and every close of the dialog
    // ([Cancel], Esc, a finished save) ends what the former showing began — a save waiting for its first request sends
    // nothing more, and a slow open shows nothing.
    let dialogRun = 0;
    dialog.addEventListener("close", () => { dialogRun++; });
    let pendingNote = null; // A85-03: "used from the next start" (renderTitle)
    let choicesAgain = null; // A82-02: the read of the entry after the window of the local AI models closed (takeChoicesOnClose)

    /** The options of pull-down `node` made from `options` ([value, label]), `value` chosen (A82-02: also to make them again). */
    const fillOptions = (node, options, value) => {
        node.replaceChildren();
        for (const [optionValue, label] of options) { const option = el("option", "", label); option.value = optionValue; node.append(option); }
        node.value = value;
        return node;
    };
    const select = (options, value) => fillOptions(el("select"), options, value);
    const numberInput = (value, limits) => {
        const node = el("input"); node.type = "number"; node.min = String(limits.min); node.max = String(limits.max);
        node.step = limits.max <= 2 ? "0.05" : "1"; node.value = value === undefined || value === null ? "" : String(value);
        node.placeholder = limits.absent === null ? t("modelDetails.unspecified") : t("modelDetails.defaultValue", { value: limits.absent });
        return node;
    };
    // One row: a label, its explanation (shown with "Show explanations"), then the control. v0.8.15.101 (asked for by the
    // owner): the explanation between the title and the field, as on the other screens (it came after the field).
    const row = (key, control, extra) => {
        const box = el("div", "model-details-row");
        const label = el("label");
        label.append(el("span", "model-details-label", t(`modelDetails.fields.${key}`)), el("span", "form-note model-details-help", t(`modelDetails.help.${key}`)), control);
        box.append(label);
        if (extra) box.append(extra);
        return box;
    };

    // A choice named as the pull-downs (v0.8.19.51: Sakana's two contracts differ).
    const choiceName = (item) => modelChoiceLabel(item, t);
    // v0.8.18.13 (the Details open and close by Parameters, Fallback, Aux model, Embedding model, Image model): each a
    // collapsible like ▶EmbeddingModel (closed at first; its title is the summary); the name stays above them.
    const group = (key) => { const section = el("details", "settings-details model-details-group"); section.dataset.group = key; section.append(el("summary", "", t(`modelDetails.groups.${key}`))); form.append(section); return section; };
    // v0.8.18.11: whether [Save] makes a custom AI model under the name `label` (another name, where the screen offers it).
    const isRenamed = (custom, label) => Boolean(custom) && label !== "" && label !== details.label;

    function render() {
        form.replaceChildren();
        const helpBox = renderTitle();
        const nameInput = renderName();
        const params = group("parameters");
        const reasoning = details.fields.reasoning ?? {};
        const { baseUrlInput, searchUrlInput } = renderServerUrls(params);
        const choices = renderReasoning(params, reasoning);
        const verbositySelect = renderVerbosity(params);
        const numbers = renderNumbers(params);
        const visionBox = renderVision(params);
        const { fallback, refill: refillFallback } = renderFallbackGroup();
        const message = el("div", "dialog-message"); message.hidden = true;
        const aux = renderAuxGroup(message);
        takeChoicesOnClose(aux, refillFallback, message);
        // Values the file has that this screen does not offer for this model: said, and removed on save.
        for (const [key, value] of notOffered(details.capabilities, details.fields, reasoning)) params.append(el("p", "form-note model-details-removed", t("modelDetails.notOffered", { field: t(`modelDetails.fields.${key}`), value })));
        renderExtra();
        renderActions(message);
        const syncHelp = () => form.classList.toggle("show-help", helpBox.checked);
        helpBox.addEventListener("change", syncHelp); syncHelp();
        const { fields } = details;
        // What [Save] sends, read when it is pressed.
        const collect = () => ({
            reasoning: choices.reasoning(), temperature: choices.temperature(), verbosity: verbositySelect && verbositySelect.value ? verbositySelect.value : null,
            maxTokens: numberOf(numbers.maxTokens), idleTimeoutSeconds: numberOf(numbers.idle), contextWindowTokens: numberOf(numbers.context),
            auxModel: aux.value, fallback,
            // where a URL has no field here (a router's model: its router's URL), the entry keeps its own, as `vision` below
            baseUrl: baseUrlInput ? baseUrlInput.value.trim() || null : (fields.baseUrl ?? null),
            searchUrl: searchUrlInput ? searchUrlInput.value.trim() || null : (fields.searchUrl ?? null),
            vision: visionBox ? (visionBox.checked ? true : null) : (fields.vision ?? null), // v0.8.19.52
        });
        form.onsubmit = (event) => submit(event, collect, nameInput, message);
    }

    /** The title row ("Show explanations", [Cancel] [Save]) and the notes under it; returns the "Show explanations" box. */
    function renderTitle() {
        const title = el("div", "dialog-title-row");
        title.append(el("h2", "", t("modelDetails.title", { model: details.label })));
        const help = el("label", "model-details-show-help");
        const helpBox = el("input"); helpBox.type = "checkbox"; helpBox.id = `${id}-show-help`;
        help.append(helpBox, el("span", "", t("modelDetails.showHelp")));
        title.append(titleActions(t, dialog, help)); // v0.8.19.155: [Cancel] [Save] at the top right too
        form.append(title, el("p", "form-note", note || t("modelDetails.restartNote")));
        pendingNote = el("p", "form-note model-details-pending", t("modelDetails.pendingNote")); pendingNote.hidden = !details.pending;
        form.append(pendingNote); // A85-03: made always, shown while there is a change waiting (taken again by takeChoicesOnClose)
        return helpBox;
    }
    /** v0.8.18.11: the name shown in the pull-downs; another name makes a custom AI model (only where the screen offers it). */
    function renderName() {
        const nameInput = el("input"); nameInput.type = "text"; nameInput.maxLength = 120; nameInput.value = details.label; nameInput.id = `${id}-name`;
        nameInput.readOnly = !customUrl;
        const nameNote = el("p", "form-note model-details-custom-note"); nameNote.hidden = true;
        const syncName = () => { const renamed = isRenamed(customUrl, nameInput.value.trim()); nameNote.textContent = renamed ? t("modelDetails.customWillBeMade", { name: nameInput.value.trim(), model: details.label }) : ""; nameNote.hidden = !renamed; };
        nameInput.addEventListener("input", syncName);
        form.append(row("name", nameInput, nameNote));
        if (details.custom) form.append(el("p", "form-note model-details-custom", t("modelDetails.customNote")));
        if (!details.capabilities.checked) form.append(el("p", "form-note model-details-unchecked", t("modelDetails.unchecked")));
        return nameInput;
    }
    /** v0.8.15.152: a local LLM's URLs (capabilities.serverUrls), each with "Install on this PC"; returns their inputs (null: none). */
    function renderServerUrls(params) {
        const { capabilities, fields } = details;
        let baseUrlInput = null, searchUrlInput = null;
        if (capabilities.serverUrls) {
            baseUrlInput = urlInput(fields.baseUrl, "http://192.168.0.10:11434/v1");
            searchUrlInput = urlInput(fields.searchUrl, "http://192.168.0.10:8888");
            // v0.8.16.3 (the local LLM's installation inside its Details): "Install on this PC" under each URL — the
            // speech model (setup-local-llm, the size of this model by its Ollama tag) and SearXNG (setup-searxng); done, the URL goes into the field
            const setupJson = (url, options = {}) => request(url, options.body === undefined ? options : { ...options, headers: { "Content-Type": "application/json", ...(options.headers ?? {}) } });
            const llmSetup = localSetupPanel({ t, apiJson: setupJson, setupUrl, kind: "llm", fixed: { tag: details.apiModel }, onUrl: (url) => { baseUrlInput.value = url; } });
            const searchSetup = localSetupPanel({ t, apiJson: setupJson, setupUrl, kind: "search", onUrl: (url) => { searchUrlInput.value = url; } });
            params.append(row("baseUrl", baseUrlInput, llmSetup), row("searchUrl", searchUrlInput, searchSetup));
            renderBraveKey(params);
        }
        return { baseUrlInput, searchUrlInput };
    }
    /**
     * v0.8.18.0 (the Brave Search key, taken for an AI model's key in the menu's API keys, is set
     * here): a local LLM's Web search without SearXNG. Where the screen keeps the API keys (Akane Chat: /api/admin/api-keys)
     * its state and [Settings] (the menu's key dialog, the event "yaori-open-api-key"); a screen without them shows nothing.
     */
    function renderBraveKey(params) {
        const brave = el("div", "model-details-row model-details-brave"); brave.hidden = true;
        params.append(brave);
        const run = dialogRun;
        const showBrave = async () => {
            let status;
            try { status = await request("/api/admin/api-keys"); } catch { return; }
            if (run !== dialogRun || !status?.source?.apiKeyStatus) return;
            const set = el("button", "small-button", t("modelDetails.braveKeySet")); set.type = "button";
            set.addEventListener("click", () => {
                document.getElementById("api-key-dialog")?.addEventListener("close", () => { void showBrave(); }, { once: true });
                window.dispatchEvent(new CustomEvent("yaori-open-api-key", { detail: { slot: "brave_search" } }));
            });
            const label = el("div");
            label.append(el("span", "model-details-label", t("modelDetails.fields.braveKey")), el("span", "form-note model-details-help", t("modelDetails.help.braveKey")));
            const line = el("div", "model-details-aux");
            line.append(el("span", "form-note", t(status.source.apiKeyStatus.brave_search ? "modelDetails.braveKeyConfigured" : "modelDetails.braveKeyNotConfigured")), set);
            brave.replaceChildren(label, line); brave.hidden = false;
        };
        void showBrave();
    }
    /** reasoning.enabled, where the model offers a choice (null: none). */
    function reasoningEnabledSelect(capabilities, reasoning) {
        if (!capabilities.reasoningEnabled.length) return null;
        const current = capabilities.reasoningEnabled.includes(reasoning.enabled) ? String(reasoning.enabled) : "";
        return select([["", t("modelDetails.unspecified")], ...capabilities.reasoningEnabled.map((value) => [String(value), t(value ? "modelDetails.on" : "modelDetails.off")])], current);
    }
    /**
     * reasoning.enabled, reasoning.effort (its choices follow reasoning.enabled) and the temperature (GPT 6 Sol: only
     * without reasoning); returns what [Save] reads of them.
     */
    function renderReasoning(params, reasoning) {
        const { capabilities, fields, limits } = details;
        const enabledSelect = reasoningEnabledSelect(capabilities, reasoning);
        if (enabledSelect) params.append(row("reasoningEnabled", enabledSelect));
        let effortSelect = null, temperatureInput = null;
        const enabledValue = () => enabledSelect ? (enabledSelect.value === "" ? undefined : enabledSelect.value === "true") : undefined;
        const effortValue = () => effortSelect && effortSelect.value !== "" ? effortSelect.value : undefined;
        const effortRow = el("div");
        const renderEffort = () => {
            const offered = effortsFor(capabilities, enabledValue());
            const keep = effortSelect ? effortSelect.value : (offered.includes(reasoning.effort) ? reasoning.effort : "");
            effortSelect = select([["", t("modelDetails.unspecified")], ...offered.map((value) => [value, value])], offered.includes(keep) ? keep : "");
            effortSelect.addEventListener("change", renderTemperature);
            effortRow.replaceChildren(row("effort", effortSelect));
            renderTemperature();
        };
        if (capabilities.efforts.length) params.append(effortRow);
        const temperatureRow = el("div");
        function renderTemperature() {
            if (!capabilities.temperature) return;
            const offered = temperatureOffered(capabilities, enabledValue(), effortValue());
            if (!temperatureInput) temperatureInput = numberInput(fields.temperature, limits.temperature);
            temperatureInput.disabled = !offered;
            const temperatureNote = offered ? null : el("p", "form-note", t("modelDetails.temperatureOnlyWithoutReasoning"));
            temperatureRow.replaceChildren(row("temperature", temperatureInput, temperatureNote));
        }
        if (capabilities.temperature) params.append(temperatureRow);
        const renderChoices = () => { if (capabilities.efforts.length) renderEffort(); else renderTemperature(); };
        renderChoices();
        enabledSelect?.addEventListener("change", renderChoices);
        return {
            reasoning: () => {
                const enabled = enabledValue(), effort = effortValue();
                return enabled === undefined && effort === undefined ? null : { ...(enabled === undefined ? {} : { enabled }), ...(effort === undefined ? {} : { effort }) };
            },
            temperature: () => temperatureInput && !temperatureInput.disabled ? numberOf(temperatureInput) : null,
        };
    }
    /** verbosity, where the model offers it (null: none). */
    function renderVerbosity(params) {
        const { capabilities, fields } = details;
        if (!capabilities.verbosity.length) return null;
        const verbositySelect = select([["", t("modelDetails.unspecified")], ...capabilities.verbosity.map((value) => [value, value])], capabilities.verbosity.includes(fields.verbosity) ? fields.verbosity : "");
        params.append(row("verbosity", verbositySelect));
        return verbositySelect;
    }
    /** The numbers: the most tokens, the idle timeout and the context window. */
    function renderNumbers(params) {
        const { fields, limits } = details;
        const maxTokens = numberInput(fields.maxTokens, limits.maxTokens);
        const idle = numberInput(fields.idleTimeoutSeconds, limits.idleTimeoutSeconds);
        const context = numberInput(fields.contextWindowTokens, limits.contextWindowTokens);
        params.append(row("maxTokens", maxTokens), row("idleTimeoutSeconds", idle), row("contextWindowTokens", context));
        return { maxTokens, idle, context };
    }
    /**
     * v0.8.19.52: whether the model is given the USER's PNG images (models.json vision), where the provider can take them
     * (null: not offered). v0.8.19.61 (its place was odd): the box before its name, its explanation after (as the other check boxes)
     */
    function renderVision(params) {
        const { fields } = details;
        let visionBox = null;
        if (details.visionOffered) {
            visionBox = el("input"); visionBox.type = "checkbox"; visionBox.checked = fields.vision === true;
            const visionRow = el("div", "model-details-row"), visionLabel = el("label", "model-details-check");
            visionLabel.append(visionBox, el("span", "model-details-label", t("modelDetails.fields.vision")));
            visionRow.append(visionLabel, el("span", "form-note model-details-help", t("modelDetails.help.vision")));
            params.append(visionRow);
        }
        return visionBox;
    }
    /** fallback: an ordered list; the same model may be written again (it is tried again, v0.8.15.12). Returns the list [Save] sends. */
    function renderFallbackGroup() {
        const { fields } = details;
        const fallback = [...(Array.isArray(fields.fallback) ? fields.fallback : [])];
        const fallbackList = el("ol", "model-details-fallback");
        const labelOf = (id) => { const item = details.fallbackChoices.find((choice) => choice.id === id); return item ? choiceName(item) : id; };
        const renderFallback = () => {
            fallbackList.replaceChildren(...fallback.map((model, index) => {
                const item = el("li");
                const button = (text, action, disabled) => { const node = el("button", "ghost-button", text); node.type = "button"; node.disabled = disabled; node.addEventListener("click", () => { action(); renderFallback(); }); return node; };
                item.append(
                    button(t("modelDetails.up"), () => { [fallback[index - 1], fallback[index]] = [fallback[index], fallback[index - 1]]; }, index === 0),
                    button(t("modelDetails.down"), () => { [fallback[index + 1], fallback[index]] = [fallback[index], fallback[index + 1]]; }, index === fallback.length - 1),
                    el("span", "", labelOf(model)),
                    button(t("modelDetails.remove"), () => { fallback.splice(index, 1); }, false));
                return item;
            }));
            if (!fallback.length) fallbackList.append(el("li", "form-note", t("modelDetails.noFallback")));
        };
        renderFallback();
        const addSelect = select(choiceRows(details.fallbackChoices), details.fallbackChoices[0]?.id ?? "");
        alignModelChoices(addSelect); // v0.8.19.53: lined up once it is on the page
        followModelIcons(addSelect, companyIn(details.fallbackChoices)); // v0.8.19.151: the pictures
        const addButton = el("button", "small-button", t("modelDetails.add")); addButton.type = "button";
        addButton.addEventListener("click", () => { if (addSelect.value) { fallback.push(addSelect.value); renderFallback(); } });
        const addRow = el("div", "model-details-fallback-add"); addRow.append(addSelect, addButton);
        const fallbackBox = el("div"); fallbackBox.append(fallbackList, addRow);
        jurisdictionRows = jurisdiction ? renderJurisdiction(fallbackBox) : null;
        group("fallback").append(row("fallback", fallbackBox));
        // A82-02: the choices read again (the list itself stays as it is on the screen)
        const refill = () => { refillChoices(addSelect, details.fallbackChoices, addSelect.value || (details.fallbackChoices[0]?.id ?? "")); renderFallback(); };
        return { fallback, refill };
    }
    /** The options of a pull-down of AI models: [id, name] of each (made here only: the first fill and refillChoices). */
    function choiceRows(choices) { return choices.map((item) => [item.id, choiceName(item) + unknownPrice(item, t)]); }
    /** A82-02: a pull-down's options made again from `choices`, keeping `value` (shown as it is when no longer among them). */
    function refillChoices(node, choices, value) {
        const kept = value && !choices.some((item) => item.id === value) ? [[value, value]] : [];
        fillOptions(node, [...choiceRows(choices), ...kept], value);
        alignModelChoices(node);
    }
    /**
     * A82-02 (a local LLM set up in the window that [+ Add] of the Aux model opens was not offered until the dialog was opened again): once
     * that window closes, the entry is read again and the Aux model's and the fallback's choices take what it offers now. The window
     * can also write the entry's Aux model and image model (a removal switches their users): one not changed on this screen since it was
     * read takes the saved one (the image model's section by followChosen); one chosen here stays. [Save] waits for the read and is
     * refused while the last one failed (it would send the values read before).
     */
    function takeChoicesOnClose(aux, refillFallback, message) {
        const run = dialogRun;
        let read = { auxModel: String(details.fields.auxModel ?? ""), imageModel: details.fields.imageModel ?? null };
        choicesAgain = readAgainWhenLocalServersClose({
            stale: () => run !== dialogRun,
            read: () => request(endpoint),
            take: (now) => {
                pendingNote.hidden = !now.pending; // A85-03: as a new opening would say it
                // in place: the pull-downs' pictures (followModelIcons) look in these lists
                for (const key of ["auxChoices", "fallbackChoices"]) details[key].splice(0, details[key].length, ...now[key]);
                const saved = { auxModel: String(now.fields.auxModel ?? ""), imageModel: now.fields.imageModel ?? null };
                refillChoices(aux, details.auxChoices, aux.value === read.auxModel ? saved.auxModel : aux.value);
                refillFallback();
                extraSection?.followChosen?.(read.imageModel, saved.imageModel);
                read = saved;
            },
            said: (error) => { message.textContent = error.message; message.hidden = false; },
        });
    }
    /**
     * v0.8.23.21 (T130): under [Add] of the fallback, the Character's jurisdictionSwitch (a checkbox), then the AI model that makes a
     * refused remark once more (the AI models' pull-down; first "Automatic": the first one of another cultural sphere in the fallback
     * order). Shown only to a Character that has it on. Returns what [Save] sends (`changed()`: whether it differs from what was read).
     * v0.8.23.21.4: its models are those of the Character's AI model pull-down (`jurisdiction.choices`: usable now), and the one
     * saved when it is no longer among them (shown as it is, not changed by a save of something else).
     */
    function renderJurisdiction(box) {
        const on = el("input"); on.type = "checkbox"; on.checked = jurisdiction.on;
        const switchRow = el("label", "checkbox-label model-details-jurisdiction"); switchRow.append(on, el("span", "", t("character.jurisdictionSwitch")));
        const choices = jurisdictionChoices();
        const model = select([["", t("character.jurisdictionModelAuto")], ...choices.map((item) => [item.id, choiceName(item) + unknownPrice(item, t)])], jurisdiction.model ?? "");
        alignModelChoices(model);
        followModelIcons(model, companyIn(choices));
        model.disabled = !on.checked;
        on.addEventListener("change", () => { model.disabled = !on.checked; });
        const modelRow = el("label", "model-details-jurisdiction-model"); modelRow.append(el("span", "", t("character.jurisdictionModel")), model);
        box.append(switchRow, modelRow, el("p", "form-note hint-note", t("character.jurisdictionSwitchHint")));
        const value = () => ({ jurisdictionSwitch: on.checked, jurisdictionModel: model.value || null });
        return { value, changed: () => value().jurisdictionSwitch !== jurisdiction.on || value().jurisdictionModel !== jurisdiction.model };
    }
    /** v0.8.23.21.4: the models the pull-down offers: the Character's AI model choices, then the saved one if it is not among them. */
    function jurisdictionChoices() {
        const saved = jurisdiction.model;
        if (saved === null || jurisdiction.choices.some((item) => item.id === saved)) return jurisdiction.choices;
        return [...jurisdiction.choices, details.fallbackChoices.find((item) => item.id === saved) ?? { id: saved, label: saved }];
    }
    /**
     * auxModel (the same provider). v0.8.15.135 (in the order fallback, Aux model, Embedding model): after the fallback.
     * The same provider's models, also the ones that cannot be chosen as a Character's AI model (selectable: false).
     * Returns its pull-down; `message` shows why its [Detailed settings] could not open.
     */
    function renderAuxGroup(message) {
        const aux = select(choiceRows(details.auxChoices), String(details.fields.auxModel ?? ""));
        alignModelChoices(aux);
        followModelIcons(aux, companyIn(details.auxChoices)); // v0.8.19.151 (the Aux model's pull-down had none)
        // v0.8.19.152: [+ Add] right of the pull-down (the window of the local AI models), then [Detailed settings]
        const auxRow = el("div", "model-details-aux"); auxRow.append(aux, localAddButton(t, "common.add"));
        if (urlFor) {
            const auxButton = el("button", "small-button", t("modelDetails.open")); auxButton.type = "button";
            auxButton.addEventListener("click", async () => {
                const run = dialogRun;
                message.hidden = true;
                auxDialog ??= createModelDetailsDialog({ t, request, id: `${id}-aux` });
                try { await auxDialog.open(urlFor(aux.value), null, { note, stale: () => run !== dialogRun }); } // T336: closed meanwhile, nothing opens
                catch (error) { message.textContent = error.message; message.hidden = false; }
            });
            auxRow.append(auxButton);
        }
        group("aux").append(row("auxModel", auxRow));
        return aux;
    }
    /**
     * The caller's own section at the bottom, if any. v0.8.15.128 (E1271-01 of the efficiency review of v0.8.15.127.1): the
     * section is told when this showing has ended (closed or opened again), so work it began (a check of several models) stops sending.
     */
    function renderExtra() {
        if (extra) { const box = el("div", "model-details-extra"); form.append(box); const shown = dialogRun; extraSection = extra.render(box, { stale: () => shown !== dialogRun, details }); } else extraSection = null;
    }
    /** v0.8.18.11: [Remove] of a custom AI model (the server refuses one in use). */
    function deleteCustomButton(message) {
        const remove = el("button", "ghost-button model-details-delete", t("modelDetails.deleteCustom")); remove.type = "button";
        remove.addEventListener("click", async () => {
            if (!confirm(t("modelDetails.deleteCustomConfirm", { name: details.label }))) return;
            const run = dialogRun, target = customUrl, model = details.model, done = onSaved;
            remove.disabled = true; message.hidden = true;
            try {
                const result = await request(`${target}?model=${encodeURIComponent(model)}`, { method: "DELETE" });
                if (run !== dialogRun) return;
                dialog.close();
                done?.(null, { deleted: model, ...result });
            } catch (error) { if (run === dialogRun) { message.textContent = error.message; message.hidden = false; } }
            finally { remove.disabled = false; }
        });
        return remove;
    }
    /** The message, then the buttons at the bottom: [Icon picture] on the left, [Remove] (a custom one), [Cancel], [Save]. */
    function renderActions(message) {
        const actions = el("div", "dialog-actions");
        actions.append(modelIconButton(t, details)); // v0.8.19.125: [Icon picture] only, at the bottom left
        const cancel = el("button", "ghost-button", t("common.cancel")); cancel.type = "button"; cancel.addEventListener("click", () => dialog.close());
        const save = el("button", "small-button primary model-details-save", t("common.save")); save.type = "submit"; // v0.8.19.155: model-details-save
        if (details.custom && customUrl) actions.append(deleteCustomButton(message));
        actions.append(cancel, save);
        form.append(message, actions);
    }

    /** The section's values (none: {}), after it was saved; its image model and image fallback go into `next`. */
    function addSectionValues(next, section) {
        const values = section?.values?.() ?? {};
        // the image model of the set (v0.8.18.11): the section's choice; a screen without the section keeps the entry's
        next.imageModel = Object.hasOwn(values, "imageModel") ? values.imageModel : (details.fields.imageModel ?? null);
        // v0.8.18.12: and its image fallback (null: the default order)
        next.imageFallback = Object.hasOwn(values, "imageFallback") ? values.imageFallback : (details.fields.imageFallback ?? null);
        return values;
    }

    /** v0.8.23.21 (T130): the Character's jurisdictionSwitch and its model saved; the caller's object then holds what was saved. */
    async function saveJurisdiction(sphere, value) {
        const saved = await request(sphere.url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
        Object.assign(sphere, { on: saved.features.jurisdictionSwitch, model: saved.features.jurisdictionModel });
    }

    /** [Save]: the section first, then the entry (PUT) or, under another name, a custom AI model (POST). */
    async function submit(event, collect, nameInput, message) {
        event.preventDefault();
        const savedAgain = savingButtons(form); // v0.8.19.155: both [Save]
        // The place, the section and what follows a save are the ones this save began with (SA125-01; T336: taken before anything is waited for).
        const start = { run: dialogRun, target: endpoint, section: extraSection, done: onSaved, custom: customUrl, base: details.model, sphere: jurisdiction, sphereRows: jurisdictionRows };
        // v0.8.15.138 (SA137-01 of the static analysis of v0.8.15.137): the section is saved first; when the entry then
        // cannot be saved, the message says that the section was saved (it was not undone), and a second [Save]
        // sends the section only if it was changed again.
        let sectionSaved = false;
        try {
            await choicesAgain?.ready(); // A82-02: the entry read again after the window of the local AI models closed, before what is sent is collected
            if (start.run !== dialogRun) return;
            const next = collect(), label = nameInput.value.trim(), renamed = isRenamed(start.custom, label);
            message.hidden = true;
            // v0.8.18.11: renamed, the sections save only what is not the entry's (the servers' lists); their choices go with the new one
            sectionSaved = Boolean(await start.section?.save({ keepChoice: renamed }));
            if (start.run !== dialogRun) return;
            // v0.8.23.21 (T130): the Character's jurisdictionSwitch and its model, when changed (features.json, not the entry)
            if (start.sphere && start.sphereRows?.changed()) await saveJurisdiction(start.sphere, start.sphereRows.value());
            if (start.run !== dialogRun) return;
            await saveEntry(start, next, renamed ? label : null);
        } catch (error) {
            if (start.run === dialogRun) { message.textContent = sectionSaved ? t("embedding.savedOnly", { message: error.message }) : error.message; message.hidden = false; }
        }
        finally { savedAgain(); }
    }
    /** v0.8.23.21 (out of submit, R24): the entry saved (PUT), or under the new name `label` a custom AI model made (POST); then the dialog closes. */
    async function saveEntry(start, next, label) {
        const values = addSectionValues(next, start.section);
        if (label !== null) {
            const result = await request(start.custom, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base: start.base, label, fields: next, ...(Object.hasOwn(values, "embedding") ? { embedding: values.embedding } : {}) }) });
            if (start.run !== dialogRun) return;
            dialog.close();
            start.done?.(result.details ?? result, { created: result.model, ...result });
            return;
        }
        const saved = await request(start.target, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: next }) });
        if (start.run !== dialogRun) return;
        details = saved;
        dialog.close();
        start.done?.(saved);
    }
    /** v0.8.23.21 (out of open, R24): what an open was given, kept for its showing (see open). */
    function takeOptions(url, saved, options, section) {
        endpoint = url; onSaved = saved; note = options.note ?? ""; urlFor = options.urlFor ?? null; extra = section ?? null; setupUrl = options.setupUrl ?? null; customUrl = options.customUrl ?? null;
        jurisdiction = options.jurisdiction ?? null;
    }

    return {
        /**
         * Opens the dialog for the entry at `url`; `saved(details)` is called after a save; `options.note` under the title;
         * `options.urlFor(modelId)`, the URL of another entry, gives the Aux model its [Detailed settings]; `options.extra` adds a
         * section at the bottom (v0.8.15.125; v0.8.15.138: or a function that loads it); `options.stale()`, true when the
         * caller has moved on while the entry was read, shows nothing (v0.8.15.126); `options.setupUrl` (v0.8.16.3), the
         * screen's server's local-setup route, puts "Install on this PC" under a local LLM's URLs (null: none);
         * `options.customUrl` (v0.8.18.11) lets the name be changed: a custom AI model is made there (POST) and a custom one
         * deleted there (DELETE ?model=); `saved(details, { created | deleted, ... })` is called after either (null: the name is fixed).
         * `options.jurisdiction` (v0.8.23.21, T130): { on, model, url } of a Character with jurisdictionSwitch; null: not shown.
         */
        async open(url, saved, options = {}) {
            // Not closed here: "close" arrives later as an event and would end this open too.
            const run = ++dialogRun;
            // v0.8.15.138 (SA137-03 of the static analysis of v0.8.15.137): `options.extra` may be a function that loads the
            // section; it is called here, after this open began, so an earlier open still loading shows nothing (before,
            // the caller loaded it first, and a slower earlier open could cover a later one).
            const movedOn = () => run !== dialogRun || options.stale?.();
            let loaded, section;
            try { [loaded, section] = await Promise.all([request(url), typeof options.extra === "function" ? options.extra() : (options.extra ?? null)]); }
            catch (error) { if (movedOn()) return; throw error; } // T336: nor says why it could not be read
            if (movedOn()) return;
            takeOptions(url, saved, options, section);
            details = loaded;
            render();
            if (!dialog.open) dialog.showModal();
        },
    };
}
