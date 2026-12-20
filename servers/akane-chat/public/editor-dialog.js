// v0.8.19.129 (one look for every add and edit screen; UI-GUIDELINES 4.5): the add / edit dialogs' common parts.
// The title row is the title, [Show descriptions], [Cancel] and the submit button; the same two buttons at the bottom right. Adding, the
// submit button is [Add] (adds and closes); editing, [Save] (saves and closes; the Character's editor alone also has
// [Save and close]). This file is the same in Akane Chat and Heaven's Door (public/editor-dialog.js).

/** The dialog's mode: its submit buttons ([data-dialog-submit]) say Add when adding, Save when editing. */
export function markDialogMode(dialog, adding, t, keys = { add: "common.addSubmit", edit: "common.save" }) {
    dialog.dataset.mode = adding ? "add" : "edit";
    for (const button of dialog.querySelectorAll("[data-dialog-submit]")) button.textContent = t(adding ? keys.add : keys.edit);
}

/** A picture chosen with a button (the file input stays hidden); the chosen file's name beside it, cleared when the dialog opens. */
export function installFileButton(input, button, nameLine) {
    button.addEventListener("click", () => input.click());
    input.addEventListener("change", () => { nameLine.textContent = input.files?.[0]?.name ?? ""; });
    return { clear() { input.value = ""; nameLine.textContent = ""; } };
}

/** [Show descriptions] in the dialogs' title rows ([data-hints-switch]) show the shared setting. */
export function showHintSwitches(show) {
    for (const box of document.querySelectorAll("input[data-hints-switch]")) box.checked = show;
}
