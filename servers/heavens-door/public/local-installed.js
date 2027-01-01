// "On this PC" of the window "Add local AI models" (the SSD fills up, and a local AI model no longer used is to be removed from the
// window): what Yaori's setups put on this PC (Akane Chat's /api/admin/local-installed: servers/local/setup/installed.js, with who uses
// each item), one row each with its role, its state and its size as measured on the disk, the disks' room and Yaori's share of it.
// Items are checked and [Remove the chosen ones] asks first (what goes, what it frees; for an AI model a Character or the settings
// use, what to use instead; for one Yaori has no record of putting there, a second confirmation), then removes them
// (/api/admin/local-installed/remove). A file another item shares cannot be chosen alone: it goes with the last item that uses it.
// [Check for updates] is the updates' (local-updates.js). The same file in Akane Chat and Heaven's Door. Every text is set as text.
import { gbText } from "./auto-setup.js"; // a size in the window's words, as [Auto setup] says it
import { namesJoined as joined } from "./local-status.js"; // names joined as the screen's language joins them

const sum = (items) => items.reduce((total, item) => total + item.bytes, 0);
const roleKey = (role) => `installedRole${role[0].toUpperCase()}${role.slice(1)}`;

/** An item's name as the window says it (a version kept to go back to says so). */
export function itemName(w, item) {
    const name = item.nameKey ? w(item.nameKey) : item.name;
    return item.version === "previous" ? w("installedPreviousName", { name }) : name;
}
/** The names of the users of an item (a Character by its name; the settings' default AI model by the window's word). */
function userNames(w, users) {
    return joined([...new Set(users.map((user) => (user.kind === "setting" ? w("installedUserDefault") : user.name)))]);
}
/** Whether a removal of the item switches its users first (they speak or draw with it), or takes it out of their Embedding models. */
const switching = (item) => item.users.some((user) => user.use === "llm" || user.use === "image");
const searching = (item) => item.users.some((user) => user.use === "embedding" || user.use === "sparse");
const inUse = (item) => item.inUse || item.users.length > 0;
/** The state tags of an item: [{ text, warn }] (used, kept to go back to, going with others, no record, not in the shipped list, not used). */
function itemTags(w, item, items) {
    const tags = [];
    if (item.kind === "part") tags.push({ text: w("installedTagWith", { names: joined(item.sharedBy.map((id) => itemName(w, items.find((one) => one.id === id) ?? { name: id }))) }) });
    else if (item.users.length) tags.push({ text: w("installedTagUsedBy", { names: userNames(w, item.users) }) });
    else if (item.inUse) tags.push({ text: w("installedTagUsed") });
    else if (item.version === "previous") tags.push({ text: w("installedTagPrevious") });
    if (!item.recorded) tags.push({ text: w("installedTagNoRecord"), warn: true });
    if (!item.listed) tags.push({ text: w(item.kind === "image" ? "installedTagUnlistedImage" : "installedTagUnlisted"), warn: true }); // an image model: one of one's own too (its URL or file)
    if (!tags.length || (!item.listed && item.recorded && !inUse(item) && item.kind !== "part")) tags.push({ text: w("installedTagUnused") });
    return tags;
}
/** Whether an item can be checked: a shared part goes with its users, a program a server runs from stays. */
export const choosable = (item) => item.kind !== "part" && item.version !== "used";
/** What removing the items `ids` takes: the items, the shared parts all of whose users go with them, and the bytes freed on each disk. */
export function removalOf(items, ids) {
    const chosen = items.filter((item) => ids.includes(item.id));
    const parts = items.filter((item) => item.kind === "part" && item.sharedBy.every((id) => ids.includes(id)));
    const gone = [...chosen, ...parts];
    const freed = new Map();
    for (const item of gone) freed.set(item.disk, (freed.get(item.disk) ?? 0) + item.bytes);
    return { chosen, parts, bytes: sum(gone), freed };
}

/** What can be used instead of an item removed with the items `chosen`: not one that only the items removed serve (its `key`). */
function replacementsLeft(item, chosen, items) {
    const serves = (one, key) => (one.uses ?? []).some((use) => use.key === key);
    const goes = (key) => chosen.some((one) => serves(one, key)) && !items.some((one) => !chosen.includes(one) && serves(one, key));
    return item.replacements.filter((choice) => !choice.key || !goes(choice.key));
}

/**
 * The list ("On this PC"): `w` the window's words, `el` its maker of elements, `request` its requests, `showMessage` its message line,
 * `changed` what the window does once something was removed (what is set now is read again), `update(rows)` its run of an update
 * (T311, local-updates.js). refresh() reads the list again.
 */
export function localInstalledBox({ w, el, request, showMessage, changed = () => {}, update = async () => null }) {
    const box = el("section", "local-servers-section local-installed");
    box.hidden = true;
    const frame = el("div", "local-installed-frame");
    const disks = el("div", "local-installed-disks local-servers-gpus");
    const table = el("table", "local-installed-table");
    const count = el("span", "form-note");
    const remove = el("button", "small-button local-installed-remove", w("installedRemove")); remove.type = "button";
    const updates = el("button", "ghost-button", w("installedCheckUpdates")); updates.type = "button";
    const foot = el("div", "local-installed-foot"); foot.append(updates, el("span", "dialog-action-spacer"), count, remove);
    frame.append(disks, table, foot);
    box.append(el("h3", "local-servers-section-title", w("installedTitle")), frame, el("p", "form-note local-servers-hint", w("installedNote")));
    let list = null;
    const checked = new Set();
    function chosenIds() { return [...checked].filter((id) => list.items.some((item) => item.id === id && choosable(item))); }
    function showDisks() {
        const removal = removalOf(list.items, chosenIds());
        disks.replaceChildren(...list.disks.map((disk, index) => diskRow(disk, removal.freed.get(index) ?? 0)),
            el("p", "form-note", w("installedLegend", { yaori: gbText(w, list.totalBytes), freed: gbText(w, removal.bytes) })));
        count.textContent = removal.chosen.length ? w("installedChosen", { count: removal.chosen.length, size: gbText(w, removal.bytes) }) : "";
        remove.disabled = !removal.chosen.length;
    }
    /** A disk: its name, a bar of what others take, Yaori's share and what the choice frees, and its room before and after. */
    function diskRow(disk, freed) {
        const row = el("div", "local-installed-disk");
        const bar = el("div", "local-installed-bar");
        const whole = disk.sizeBytes || 1, free = disk.freeBytes ?? 0;
        const share = (bytes) => `${Math.max(0, Math.min(100, (bytes / whole) * 100)).toFixed(1)}%`;
        bar.style.setProperty("--installed-other", share(whole - free - disk.yaoriBytes));
        bar.style.setProperty("--installed-yaori", share(disk.yaoriBytes - freed));
        bar.style.setProperty("--installed-freed", share(freed));
        bar.append(el("i", "local-installed-other"), el("i", "local-installed-yaori"), el("i", "local-installed-freed"));
        const room = disk.freeBytes === null ? w("installedRoomUnknown") : w(freed ? "installedRoomAfter" : "installedRoom", { free: gbText(w, free), after: gbText(w, free + freed), size: disk.sizeBytes ? gbText(w, disk.sizeBytes) : "?" });
        row.append(el("span", "local-installed-disk-name", w("installedDisk", { disk: disk.root })), bar, el("span", "local-installed-room", room));
        return row;
    }
    function itemRow(item) {
        const tr = el("tr", `local-installed-row local-installed-${item.kind}`);
        tr.dataset.item = item.id;
        const box = el("input"); box.type = "checkbox"; box.disabled = !choosable(item); box.checked = checked.has(item.id);
        box.setAttribute("aria-label", itemName(w, item));
        box.addEventListener("change", () => { if (box.checked) checked.add(item.id); else checked.delete(item.id); showDisks(); });
        const name = el("td", "local-installed-name"); name.append(el("span", "", itemName(w, item)), el("div", "form-note", w(roleKey(item.role))));
        const tags = el("td"), chips = el("div", "local-installed-tags"); // the cell stays a table cell (its border in line with the row's)
        chips.append(...itemTags(w, item, list.items).map((tag) => el("span", `local-installed-tag${tag.warn ? " warn" : ""}`, tag.text)));
        tags.append(chips);
        const check = el("td", "local-installed-check"); check.append(box);
        tr.append(check, name, tags, el("td", "local-installed-size local-status-actions", item.kind === "part" ? `(${gbText(w, item.bytes)})` : gbText(w, item.bytes)));
        return tr;
    }
    function show(answer) {
        list = answer;
        for (const id of [...checked]) if (!list.items.some((item) => item.id === id)) checked.delete(id);
        box.hidden = false;
        table.replaceChildren(...list.items.map(itemRow));
        if (!list.items.length) { const row = el("tr"); row.append(el("td", "form-note", w("installedNone"))); table.append(row); }
        showDisks();
    }
    async function refresh() {
        try { show(await request("/api/admin/local-installed")); }
        catch (error) { box.hidden = false; disks.replaceChildren(el("p", "form-note error", error.message)); table.replaceChildren(); remove.disabled = true; }
    }
    remove.addEventListener("click", () => { void confirmRemoval(); });
    // the updates are local-updates.js's (its [Check for updates] is pressed here; nothing is looked up before)
    const holdUpdates = (on) => { updates.disabled = on; };
    updates.addEventListener("click", async () => {
        holdUpdates(true);
        try { await (await import("./local-updates.js")).checkUpdates({ w, el, request, showMessage, list, show, update, box, hold: holdUpdates }); }
        catch (error) { showMessage(error.message, true); } finally { holdUpdates(false); }
    });

    /** The question before a removal (a dialog over the window): what goes and what it frees, the replacements, the second confirmation. */
    async function confirmRemoval() {
        const removal = removalOf(list.items, chosenIds());
        const dialog = el("dialog", "editor-dialog wide-dialog local-installed-confirm");
        const form = el("form", "editor-form"); dialog.append(form);
        const title = removal.chosen.length === 1 ? w("installedConfirmOne", { name: itemName(w, removal.chosen[0]), size: gbText(w, removal.bytes) }) : w("installedConfirmTitle", { count: removal.chosen.length, size: gbText(w, removal.bytes) });
        const choices = {};
        const goes = el("table", "local-installed-goes");
        for (const item of removal.chosen) goes.append(...goingRows(item, removal.parts));
        form.append(el("h2", "", title), goes, ...removal.chosen.flatMap((item) => usersBlock(item, choices, removal.chosen)), ...notesOf(removal.chosen));
        const unrecorded = removal.chosen.filter((item) => !item.recorded);
        const again = el("input"); again.type = "checkbox";
        if (unrecorded.length) { const label = el("label", "local-installed-again"); label.append(again, el("span", "", w("installedConfirmNoRecord", { names: joined(unrecorded.map((item) => itemName(w, item))) }))); form.append(label); }
        const message = el("div", "dialog-message"); message.hidden = true;
        const actions = el("div", "dialog-actions");
        const cancel = el("button", "ghost-button", w("installedCancel")); cancel.type = "button";
        const ok = el("button", "small-button local-installed-remove", w(removal.chosen.some(switching) ? "installedSwitchAndRemove" : "installedConfirmRemove")); ok.type = "submit";
        ok.disabled = unrecorded.length > 0;
        again.addEventListener("change", () => { ok.disabled = !again.checked; });
        actions.append(cancel, ok); form.append(message, actions);
        box.append(dialog);
        cancel.addEventListener("click", () => dialog.close());
        dialog.addEventListener("close", () => dialog.remove());
        form.addEventListener("submit", (event) => { event.preventDefault(); void removeNow(removal, choices, { ok, cancel, message, dialog }); });
        dialog.showModal();
    }
    /** An item's rows in the question: its name, size and state, and the shared parts that go with it. */
    function goingRows(item, parts) {
        const tr = el("tr");
        tr.append(el("td", "", itemName(w, item)), el("td", "local-installed-size local-status-actions", gbText(w, item.bytes)), el("td", "form-note", itemTags(w, item, list.items).map((tag) => tag.text).join(" / ")));
        const withIt = parts.filter((part) => part.sharedBy.includes(item.id)).map((part) => { const row = el("tr"); const td = el("td", "form-note", w("installedConfirmPart", { name: part.name, size: gbText(w, part.bytes) })); td.colSpan = 3; row.append(td); return row; });
        return [tr, ...withIt];
    }
    /** For an item in use: who uses it, and what to use instead (spoken or drawn with), or that it leaves their Embedding models. */
    function usersBlock(item, choices, chosen) {
        const blocks = [];
        if (switching(item)) {
            const drawing = item.users.some((user) => user.use === "image");
            const names = userNames(w, item.users.filter((user) => user.use === "llm" || user.use === "image"));
            const select = el("select", "local-installed-replace"), replacements = replacementsLeft(item, chosen, list.items);
            for (const choice of replacements) { const option = el("option", "", choice.local ? w("installedReplaceLocal", { name: choice.label }) : choice.label); option.value = choice.id; select.append(option); }
            choices[item.id] = select;
            const row = el("label", "local-installed-replace-row"); row.append(el("span", "", w("installedReplaceWith")), select);
            blocks.push(el("p", "", w(drawing ? "installedDrawnBy" : "installedSpokenBy", { name: itemName(w, item), names })), row,
                el("p", "form-note", w(replacements.length ? "installedReplaceNote" : "installedReplaceNone")));
        }
        if (searching(item)) blocks.push(el("p", "form-note", w("installedSearchedBy", { name: itemName(w, item), names: userNames(w, item.users.filter((user) => user.use === "embedding" || user.use === "sparse")) })));
        const aux = item.users.filter((user) => user.use === "aux"); // only as their Aux (local-removal.ts switchedUser)
        if (aux.length) blocks.push(el("p", "form-note", w("installedAuxBy", { name: itemName(w, item), names: userNames(w, aux) })));
        if (item.inUse && !item.users.length) blocks.push(el("p", "form-note", w("installedConfirmInUse", { name: itemName(w, item) })));
        if (item.kept.length) blocks.push(el("p", "form-note", w("installedConfirmKept", { name: itemName(w, item), files: item.kept.join(", ") }))); // T329: files of the user's own a setup kept there
        return blocks;
    }
    /**
     * The notes of the question: an item gone from the shipped list cannot be installed from this window again (an image model: by its
     * URL or file, as one of one's own); when an AI model
     * goes, the stopped Characters whose AI model Akane Chat has not heard yet (list.unheard: it reads no Character's card) are named.
     */
    function notesOf(chosen) {
        const unheard = chosen.some((item) => item.uses?.length) && list.unheard?.length ? [el("p", "form-note", w("installedUnheard", { names: joined(list.unheard) }))] : [];
        return [...chosen.filter((item) => !item.listed && item.recorded).map((item) => el("p", "form-note", w(item.kind === "image" ? "installedConfirmUnlistedImage" : "installedConfirmUnlisted", { name: itemName(w, item) }))), ...unheard];
    }
    /** [Remove]: the users switched and the items removed by Akane Chat; the list as it is after, and what was not removed said. */
    async function removeNow(removal, choices, { ok, cancel, message, dialog }) {
        const replace = Object.fromEntries(Object.entries(choices).map(([id, select]) => [id, select.value]));
        ok.disabled = true; cancel.disabled = true; ok.textContent = w("installedRemoving");
        try {
            const answer = await request("/api/admin/local-installed/remove", { method: "POST", body: JSON.stringify({ ids: removal.chosen.map((item) => item.id), replace }) });
            for (const id of answer.removed) checked.delete(id);
            show(answer.list);
            dialog.close();
            const failed = answer.failed.map((item) => `${itemName(w, list.items.find((one) => one.id === item.id) ?? { name: item.id })}: ${w(item.key)}`);
            showMessage(failed.length ? w("installedNotRemoved", { list: failed.join("\n") }) : w("installedRemoved", { count: answer.removed.length }), failed.length > 0);
            changed();
        } catch (error) {
            message.textContent = error.message; message.hidden = false;
            ok.disabled = false; cancel.disabled = false; ok.textContent = w("installedConfirmRemove");
        }
    }
    return { box, refresh, show };
}
