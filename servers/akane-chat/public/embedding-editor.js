// v0.8.15.125: the Embedding model is chosen in the AI model's details too, so that a local LLM can be chosen once it is ready — the Embedding models, as a section at the bottom of [Detailed settings] (model-details.js
// `options.extra`). Read from and saved to `url`; [Check connection] tries the checked ones at once (`${url}/check`; nothing
// written). Every text is set as text, never HTML. v0.8.15.127: every checked one is used (its own vectors, searched
// together). v0.8.15.135: the title and its explanations are rows like the others (model-details-help).
// Used by the character editor (the Character's own), the settings (IC-Source's, /api/admin/default-model/embedding),
// Heaven's Door's editor and Gold Experience's creation form (v0.8.15.137), which ship this same file.
//
// v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models are an attribute of
// the AI model whose [Detailed settings] this is (`model`), like its Aux model, chosen from the list of models.json:
// - "Use the default" (the same company's model with 1536 dimensions, else a local LLM, else a registered key's), or the
//   checked ones (none checked: none);
// - v0.8.15.141: with the default, only what it is is shown; without it, the whole list and the local LLMs
//   (no [Show all]). A local model of the list takes its server's URL and its number of dimensions; one added here its
//   model name and key variable too (any number can be added).
// - v0.8.15.142 (a floor per Embedding model, written in models.json per model and changeable on the screen next to the dimensions): each model of the list has its recall floor beside its dimensions (0 to 1; models.json
//   recallFloor), sent as `recallFloors` by ID.
// v0.8.16.2 (the Embedding model made a collapsible like ▶ Cognition / Memory, with a [Detailed settings] button beside each model where the
// floor field was): the section is a collapsible ▶ EmbeddingModel; each row of the
// list is its checkbox and name with [Detailed settings] on the right, which opens a dialog on top (image-server-editor.js
// openSubDialog) holding that model's floor and, for a local LLM, its URL, dimensions, model name and key variable,
// [Check connection] for that model alone and [Remove]. The local LLMs' own fieldsets (141) are gone; "+ Add local LLM" opens
// the same dialog for a new one.
// v0.8.19.152 (that dialog was the old way): [Add local LLM] opens the window of the local AI models (local-servers.js,
// "Add local AI models", image-server-editor.js localAddButton); a local LLM is no longer typed in here (a URL, a model name, a key
// variable); one set up there is in the list once that window closes (T320: readAgainWhenLocalServersClose, takeSaved).
import { localAddButton, openSubDialog, subField, localSetupPanel } from "./image-server-editor.js";
import { readAgainWhenLocalServersClose } from "./image-server-editor.js"; // T320: the window of the local AI models closed
import { mergedWithSaved } from "./image-server-editor.js"; // A85-03: the one rule of a list read again
import { localModelLabel } from "./local-label.js"; // v0.8.19.31
import { priceText } from "./model-price.js"; // v0.8.19.133: each with its price
import { iconElement, loadUserIcons, companyOfEntry, onUserIconsChange, userIconUrl } from "./user-icons.js"; // v0.8.19.151

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const input = (value, placeholder, type = "text") => { const node = el("input"); node.type = type; node.value = value ?? ""; if (placeholder) node.placeholder = placeholder; node.spellcheck = false; node.autocomplete = "off"; return node; };
const checkbox = (checked) => { const node = el("input"); node.type = "checkbox"; node.checked = checked; return node; };
/** v0.8.19.151: an Embedding model's picture (its own, else its company's; a local one "local"). */
function embeddingPicture(entry) { return userIconUrl("model", entry.id, companyOfEntry(entry)); } // v0.8.22.61: a router's, its own router's picture
/**
 * v0.8.19.151 (each Embedding model of the list, shown when "use the default" is unchecked, with its icon): a picture
 * before the name, as the pull-downs' rows; while none of the list has a picture nothing is added (a plain list, as a pull-down
 * stays a plain <select>); one without a picture among ones with keeps the place empty, so the names stay in line.
 */
function embeddingIcons(entries) {
    const any = entries.some((entry) => embeddingPicture(entry));
    return (entry) => {
        if (!any) return "";
        const src = embeddingPicture(entry);
        return src ? Object.assign(iconElement(src, entry.label), { className: "avatar embedding-choice-icon" }) : el("span", "embedding-choice-icon");
    };
}
// v0.8.15.143: a sparse model (BGE-M3 sparse; docs SPARSE-EMBEDDING-API) is a server the user runs too: registered by its
// URL in the same section, without dimensions (its weights are per token).
const isSparse = (entry) => entry.provider === "sparse";
// v0.8.19.191 (two keys from one computation): a sparse model's [Detailed settings] has [Use dense vectors too] (models.json dense, written true
// or false) and, beside it, the dense vector's own floor (denseRecallFloor); the list names such a model with "+ dense".
/** The checkbox and the floor of a sparse model's dense vector, made once with its other fields (none for another model). */
function denseControls(entry) {
    if (!isSparse(entry)) return {};
    const floor = input(String(entry.denseRecallFloor ?? DEFAULT_RECALL_FLOOR), String(DEFAULT_RECALL_FLOOR), "number");
    floor.min = "0"; floor.max = "1"; floor.step = "0.01"; floor.className = "embedding-floor";
    return { dense: checkbox(entry.dense === true), denseFloor: floor };
}
/** What a sparse model's dense fields send: dense (true or false) and, while it is on, the floor typed (checked by the server). */
function denseOfItem(item) {
    if (!item.dense) return {};
    const floor = item.denseFloor.value.trim();
    return { dense: item.dense.checked, ...(item.dense.checked && floor !== "" ? { denseRecallFloor: Number(floor) } : {}) };
}
/** The fields of [Detailed settings] for a sparse model's dense vector: the checkbox, then its floor (shown while it is on). */
function denseFields(t, item) {
    if (!item?.dense) return [];
    const row = el("label", "embedding-choice"); row.append(item.dense, el("span", "", t("embedding.dense")));
    const help = el("p", "form-note", t("embedding.denseHint"));
    const floor = subField(t, "embedding.denseFloor", item.denseFloor, "embedding.denseFloorHint");
    const shown = () => { floor.hidden = !item.dense.checked; };
    item.dense.onchange = shown; shown(); // one listener, whichever dialog shows it
    return [row, help, floor];
}
/** A dense floor that is not a number from 0 to 1 while the dense vector is on stops [OK] with its model's name. */
function denseFloorProblem(t, item, name) {
    if (!item?.dense?.checked) return null;
    const value = item.denseFloor.value.trim() === "" ? Number.NaN : Number(item.denseFloor.value);
    return Number.isFinite(value) && value >= 0 && value <= 1 ? null : t("embedding.denseFloorInvalid", { name });
}
/** The dense fields put back as they were before [Detailed settings] (cancelled). */
function restoreDense(item, was) {
    if (!item.dense) return;
    item.dense.checked = was.dense === true;
    item.denseFloor.value = String(was.denseRecallFloor ?? item.entry.denseRecallFloor ?? DEFAULT_RECALL_FLOOR);
}
/** The name of a sparse model using its dense vector, with "+ dense" (embedding.withDense); another model's name as it is. */
const denseName = (entry, name, t) => (isSparse(entry) && entry.dense === true ? t("embedding.withDense", { name }) : name);
/** v0.8.19.191: the line of a check that worked: a sparse model's tokens (and its dense vector's dimensions), else the dimensions. */
function checkOkLine(t, answer) {
    if (typeof answer.tokens !== "number") return t("embedding.checkOk", { model: answer.model, dimensions: answer.dimensions, ms: answer.ms });
    if (answer.dimensions > 0) return t("embedding.checkOkHybrid", { model: answer.model, tokens: answer.tokens, dimensions: answer.dimensions, ms: answer.ms });
    return t("embedding.checkOkSparse", { model: answer.model, tokens: answer.tokens, ms: answer.ms });
}
const isLocal = (entry) => entry.provider === "openai-compatible" || isSparse(entry);
/** v0.8.15.142: the specification's floor, for a model without one written (recall-floor.ts RECALL_SIMILARITY_FLOOR). */
/** v0.8.19.74: an Embedding model's time-out when its entry has none (models-file.ts EMBEDDING_TIMEOUT_SECONDS). */
const DEFAULT_EMBEDDING_TIMEOUT_SECONDS = 300;
const DEFAULT_RECALL_FLOOR = 0.22;

/** The answer about AI model `model`'s Embedding models (from `url`), and its list as saved: the one waiting for the next start, else the one in use. */
const savedList = async (apiJson, url, model) => {
    const data = await apiJson(`${url}?model=${encodeURIComponent(model)}`);
    return { data, list: data.pending ?? data.current };
};

/** v0.8.15.140 (SA139-03): the default ones as the server worked them out for this AI model (also when it names its own). */
const defaultIdsOf = (list) => (Array.isArray(list.defaultIds) ? list.defaultIds : list.defaulted ? list.ids : []);

/** Reads the Embedding models of AI model `model` (from `url`), then gives model-details.js its section. */
export async function loadEmbeddingSection({ t, apiJson, url, model, setupUrl = null }) {
    const { data, list: start } = await savedList(apiJson, url, model);
    return {
        /** `stale()` (v0.8.15.128): true once the dialog showing this section has closed or been opened again. */
        render(box, { stale = () => false } = {}) {
            // The local models as typed (the list's ones, then the ones added here); each keeps its ID and its inputs (their
            // values stay while the list is drawn again; the dialog on top shows the same inputs).
            // v0.8.15.141 (a Qwen3-Embedding frame needs only the server's URL, and entering the dimensions is handier): a
            // local model of the list takes its server's URL and its number of dimensions only (its model name and key variable
            // stay as written). v0.8.19.152: none is added here any more.
            const localItem = (entry) => {
                const dimensions = input(entry.dimensions ?? "", entry.size ? String(entry.size) : "", "number"); dimensions.min = "1"; dimensions.max = "65536";
                return { entry, baseUrl: input(entry.baseUrl, isSparse(entry) ? "http://127.0.0.1:8090" : entry.vision === true ? "http://127.0.0.1:8095/v1" : "http://127.0.0.1:11434/v1"), dimensions, ...denseControls(entry) }; // v0.8.19.191; T162: a local model of pictures is llama-server's
            };
            const locals = start.entries.filter(isLocal).map((entry) => localItem(entry));
            const others = start.entries.filter((entry) => !isLocal(entry));
            const useDefault = checkbox(start.defaulted);
            const boxes = new Map();
            const listBox = el("div", "embedding-choices");
            // v0.8.19.31: a local one as "(local:<address>)" (only shown; its name in models.json is kept)
            const nameOf = (entry) => { const name = isLocal(entry) ? localModelLabel(entry.label, entry.baseUrl) : entry.label; const named = denseName(entry, name, t); return entry.shownDimensions ? `${named} (${t("embedding.dims", { n: entry.shownDimensions })})` : named; }; // v0.8.19.191: "+ dense"
            // The list's ones keep their names, models and key variables.
            const localEntryOf = (item) => {
                const modelName = item.entry.model;
                const apiKeyEnv = item.entry.apiKeyEnv ?? "";
                const sparse = isSparse(item.entry);
                return { id: item.entry.id, label: item.entry.label, provider: sparse ? "sparse" : "openai-compatible", model: modelName,
                    ...(item.entry.size && !sparse ? { size: item.entry.size } : {}), ...(item.baseUrl.value.trim() ? { baseUrl: item.baseUrl.value.trim() } : {}),
                    ...(apiKeyEnv ? { apiKeyEnv } : {}), ...(item.dimensions.value.trim() && !sparse ? { dimensions: Number(item.dimensions.value) } : {}), ...denseOfItem(item) }; // v0.8.19.191
            };
            const registered = (item) => Boolean(item.baseUrl.value.trim());
            // v0.8.15.144 (SA1431-01 of the static analysis of v0.8.15.143.1): a local model as typed, nothing of the loaded one
            // kept beside it, so a URL or dimensions cleared on the screen are cleared in the list, [Check connection] and the save alike.
            const localEntries = () => locals.map((item) => {
                const entry = localEntryOf(item);
                return { ...entry, own: item.entry.own === true, available: registered(item), ...(entry.dimensions ?? entry.size ? { shownDimensions: entry.dimensions ?? entry.size } : {}),
                    ...(item.entry.recallFloor === undefined ? {} : { recallFloor: item.entry.recallFloor }),
                    ...(item.entry.timeoutSeconds === undefined ? {} : { timeoutSeconds: item.entry.timeoutSeconds }) };
            });
            const entries = () => [...others, ...localEntries()];
            const checkedIds = () => entries().filter((entry) => boxes.get(entry.id)?.checked && entry.model).map((entry) => entry.id);
            for (const entry of [...others, ...locals.map((item) => item.entry)]) boxes.set(entry.id, checkbox(start.ids.includes(entry.id)));
            // v0.8.15.142: each model's recall floor, made once per model (it keeps its value while the list is drawn again).
            const floors = new Map();
            const floorInput = (entry) => {
                if (!floors.has(entry.id)) {
                    const node = input(String(entry.recallFloor ?? DEFAULT_RECALL_FLOOR), String(DEFAULT_RECALL_FLOOR), "number");
                    node.min = "0"; node.max = "1"; node.step = "0.01"; node.className = "embedding-floor";
                    floors.set(entry.id, node);
                }
                const node = floors.get(entry.id);
                node.setAttribute("aria-label", t("embedding.floorOf", { name: nameOf(entry) }));
                return node;
            };
            // v0.8.19.74: each model's time-out, made once per model as its floor is.
            const timeoutsShown = new Map();
            const timeoutInput = (entry) => {
                if (!timeoutsShown.has(entry.id)) {
                    const node = input(String(entry.timeoutSeconds ?? DEFAULT_EMBEDDING_TIMEOUT_SECONDS), String(DEFAULT_EMBEDDING_TIMEOUT_SECONDS), "number");
                    node.min = "1"; node.step = "1"; node.inputMode = "numeric"; node.className = "embedding-timeout";
                    timeoutsShown.set(entry.id, node);
                }
                return timeoutsShown.get(entry.id);
            };
            /** v0.8.19.74: the time-outs changed, by ID; one that is not a whole number of 1 or more stops [Save] with its model's name. */
            const timeouts = () => Object.fromEntries(entries().flatMap((entry) => {
                if (!timeoutsShown.has(entry.id)) return [];
                const node = timeoutInput(entry);
                const value = node.value.trim() === "" ? Number.NaN : Number(node.value);
                if (!Number.isSafeInteger(value) || value < 1) throw new Error(t("embedding.timeoutInvalid", { name: nameOf(entry) }));
                return value === (entry.timeoutSeconds ?? DEFAULT_EMBEDDING_TIMEOUT_SECONDS) ? [] : [[entry.id, value]];
            }));
            /** The floors typed, by ID (v0.8.15.142); one that is not a number from 0 to 1 stops [Save] with its model's name. */
            const recallFloors = () => Object.fromEntries(entries().map((entry) => {
                const node = floorInput(entry);
                const value = node.value.trim() === "" ? Number.NaN : Number(node.value);
                if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(t("embedding.floorInvalid", { name: nameOf(entry) }));
                return [entry.id, value];
            }));
            const result = el("div", "venue-check embedding-check"); result.hidden = true; result.setAttribute("role", "status");
            const show = (text, ok) => { result.textContent = text; result.hidden = false; result.classList.toggle("success", ok); result.classList.toggle("error", !ok); };
            /** One model asked (`${url}/check`); the line to show and whether it works. */
            const checkOne = async (entry) => {
                try {
                    const { available: _a, own: _o, shownDimensions: _s, ...body } = entry;
                    const reply = await apiJson(`${url}/check`, { method: "POST", body: JSON.stringify(body) });
                    const answer = reply.check;
                    let line = answer.ok ? checkOkLine(t, answer) // v0.8.19.191: a sparse model's dense vector too
                        : answer.reason === "no_running_character" ? t("embedding.checkNoCharacter")
                        : answer.starting ? t("embedding.checkStarting") // v0.8.22.95 (T81): a sparse server loading its model
                        : t("embedding.checkFailed", { message: answer.message });
                    // v0.8.15.138 (SA137-02): a check made through another running Character says which.
                    if (reply.via?.name) line += ` ${t("embedding.checkVia", { name: reply.via.name })}`;
                    return { ok: answer.ok, line };
                } catch (error) { return { ok: false, line: t("embedding.checkFailed", { message: error.message }) }; }
            };
            /** What stops [OK] of [Detailed settings]: the floor, the time-out (v0.8.19.74), a sparse model's dense floor (v0.8.19.191); null: none. */
            const detailsProblem = (entry, item) => {
                const floor = floorInput(entry).value.trim() === "" ? Number.NaN : Number(floorInput(entry).value);
                if (!Number.isFinite(floor) || floor < 0 || floor > 1) return t("embedding.floorInvalid", { name: nameOf(entry) });
                const seconds = timeoutInput(entry).value.trim() === "" ? Number.NaN : Number(timeoutInput(entry).value);
                if (!Number.isSafeInteger(seconds) || seconds < 1) return t("embedding.timeoutInvalid", { name: nameOf(entry) });
                return denseFloorProblem(t, item, nameOf(entry));
            };
            /**
             * v0.8.16.2: [Detailed settings] of one Embedding model (a dialog on top): its floor; a local LLM's URL and dimensions; [Check connection]
             * for it alone. Cancelled, the fields go back to what they were.
             */
            const openDetails = async (entry, item = null) => {
                const before = item ? JSON.stringify({ ...localEntryOf(item), floor: floorInput(entry).value }) : floorInput(entry).value;
                const timeoutBefore = timeoutInput(entry).value; // v0.8.19.74
                const ok = await openSubDialog({ t, id: "embedding-details-dialog", title: t("embedding.detailsTitle", { name: nameOf(entry) }), okLabel: t("common.ok"), build(body) {
                    if (item) {
                        if (isSparse(item.entry)) body.append(subField(t, "embedding.baseUrl", item.baseUrl, "embedding.sparseUrlHint"));
                        else body.append(subField(t, "embedding.baseUrl", item.baseUrl, "embedding.baseUrlHint"), subField(t, "embedding.dimensions", item.dimensions, "embedding.dimensionsHint"));
                    }
                    body.append(subField(t, "embedding.floor", floorInput(entry), "embedding.floorHint"));
                    body.append(...denseFields(t, item)); // v0.8.19.191: a sparse model's dense vector after its floor (none for another model)
                    body.append(subField(t, "embedding.timeout", timeoutInput(entry), "embedding.timeoutHint")); // v0.8.19.74
                    // v0.8.16.3: a listed local model (Qwen3-Embedding by its tag, BGE-M3 sparse) set up on this PC from here; done, its URL goes into the field
                    if (item) {
                        const kind = isSparse(item.entry) ? "sparse" : /^qwen3-embedding:/u.test(String(item.entry.model)) ? "embedding" : null;
                        const setup = kind ? localSetupPanel({ t, apiJson, setupUrl, kind, fixed: { tag: item.entry.model }, onUrl: (serverUrl) => { item.baseUrl.value = serverUrl; } }) : null;
                        if (setup) body.append(setup);
                    }
                    const line = el("p", "form-note embedding-detail-result"); line.hidden = true;
                    const check = el("button", "small-button", t("embedding.check")); check.type = "button";
                    check.addEventListener("click", async () => {
                        const current = item ? localEntries().find((one) => one.id === item.entry.id) ?? { ...localEntryOf(item), available: registered(item) } : entry;
                        if (item && !registered(item)) { line.hidden = false; line.classList.add("is-error"); line.textContent = t("embedding.notRegistered"); return; }
                        check.disabled = true; line.hidden = false; line.classList.remove("is-error"); line.textContent = t("embedding.checking");
                        const answer = await checkOne(current);
                        if (stale()) return;
                        line.textContent = answer.line; line.classList.toggle("is-error", !answer.ok);
                        check.disabled = false;
                    });
                    const actions = el("div", "image-server-actions"); actions.append(check);
                    body.append(actions, line);
                    return { submit: () => detailsProblem(entry, item) ?? true };
                } });
                if (!ok) {
                    if (item) { const was = JSON.parse(before); item.baseUrl.value = was.baseUrl ?? ""; item.dimensions.value = was.dimensions === undefined ? "" : String(was.dimensions); floorInput(entry).value = was.floor; restoreDense(item, was); }
                    else floorInput(entry).value = before;
                    timeoutInput(entry).value = timeoutBefore;
                }
                sync(false);
            };
            const renderList = () => {
                listBox.replaceChildren();
                const icon = embeddingIcons(entries()); // v0.8.19.151: each with its picture
                for (const entry of entries()) {
                    const box = boxes.get(entry.id);
                    const row = el("div", "embedding-choice-row");
                    const label = el("label", "embedding-choice"); label.append(box, icon(entry), el("span", "", nameOf(entry) + priceText(entry.pricing, t))); // v0.8.19.133: with its price
                    if (!entry.available) {
                        label.classList.add("unavailable");
                        label.append(el("span", "form-note embedding-no-key", t(isLocal(entry) ? "embedding.notRegistered" : "embedding.noKey")));
                    }
                    const details = el("button", "small-button", t("modelDetails.open")); details.type = "button";
                    const item = locals.find((one) => one.entry.id === entry.id) ?? null;
                    details.addEventListener("click", () => openDetails(entry, item));
                    row.append(label, details);
                    listBox.append(row);
                }
                const addRow = el("div", "embedding-actions embedding-add-row"); addRow.append(localAddButton(t, "embedding.localAdd")); // v0.8.19.152: the window of the local AI models
                listBox.append(addRow);
            };
            void loadUserIcons(); onUserIconsChange(renderList, listBox); // v0.8.19.151: drawn again with the pictures
            /** What is sent: the AI model, its Embedding models ("default" or the checked IDs) and the local models. */
            const sentLocals = () => locals;
            const typed = () => {
                const sent = new Set([...others.map((entry) => entry.id), ...sentLocals().map((item) => item.entry.id)]);
                return { model, embedding: useDefault.checked ? "default" : checkedIds(), localModels: sentLocals().map(localEntryOf),
                    recallFloors: Object.fromEntries(Object.entries(recallFloors()).filter(([id]) => sent.has(id))),
                    ...(() => { const changed = Object.fromEntries(Object.entries(timeouts()).filter(([id]) => sent.has(id))); return Object.keys(changed).length ? { timeouts: changed } : {}; })() };
            };
            let initial = JSON.stringify(typed());
            const defaultLine = el("p", "form-note embedding-current");
            const check = el("button", "small-button", t("embedding.check")); check.type = "button";
            /** The ones tried by [Check connection]: the checked ones, or the default ones in use. */
            // v0.8.15.140 (SA139-03): the default as the server worked it out for this AI model (also when it names its own).
            let defaultIds = defaultIdsOf(start); // A85-03: taken again when the window of the local AI models closes
            const tried = () => (useDefault.checked ? entries().filter((entry) => defaultIds.includes(entry.id)) : entries().filter((entry) => boxes.get(entry.id)?.checked));
            check.addEventListener("click", async () => {
                const list = tried();
                check.disabled = true; show(t("embedding.checking"), true); result.classList.remove("success");
                const lines = [];
                let allOk = true;
                for (const entry of list) {
                    // v0.8.15.128 (E1271-01): the dialog closed meanwhile — the models not tried yet are not asked.
                    if (stale()) return;
                    const answer = await checkOne(entry);
                    allOk &&= answer.ok;
                    lines.push(list.length > 1 ? t("embedding.checkLine", { name: nameOf(entry), result: answer.line }) : answer.line);
                }
                if (stale()) return;
                show(lines.join("\n"), allOk);
                refresh(false);
            });
            /** The list, the default line and the buttons. */
            const refresh = (hideResult = true) => {
                for (const [id, box] of boxes) {
                    const entry = entries().find((item) => item.id === id);
                    box.disabled = useDefault.checked || (entry ? !entry.available && !box.checked : true);
                }
                const defaults = entries().filter((entry) => defaultIds.includes(entry.id)).map(nameOf);
                defaultLine.textContent = useDefault.checked ? (defaults.length ? t("embedding.defaultIs", { models: defaults.join(", ") }) : t("embedding.defaultNone")) : "";
                defaultLine.hidden = !useDefault.checked;
                // v0.8.15.141 (with the default in use no Show-all checkbox; without it everything is shown): the
                // default shows only what it is; choosing shows the whole list and the local LLMs.
                listBox.hidden = useDefault.checked;
                renderList();
                check.disabled = tried().length === 0;
                if (hideResult) result.hidden = true;
            };
            const sync = (hideResult = true) => refresh(hideResult);
            /**
             * T320 (a server set in the window of the local AI models, opened from here, stayed "not registered" until the dialog was
             * opened again, and [Save] wrote the old rows back over its URL): once that window closes, the URLs saved meanwhile are read
             * again; a local model whose URL on the screen is still the one read when the dialog opened takes the saved one. A URL typed
             * here is kept. Read while this dialog shows the section; a failure is said where [Check connection] says its result, and
             * [Save] waits for a read on its way and is refused while the last one failed (readAgainWhenLocalServersClose).
             */
            const pendingNote = el("p", "form-note model-details-pending", t("embedding.pendingNote")); pendingNote.hidden = !data.pending;
            let lastRead = { ids: new Set(start.ids), defaulted: start.defaulted }; // T311 (A831-03): the choice as last read
            // not changed here since it was read: what the screen sends of it is what it sends of the entry read (mergedWithSaved)
            const asRead = (item) => JSON.stringify(localEntryOf(item)) === JSON.stringify(localEntryOf(localItem(item.entry)));
            /**
             * T320: a local model's URL saved meanwhile, where the URL on the screen is still the one read (also when another field of
             * it, as its number of dimensions, was changed here: the server set up in the window is its URL).
             */
            const takeUrls = (now) => {
                for (const item of locals) {
                    const saved = now.entries.find((entry) => entry.id === item.entry.id);
                    if (!saved || item.baseUrl.value.trim() !== (item.entry.baseUrl ?? "").trim()) continue;
                    item.baseUrl.value = saved.baseUrl ?? "";
                    item.entry = { ...item.entry, baseUrl: saved.baseUrl };
                }
            };
            /**
             * A85-03 (what the section was opened with, all of it, as a new opening would read it): first the saved URLs (takeUrls); then
             * local models saved meanwhile come in (in the saved order), one not changed here at all takes what is saved or goes when no
             * longer saved, one changed here keeps the rest of what is on the screen; the others (their keys); each with its box.
             */
            const takeEntries = (now) => {
                takeUrls(now);
                locals.splice(0, locals.length, ...mergedWithSaved(locals, now.entries.filter(isLocal), { idOf: (item) => item.entry.id, unchanged: asRead, make: localItem }));
                others.splice(0, others.length, ...now.entries.filter((entry) => !isLocal(entry)));
                for (const id of [...boxes.keys()]) if (!entries().some((entry) => entry.id === id)) boxes.delete(id);
                for (const entry of entries()) if (!boxes.has(entry.id)) { const box = checkbox(now.ids.includes(entry.id)); box.onchange = () => sync(); boxes.set(entry.id, box); }
            };
            /**
             * A831-03: the choice saved meanwhile (a model removed in that window): a box left here as it was read takes the saved one;
             * one changed here keeps what was chosen; the saved one is what is compared next time. A85-03: the default ones.
             */
            const takeChoice = (now) => {
                for (const [id, box] of boxes) if (box.checked === lastRead.ids.has(id)) box.checked = now.ids.includes(id);
                if (useDefault.checked === lastRead.defaulted) useDefault.checked = now.defaulted;
                lastRead = { ids: new Set(now.ids), defaulted: now.defaulted };
                defaultIds = defaultIdsOf(now);
            };
            const takeSaved = ({ data: read, list: now }) => {
                pendingNote.hidden = !read.pending; // "used from the next start" as a new opening would say it
                const untouched = JSON.stringify(typed()) === initial; // nothing changed here since the last read: that is what was saved
                takeEntries(now);
                takeChoice(now);
                if (untouched) initial = JSON.stringify(typed());
                sync(false);
            };
            const again = readAgainWhenLocalServersClose({ stale, read: () => savedList(apiJson, url, model), take: takeSaved, said: (error) => show(error.message, false) });
            for (const box of boxes.values()) box.onchange = () => sync();
            useDefault.addEventListener("change", () => sync());
            // v0.8.16.2: the section is a collapsible, like ▶ Cognition / Memory of the Character's editor (closed at first; its title is the summary).
            const section = el("details", "settings-details embedding-section");
            section.append(el("summary", "", t("embedding.title")));
            const inner = el("div", "model-details-row embedding-inner");
            const heading = el("div");
            heading.append(el("span", "form-note model-details-help", t("embedding.note")), el("span", "form-note model-details-help", t("embedding.chooseNote")), el("span", "form-note model-details-help", t("embedding.noneNote")),
                el("span", "form-note model-details-help", t("modelPrice.embeddingNote"))); // v0.8.19.133: what the prices are
            inner.append(heading);
            inner.append(pendingNote); // A85-03: made always, shown while there is a change waiting (taken again by takeSaved)
            const defaultLabel = el("label", "embedding-choice"); defaultLabel.append(useDefault, el("span", "", t("embedding.useDefault")));
            const actions = el("div", "embedding-actions"); actions.append(check);
            inner.append(defaultLabel, defaultLine, listBox, actions, result);
            section.append(inner);
            box.append(section);
            sync();
            return {
                /**
                 * Saved only when changed; a refusal (the server's check) stops the dialog's [Save] with its reason. True when
                 * it was saved; v0.8.15.138 (SA137-01): what was saved is then the starting point.
                 */
                async save({ keepChoice = false } = {}) {
                    await again.ready(); // T320: the URLs saved by the window read first (a failed read refuses the save)
                    // v0.8.18.11: a custom AI model being made takes the choice (values()); the AI model it is made from keeps its own
                    const body = keepChoice ? { ...typed(), embedding: JSON.parse(initial).embedding } : typed();
                    const text = JSON.stringify(body);
                    if (text === initial) return false;
                    await apiJson(url, { method: "PUT", body: text });
                    initial = text;
                    return true;
                },
                /** v0.8.18.11: the choice ("default" or the checked ids), for a custom AI model made in the dialog. */
                values() { return { embedding: typed().embedding }; },
            };
        },
    };
}
