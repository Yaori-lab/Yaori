// v0.8.19.19 (an image model as a partner to talk with, made by the USER for an image model; 1:1 only):
// the image partners on the Settings page. Akane Chat keeps them (config/image-partners.json); they are read, made and removed
// through its API, reached by /api/chat (chat-settings-proxy.ts: /api/admin/image-partners; v0.8.19.22: by app.js's CHAT_PATHS,
// as the other settings APIs). The partner's chat is in Akane
// Chat's talk list; a message there is the prompt as it is.
// v0.8.19.26: the section is "Ask an image partner directly". The name is no longer typed on the page (a narrow window
// left no room for it): [+ Add] opens a popup with the name, the image model and the picture's width and height (each in its own
// field; both empty: the image model's own size), and [Edit] right of the pull-down opens the same popup to change them at any
// time (PUT /api/admin/image-partners/{id}). as the Characters and the users / personas: the pull-down holds the
// names; the image model (chosen in the popup) and the size are on the line under it.

import { markDialogMode } from "../editor-dialog.js"; // v0.8.19.129: [Add] or [Save]
import { alignModelChoices, COLUMN, priceColumns } from "../model-price.js"; // v0.8.19.133: the image models' prices
import { followModelIcons, followUserIcons, companyOfEntry, userIconButton, userIconUrl } from "../user-icons.js"; // v0.8.19.121
import { OPENAI_IMAGE_SIZES, setSizeFields, showSizeDefault, sizeOfFields, sizeProblem } from "../image-size.js"; // v0.8.22.65: a picture's size, as every screen takes it


// v0.8.19.121: an image partner's own picture, chosen in its popup ([Edit]).
// v0.8.19.122: the product's icon is Akane Chat's own file (/icons/, through /api/chat); Heaven's Door keeps no copy of it.
// v0.8.19.150 (an image partner's default picture is its AI provider's, in the pull-downs too): its own picture, else its
// AI model's company's (user-icons.js, "local" for a local one), else the product's icon of its kind; the pull-down is always drawn
// with them (until 0.8.19.149 only once one partner had a picture of its own).
function partnerPictureUrl(dataOf) { return (option) => partnerPicture(dataOf(), option.value); }
/** v0.8.19.151 (the popup's image model pull-down had no icons): an image model's company for its picture. */
function imageModelCompanyOf(dataOf) { return (id) => companyOfEntry(dataOf().imageModels.find((item) => item.id === id)); } // v0.8.22.61: a router's, its own router's picture
function partnerPicture(data, id) {
    const partner = data.partners.find((item) => item.id === id);
    if (!partner) return "";
    const provider = data.imageModels.find((item) => item.id === partner.imageModel)?.provider;
    return userIconUrl("imagePartner", partner.id, provider) || `/api/chat/icons/image-partner-${provider === "local" ? "local" : "cloud"}.svg`;
}
function editedPartner(dataOf) {
    return () => {
        const id = document.querySelector("#image-partner-id").value, partner = dataOf().partners.find((item) => item.id === id);
        return partner ? { kind: "imagePartner", key: partner.id, name: partner.name } : null;
    };
}

export function installImagePartners({ t, request, showMessage }) {
    const $ = (selector) => document.querySelector(selector);
    let data = { partners: [], imageModels: [] };
    const partnerSize = { width: $("#image-partner-width"), height: $("#image-partner-height") }; // v0.8.22.65: image-size.js
    const say = (text, error = false) => { const node = $("#image-partner-message"); node.textContent = text; node.classList.toggle("error", error); node.hidden = !text; };
    const sayInDialog = (text) => { const node = $("#image-partner-dialog-message"); node.textContent = text; node.classList.toggle("error", Boolean(text)); node.hidden = !text; };
    const option = (value, label) => { const node = document.createElement("option"); node.value = value; node.textContent = label; return node; };
    const modelOf = (id) => data.imageModels.find((item) => item.id === id);
    // v0.8.19.31: a local image model's label already says "(local:<address>)" (Akane Chat names it so)
    const modelLabel = (id) => { const found = modelOf(id); return found ? (found.provider === "local" ? `${found.label} (${found.size})` : `${found.label} (${found.provider}, ${found.size})`) : id; };
    const sizeText = (size) => String(size ?? "").replace("x", "×");
    /** v0.8.19.133: an image model of the pull-down with its price after its name, then its provider and size, as columns. */
    const modelChoice = (item) => {
        const price = priceColumns(item.pricing, (key, values) => t(`characterEditor.${key}`, values));
        return price.length ? [item.label, ...price, ` (${item.provider}, ${item.size})`].join(COLUMN) : modelLabel(item.id);
    };
    const partnerDetail = (item) => item ? `${modelLabel(item.imageModel)} · ${item.size ? sizeText(item.size) : t("imagePartners.modelSize")}` : "";
    const chosen = () => data.partners.find((item) => item.id === $("#image-partner-select").value);
    function currentData() { return data; }
    followUserIcons($("#image-partner-select"), partnerPictureUrl(currentData)); // v0.8.19.121; v0.8.19.150: the provider's, the product's
    followModelIcons($("#image-partner-model"), imageModelCompanyOf(currentData)); // v0.8.19.151
    // v0.8.19.125: [Icon picture] only, with no words about it, at the bottom left of the dialog
    const partnerIcon = userIconButton({ t, target: editedPartner(currentData) });
    $("#image-partner-save").closest(".dialog-actions").prepend(partnerIcon.element);

    function render() {
        const keepPartner = $("#image-partner-select").value;
        $("#image-partner-select").replaceChildren(...(data.partners.length ? data.partners.map((item) => option(item.id, item.name)) : [option("", t("imagePartners.none"))]));
        if (data.partners.some((item) => item.id === keepPartner)) $("#image-partner-select").value = keepPartner;
        $("#image-partner-detail").textContent = partnerDetail(chosen());
        $("#image-partner-add").disabled = !data.imageModels.length;
        $("#image-partner-add").title = data.imageModels.length ? "" : t("imagePartners.noModels");
        $("#image-partner-edit").disabled = !data.partners.length;
        $("#image-partner-delete").disabled = !data.partners.length;
    }
    async function reload() {
        try { data = await request("/api/admin/image-partners"); }
        catch (error) { data = { partners: [], imageModels: [] }; say(error.message, true); }
        render();
    }
    /** The image model chosen: its size in grey in the size fields and its note; its time-out and reference strength in grey. */
    function renderSizeNote() {
        const model = modelOf($("#image-partner-model").value);
        renderPartnerSize(model);
        renderPartnerOptions(model);
    }
    /** v0.8.22.65 (out of renderSizeNote, by role): the model's size in grey (image-size.js), the note: a side left empty takes it; an OpenAI model's three sizes. */
    function renderPartnerSize(model) {
        const size = model?.size ?? "1024x1024";
        const lines = [t("imagePartners.sizeHint", { size: sizeText(size) })];
        if (model?.provider === "openai") lines.push(t("imagePartners.sizeOpenai", { sizes: OPENAI_IMAGE_SIZES.map(sizeText).join(" / ") }));
        $("#image-partner-size-note").textContent = lines.join("\n");
        showSizeDefault(partnerSize, size);
    }
    /** v0.8.19.63 (out of renderSizeNote, by role): the timeout and (an image server's model only) the reference strength, the model's own in grey. */
    function renderPartnerOptions(model) {
        const seconds = model?.timeoutSeconds ?? (model?.provider === "local" ? 7200 : 1800) /* v0.8.19.64 */, local = model?.provider === "local";
        const strength = model?.referenceStrength ?? 0.7;
        $("#image-partner-timeout").placeholder = String(seconds); $("#image-partner-strength").placeholder = String(strength);
        $("#image-partner-strength-field").hidden = !local;
        $("#image-partner-options-note").textContent = [t("imagePartners.timeoutHint", { seconds }), ...(local ? [t("imagePartners.strengthHint", { strength })] : [])].join("\n");
    }
    function openDialog(partner) {
        sayInDialog("");
        $("#image-partner-dialog-title").textContent = partner ? t("imagePartners.editTitle", { name: partner.name }) : t("imagePartners.addTitle");
        $("#image-partner-id").value = partner?.id ?? "";
        $("#image-partner-name").value = partner?.name ?? "";
        fillPartnerModels(partner);
        fillPartnerFields(partner);
        renderSizeNote();
        partnerIcon.render(); // v0.8.19.121: a partner already made (a new one gets its picture once it is saved)
        markDialogMode($("#image-partner-dialog"), !partner, t); // v0.8.19.129
        $("#image-partner-dialog").showModal();
        $("#image-partner-name").focus();
    }
    /** v0.8.22.65 (out of openDialog, by role): the image models to choose, the partner's chosen (one that is gone stays listed: it cannot be saved with it until another is chosen). */
    function fillPartnerModels(partner) {
        const models = data.imageModels.map((item) => option(item.id, modelChoice(item))); // v0.8.19.133: with its price
        if (partner && !modelOf(partner.imageModel)) models.unshift(option(partner.imageModel, partner.imageModel));
        $("#image-partner-model").replaceChildren(...(models.length ? models : [option("", t("imagePartners.noModels"))]));
        if (partner) $("#image-partner-model").value = partner.imageModel;
        alignModelChoices($("#image-partner-model")); // v0.8.19.133
    }
    /** v0.8.22.65 (out of openDialog, by role): the partner's size, timeout and strength in their fields (none: empty, the model's own in grey). */
    function fillPartnerFields(partner) {
        setSizeFields(partnerSize, partner?.size ?? "");
        $("#image-partner-timeout").value = partner?.timeoutSeconds ?? ""; $("#image-partner-strength").value = partner?.referenceStrength ?? ""; // v0.8.19.63
    }
    /** The fields to send, or a message when they cannot be sent (checked again by Akane Chat). */
    function fieldsOf() {
        const name = $("#image-partner-name").value.trim();
        if (!name) return { error: t("imagePartners.needName") };
        const model = modelOf($("#image-partner-model").value);
        const size = partnerSizeOf(model);
        if (size.error) return size;
        const options = partnerOptionsOf(model);
        if (options.error) return options;
        return { body: { name, imageModel: $("#image-partner-model").value, ...size, ...options } };
    }
    /**
     * v0.8.22.65 (out of fieldsOf, by role): the size typed as `width` and `height` ("" both: the model's own), checked as Akane
     * Chat takes a partner's (each side 64 to 2048; an OpenAI model's three sizes: image-size.js sizeProblem, without a best
     * size). A side typed alone takes the model's other side (the grey value; v0.8.19.153 wrote it into the field).
     */
    function partnerSizeOf(model) {
        const size = sizeOfFields(partnerSize);
        if (!size) return { width: "", height: "" };
        const problem = sizeProblem(size, { provider: model?.provider });
        if (problem === "openai") return { error: t("imagePartners.sizeOpenai", { sizes: OPENAI_IMAGE_SIZES.map(sizeText).join(" / ") }) };
        if (problem) return { error: t("imagePartners.needSize") };
        const [width, height] = size.split("x").map(Number);
        return { width, height };
    }
    /** v0.8.19.63 (out of fieldsOf, by role): the timeout (v0.8.19.64: 1 whole second or more, no upper bound) and the strength (above 0, at most 1; sent only for an image server's model), or { error }. */
    function partnerOptionsOf(model) {
        const timeout = $("#image-partner-timeout").value.trim(), strength = model?.provider === "local" ? $("#image-partner-strength").value.trim() : "";
        if (timeout && !(/^\d+$/u.test(timeout) && Number(timeout) >= 1 && Number.isSafeInteger(Number(timeout)))) return { error: t("imagePartners.needTimeout") };
        if (strength && !(Number(strength) > 0 && Number(strength) <= 1)) return { error: t("imagePartners.needStrength") };
        return { timeoutSeconds: timeout ? Number(timeout) : "", referenceStrength: strength ? Number(strength) : "" };
    }
    $("#image-partner-model").addEventListener("change", renderSizeNote);
    $("#image-partner-select").addEventListener("change", () => { $("#image-partner-detail").textContent = partnerDetail(chosen()); });
    $("#image-partner-add").addEventListener("click", () => openDialog(null));
    $("#image-partner-edit").addEventListener("click", () => { const partner = chosen(); if (partner) openDialog(partner); });
    $("#image-partner-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const fields = fieldsOf();
        if (fields.error) { sayInDialog(fields.error); return; }
        const id = $("#image-partner-id").value;
        $("#image-partner-save").disabled = true;
        try {
            const { partner } = id
                ? await request(`/api/admin/image-partners/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(fields.body) })
                : await request("/api/admin/image-partners", { method: "POST", body: JSON.stringify(fields.body) });
            $("#image-partner-dialog").close();
            await reload();
            $("#image-partner-select").value = partner.id;
            $("#image-partner-detail").textContent = partnerDetail(chosen());
            say(id ? t("imagePartners.saved", { name: partner.name }) : t("imagePartners.made", { name: partner.name }));
        } catch (error) { sayInDialog(error.message); showMessage?.(""); }
        finally { $("#image-partner-save").disabled = false; }
    });
    $("#image-partner-delete").addEventListener("click", async () => {
        const partner = chosen();
        if (!partner || !window.confirm(t("imagePartners.confirmDelete", { name: partner.name }))) return;
        try {
            await request(`/api/admin/image-partners/${encodeURIComponent(partner.id)}`, { method: "DELETE" });
            await reload();
            say(t("imagePartners.deleted", { name: partner.name }));
        } catch (error) { say(error.message, true); }
    });
    window.addEventListener("focus", () => { if (!$("#image-partner-dialog").open) void reload(); });
    return { reload, render };
}
