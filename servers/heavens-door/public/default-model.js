// v0.8.13.27: the default AI model in the settings, on the line after the API keys. The choices are the AI models whose
// provider has an API key (IC-Source's keys, the same rule as a Character's own AI model). New Characters start with it,
// and a Character uses it while its own model cannot be used. "Set for all Characters" changes every Character's model:
// a running one now (it changes its own setting), a stopped one on its next start.
// v0.8.15.75: [Detailed settings] on the left of "Set for all Characters" — the settings of the default AI
// model's entry in IC-Source's models.json (model-details.js); "Set for all Characters" hands them to every Character too
// (each applies them on its next start).
// v0.8.15.135 (the same layout in the settings screen and in each Character's screen, with the Embedding model in both): the dialog has the Embedding model at the bottom as in the character editor (embedding-editor.js), here
// IC-Source's (/api/admin/default-model/embedding); "Set for all Characters" hands it to every Character too.
import { createModelDetailsDialog } from "./model-details.js";
import { loadEmbeddingSection } from "./embedding-editor.js";
import { loadModelDetailsSections } from "./image-server-editor.js"; // v0.8.15.174-176: the sections under the AI model's fields (the same file in every screen)
import { followModelIcons, providerFrom } from "./user-icons.js"; // v0.8.19.121: the user's own pictures
import { alignModelChoices, modelChoiceLabel, unknownPrice } from "./model-price.js"; // v0.8.19.50: the price in the pull-down (v0.8.19.53: its columns lined up)

export function installDefaultModel({ t, request }) {
    const $ = (selector) => document.querySelector(selector);
    const select = $("#default-model-select"), button = $("#default-model-apply-all"), message = $("#default-model-message");
    const detailsButton = $("#default-model-details");
    // v0.8.15.79: the dialog's texts are in the shared editor bundle (public/i18n/character-editor; "characterEditor." here).
    const editorT = (key, values) => t(`characterEditor.${key}`, values);
    const detailsDialog = createModelDetailsDialog({ t: editorT, request });
    const apiJson = (url, options = {}) => request(url, options.body === undefined ? options : { ...options, headers: { "Content-Type": "application/json", ...(options.headers ?? {}) } });
    let state = { model: "", models: [] };
    function modelList() { return state.models; }
    followModelIcons(select, providerFrom(modelList)); // v0.8.19.121: plain until a model or its company has a picture
    // As in the Character's own AI model choice: Sakana's two key slots (subscription / pay as you go) are told apart.
    // v0.8.15.152: a local LLM whose server URL is not written yet says so (its URL is entered in [Detailed settings]).
    // v0.8.19.50: the price; a model without one keeps its contract's name (Sakana's two keys)
    // v0.8.19.87 (the pull-downs were not as asked): a local LLM too through modelChoiceLabel, "<name> - Local: <address>" (v0.8.19.61; it had kept "<name> (local:<address>)" here)
    const displayLabel = (model) => `${modelChoiceLabel(model, editorT)}${model.provider === "local" && model.registered === false ? t("characterEditor.modelDetails.notRegistered") : ""}`;
    const show = (text = "", error = false) => { message.textContent = text; message.hidden = !text; message.classList.toggle("error", error); };
    function render() {
        // v0.8.18.5 (the AI model pull-downs in alphabetical order, the local LLMs among them): by the name shown.
        // v0.8.18.13 (the list: by maker, newest and highest first): in the order the server gives (models.json's, a custom AI model after its base)
        const options = [["", t("defaultModel.auto")], ...state.models.map((model) => [model.id, displayLabel(model) + unknownPrice(model, editorT)])];
        if (state.model && !state.models.some((model) => model.id === state.model)) options.push([state.model, t("defaultModel.unavailable", { model: state.model })]);
        select.replaceChildren(...options.map(([value, label]) => { const option = document.createElement("option"); option.value = value; option.textContent = label; return option; }));
        alignModelChoices(select); // v0.8.19.53: the names' columns start at one place
        select.value = state.model;
        button.disabled = !state.model;
        detailsButton.disabled = !state.model;
    }
    async function refresh() {
        try { state = await request("/api/admin/default-model"); render(); if (state.error) show(state.error, true); }
        catch (error) { show(error.message, true); }
    }
    select.addEventListener("change", async () => {
        show();
        try {
            state = await request("/api/admin/default-model", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: select.value }) });
            render();
            const failed = (state.characters ?? []).filter((item) => !item.applied).map((item) => item.name);
            show(failed.length ? t("defaultModel.savedExcept", { names: failed.join(", ") }) : t("defaultModel.saved"), failed.length > 0);
        } catch (error) { show(error.message, true); render(); }
    });
    detailsButton.addEventListener("click", async () => {
        if (!state.model) return;
        show();
        // v0.8.15.78: and its Aux model. v0.8.15.100: this comment had swallowed the closing brace (a syntax error that stopped all of the page's script).
        try {
            // v0.8.15.138 (SA137-03): loaded by the dialog's open (an earlier open still loading then shows nothing).
            // v0.8.15.174: and IC-Source's local image servers under it (image-server-editor.js; written at once).
            // v0.8.15.176: the one loader every screen uses: the Embedding model, the image model (new Characters' default, with [Draw a test picture]), the image servers
            const extra = async () => loadModelDetailsSections({ t: editorT, apiJson, model: state.model, loadEmbeddingSection, imageModelNote: editorT("character.imageModelDefaultNote"), urls: { embedding: "/api/admin/default-model/embedding", imageModel: "/api/admin/default-model/image-model", imageServers: "/api/admin/default-model/image-models", setup: "/api/admin/local-setup" } });
            // v0.8.15.152: after a save the choices are read again (a local LLM's URL may have been written).
            // v0.8.15.156: a saved local LLM URL may end the first-run setup (api-keys.js listens).
            // v0.8.18.11: saved under another name, a custom AI model (given to every Character); a custom one has [Remove]
            const saved = (_details, change = {}) => {
                const skipped = (change.skipped ?? []).map((item) => `${item.name} (${item.reason})`);
                const line = change.created ? editorT("modelDetails.customCreated", { name: change.details?.label ?? "" }) : change.deleted ? editorT("modelDetails.customDeleted") : t("characterEditor.modelDetails.savedDefault");
                show(skipped.length ? `${line}\n${editorT("modelDetails.customSkipped", { names: skipped.join(", ") })}` : line, skipped.length > 0);
                void refresh(); window.dispatchEvent(new CustomEvent("yaori-default-model-details-saved"));
            };
            await detailsDialog.open("/api/admin/default-model/details", saved, { urlFor: (model) => `/api/admin/default-model/details?model=${encodeURIComponent(model)}`, extra, setupUrl: "/api/admin/local-setup", customUrl: "/api/admin/default-model/custom" });
        }
        catch (error) { show(error.message, true); }
    });
    button.addEventListener("click", async () => {
        const label = select.selectedOptions[0]?.textContent ?? state.model;
        if (!state.model || !confirm(t("defaultModel.applyAllConfirm", { model: label }))) return;
        button.disabled = true; show(t("defaultModel.applying"));
        try {
            const result = await request("/api/admin/default-model/apply-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
            const names = (kind) => result.characters.filter((item) => item.result === kind).map((item) => item.name);
            const lines = [];
            if (names("now").length || names("unchanged").length) lines.push(t("defaultModel.appliedNow", { names: [...names("now"), ...names("unchanged")].join(", ") }));
            if (names("pending").length) lines.push(t("defaultModel.appliedPending", { names: names("pending").join(", ") }));
            const failed = result.characters.filter((item) => item.result === "failed");
            if (failed.length) lines.push(t("defaultModel.appliedFailed", { names: failed.map((item) => `${item.name} (${item.error})`).join(", ") }));
            // v0.8.15.75: the settings of the model's entry ([Detailed settings]), applied by each Character on its next start.
            const settingsPending = result.characters.filter((item) => item.settings === "pending").map((item) => item.name);
            const settingsFailed = result.characters.filter((item) => item.settings === "failed");
            if (settingsPending.length) lines.push(t("characterEditor.modelDetails.appliedSettings", { names: settingsPending.join(", ") }));
            if (settingsFailed.length) lines.push(t("characterEditor.modelDetails.appliedSettingsFailed", { names: settingsFailed.map((item) => `${item.name} (${item.settingsError})`).join(", ") }));
            show(lines.join("\n") || t("defaultModel.noCharacters"), failed.length > 0 || settingsFailed.length > 0);
        } catch (error) { show(error.message, true); }
        finally { button.disabled = !state.model; }
    });
    return { refresh };
}
