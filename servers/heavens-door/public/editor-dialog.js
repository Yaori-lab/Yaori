// v0.8.19.129 (one look for every add and edit screen; UI-GUIDELINES 4.5): the add / edit dialogs' common parts.
// The title row is the title, [Show descriptions], [Cancel] and the submit button; the same two buttons at the bottom right. Adding, the
// submit button is [Add] (adds and closes); editing, [Save] (saves and closes; the Character's editor alone also has
// [Save and close]). This file is the same in Akane Chat and Heaven's Door (public/editor-dialog.js).

/** The dialog's mode: its submit buttons ([data-dialog-submit]) say Add when adding, Save when editing. */
export function markDialogMode(dialog, adding, t, keys = { add: "common.addSubmit", edit: "common.save" }) {
    dialog.dataset.mode = adding ? "add" : "edit";
    for (const button of dialog.querySelectorAll("[data-dialog-submit]")) button.textContent = t(adding ? keys.add : keys.edit);
}

/**
 * The submit of an add / edit dialog's form, `send`: once for one press. Until it is done the form's submit buttons cannot be
 * pressed and another submit (a second press, Enter) sends nothing: what is added is added once.
 */
export function submitOnce(form, send) {
    let sending = false;
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (sending) return;
        const buttons = [...form.querySelectorAll("button")].filter((button) => button.type === "submit" && !button.disabled);
        sending = true; for (const button of buttons) button.disabled = true;
        try { await send(event); } finally { sending = false; for (const button of buttons) button.disabled = false; }
    });
}

/** A picture chosen with a button (the file input stays hidden); the chosen file's name beside it, cleared when the dialog opens. */
function installFileButton(input, button, nameLine) {
    button.addEventListener("click", () => input.click());
    input.addEventListener("change", () => { nameLine.textContent = input.files?.[0]?.name ?? ""; });
    return { clear() { input.value = ""; nameLine.textContent = ""; } };
}

/** [Show descriptions] in the dialogs' title rows ([data-hints-switch]) show the shared setting. */
export function showHintSwitches(show) {
    for (const box of document.querySelectorAll("input[data-hints-switch]")) box.checked = show;
}

/**
 * T99: the user / persona dialog (#user-dialog; Akane Chat's menu and Heaven's Door's Settings page show the same one). [Add] /
 * [Save] saves the profile, then sends the picture chosen; the dialog closes once both are taken. When Akane Chat takes the
 * profile and not the picture, the dialog stays open and says that only the picture failed (user.imageNotSaved), edits the saved
 * user from then on (a second [Save] does not add it again) and offers [Send only the image again] (#user-image-retry), which
 * sends the picture to that user. `api`: where Akane Chat's API is ("" in Akane Chat, "/api/chat" on Heaven's Door's page);
 * `saved()`: what follows a save (the lists read again). Answers `open(user)`, which fills the dialog for a user (null: a new
 * one) before the caller shows it.
 */
export function installUserDialog({ request, t, api = "", saved }) {
    const $ = (selector) => document.querySelector(selector);
    const userImage = installFileButton($("#user-image-file"), $("#user-image-choose"), $("#user-image-name")); // v0.8.19.129: [User image]
    /** The dialog as the edit of `user` (also one it has just added) or as an addition: its title, the ID and [Save] or [Add]. */
    function setMode(user) {
        $("#user-dialog-title").textContent = t(user ? "user.editTitle" : "user.addTitle"); $("#user-original-id").value = user?.id || ""; $("#user-id").value = user?.id || ""; $("#user-id").disabled = Boolean(user);
        markDialogMode($("#user-dialog"), !user, t);
    }
    /** What the dialog says (none: hidden); `retry`: with [Send only the image again]. */
    function say(text, retry = false) {
        const message = $("#user-dialog-message"); message.textContent = text; message.hidden = !text;
        $("#user-image-retry").hidden = !retry;
    }
    async function sendImage(userId) {
        const image = $("#user-image-file").files?.[0];
        try { if (image) await request(`${api}/api/admin/users/${encodeURIComponent(userId)}/image`, { method: "PUT", headers: { "Content-Type": "image/png" }, body: image }); }
        catch (error) { say(t("user.imageNotSaved", { message: error.message }), true); await saved(); return; }
        $("#user-dialog").close(); await saved();
    }
    submitOnce($("#user-form"), async () => {
        const original = $("#user-original-id").value;
        const body = { id: $("#user-id").value.trim(), name: $("#user-name").value.trim(), birthDate: $("#user-birth-date").value, sex: $("#user-sex").value || undefined, profile: $("#user-profile").value.trim() };
        say("");
        try {
            const user = await request(original ? `${api}/api/admin/users/${encodeURIComponent(original)}` : `${api}/api/admin/users`, { method: original ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
            setMode(user);
            await sendImage(user.id);
        } catch (error) { say(error.message); }
    });
    $("#user-image-retry").addEventListener("click", async () => {
        say("");
        try { await sendImage($("#user-original-id").value); } catch (error) { say(error.message); }
    });
    return {
        open(user) {
            setMode(user);
            $("#user-name").value = user?.name || ""; $("#user-birth-date").value = user?.birthDate || ""; $("#user-sex").value = user?.sex || ""; $("#user-profile").value = user?.profile || ""; userImage.clear(); say("");
        },
    };
}
