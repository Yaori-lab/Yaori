// v0.8.19.9 (the reorganization of 0.8.19.x, the second step of moving Settings out of Akane Chat): the users, the Characters and
// the groups of Settings, moved from Akane Chat's Settings screen (its app.js manage* and the group dialog) to Heaven's Door's
// Settings page. Akane Chat keeps the registry: everything is read and written through Akane Chat's API,
// reached by /api/chat (chat-settings-proxy.ts: /api/admin/config, /api/admin/users, /api/admin/groups, a Character's /ban).
// A Character is edited on Heaven's Door's own page (/?character=&level=) and made on /create/; [BAN] is Akane Chat's.
// v0.8.19.127: both open over this page (a popup, ../popup-frame.js), not in a new tab.
// v0.8.19.87 (the icons of the pull-downs were gone; as the burger menu's): the users' and the Characters' pull-downs
// with their pictures again (icon-select.js, the same file as Akane Chat's; 0.8.19.9 had moved them here plain). A user's
// picture is Akane Chat's /users/<id>.png (through /api/chat), a Character's its card (Heaven's Door's own icon.png); without
// one, the first letter of the name.
import { installIconSelect } from "../icon-select.js";
import { installFileButton, markDialogMode } from "../editor-dialog.js"; // v0.8.19.129: one look for add and edit
import { showPictureOnButton } from "../user-icons.js"; // v0.8.19.156: the picture in its button
import { openPopupFrame } from "../popup-frame.js"; // v0.8.19.127: [Edit] and [+ Add] of a Character over this page (v0.8.19.128: the file Akane Chat has too)

const CHAT = "/api/chat";

/** v0.8.19.87: a picture with the first letter of the name under it (shown until the picture loads, or if it does not). */
function createAvatar(name, src) {
    const avatar = document.createElement("div"); avatar.className = "avatar";
    const fallback = document.createElement("span"); fallback.className = "avatar-fallback"; fallback.textContent = [...String(name || "?")].slice(0, 1).join("") || "?";
    const img = document.createElement("img"); img.className = "avatar-image"; img.src = src; img.alt = "";
    img.addEventListener("load", () => avatar.classList.add("has-image"));
    img.addEventListener("error", () => img.remove());
    avatar.append(fallback, img);
    return avatar;
}

/** v0.8.19.156: the picture of a user being edited (as the pull-down shows it, asked afresh), none for a new one. */
function userPictureOf(user) { return user ? `${CHAT}/users/${encodeURIComponent(user.id)}.png?v=${Date.now()}` : ""; }

export function installPeople({ t, request, level, showMessage }) {
    const $ = (selector) => document.querySelector(selector);
    let data = null; // Akane Chat's /api/admin/config: { users: { users, activeUserId }, groups, independentCharacters: { instances } }
    const jsonBody = (body) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    const fill = (select, items, value, label, keep) => {
        select.replaceChildren(...items.map((item) => { const option = document.createElement("option"); option.value = value(item); option.textContent = label(item); return option; }));
        select.value = items.some((item) => value(item) === keep) ? keep : (items[0] ? value(items[0]) : "");
    };
    const users = () => data?.users?.users ?? [];
    const groups = () => data?.groups ?? [];
    const characters = () => data?.independentCharacters?.instances ?? [];
    const managedUser = () => users().find((user) => user.id === $("#manage-user-select").value) ?? null;
    const managedGroup = () => groups().find((group) => group.id === $("#manage-group-select").value) ?? null;
    const managedCharacter = () => characters().find((item) => item.instanceId === $("#manage-character-select").value) ?? null;
    // v0.8.19.87: before the pull-downs are first filled (each follows its select from then on)
    installIconSelect($("#manage-user-select"), (option) => (option.value ? createAvatar(option.textContent, `${CHAT}/users/${encodeURIComponent(option.value)}.png`) : null));
    installIconSelect($("#manage-character-select"), (option) => {
        if (!option.value) return null;
        const id = characters().find((item) => item.instanceId === option.value)?.characterId ?? option.value;
        return createAvatar(option.textContent, `/api/admin/characters/${encodeURIComponent(id)}/icon.png`);
    });
    // v0.8.19.111 (Group chats with icons, as the users' and the Characters'): its first two Characters (one: its own)
    const characterIcon = (instanceId) => {
        const item = characters().find((character) => character.instanceId === instanceId);
        return createAvatar(item?.characterName || instanceId, `/api/admin/characters/${encodeURIComponent(item?.characterId ?? instanceId)}/icon.png`);
    };
    installIconSelect($("#manage-group-select"), (option) => {
        const members = groups().find((group) => group.id === option.value)?.members ?? [];
        if (members.length < 2) return members[0] ? characterIcon(members[0]) : null;
        const icon = document.createElement("div"); icon.className = "picker-avatar-group";
        icon.append(...members.slice(0, 2).map(characterIcon));
        return icon;
    });

    function renderUserDetail() {
        const user = managedUser();
        $("#manage-user-detail").textContent = user ? `${user.id}${user.birthDate ? ` · ${user.birthDate}` : ""}${user.id === data.users.activeUserId ? " · active" : ""}` : ""; // v0.8.19.48: the birth date only when there is one
        $("#manage-edit-user").disabled = !user; $("#manage-delete-user").disabled = !user;
    }
    function renderGroupDetail() {
        const group = managedGroup();
        $("#manage-group-detail").textContent = group ? `${group.id} · ${group.members.join(" → ") || "(no Characters)"}` : "";
        $("#manage-edit-group").disabled = !group; $("#manage-delete-group").disabled = !group;
    }
    function renderCharacterDetail() {
        const item = managedCharacter();
        $("#manage-character-detail").textContent = item ? [item.characterId ?? item.instanceId, item.characterVersion, item.connected ? "" : t("characterLifecycle.notRunning")].filter(Boolean).join(" · ") : "";
        $("#manage-edit-character").disabled = !item; $("#manage-ban-character").disabled = !item;
    }
    function render() {
        if (!data) return;
        fill($("#manage-user-select"), users(), (user) => user.id, (user) => user.name, $("#manage-user-select").value || data.users?.activeUserId);
        fill($("#manage-group-select"), groups(), (group) => group.id, (group) => group.title, $("#manage-group-select").value);
        fill($("#manage-character-select"), characters(), (item) => item.instanceId, (item) => item.characterName || item.instanceId, $("#manage-character-select").value);
        renderUserDetail(); renderGroupDetail(); renderCharacterDetail();
    }
    async function reload() { data = await request(`${CHAT}/api/admin/config`); render(); }

    // ---- users (the same dialog as Akane Chat's menu)
    function openUserDialog(user = null) {
        $("#user-dialog-title").textContent = t(user ? "user.editTitle" : "user.addTitle"); $("#user-original-id").value = user?.id || ""; $("#user-id").value = user?.id || ""; $("#user-id").disabled = Boolean(user);
        $("#user-name").value = user?.name || ""; $("#user-birth-date").value = user?.birthDate || ""; $("#user-sex").value = user?.sex || ""; $("#user-profile").value = user?.profile || ""; userImage.clear(); $("#user-dialog-message").hidden = true;
        showUserPicture(user); // v0.8.19.156: the user's picture in [Avatar image]
        markDialogMode($("#user-dialog"), !user, t); $("#user-dialog").showModal(); // v0.8.19.129: [Add] or [Save]
    }
    const showUserPicture = (user) => showPictureOnButton($("#user-image-choose"), userPictureOf(user), user?.name, t("user.imageButton")); // v0.8.19.156
    const userImage = installFileButton($("#user-image-file"), $("#user-image-choose"), $("#user-image-name")); // v0.8.19.129: [User image]
    $("#user-form").addEventListener("submit", async (event) => {
        event.preventDefault(); const original = $("#user-original-id").value;
        const body = { id: $("#user-id").value.trim(), name: $("#user-name").value.trim(), birthDate: $("#user-birth-date").value, sex: $("#user-sex").value || undefined, profile: $("#user-profile").value.trim() };
        const message = $("#user-dialog-message"); message.hidden = true;
        try {
            const saved = await request(original ? `${CHAT}/api/admin/users/${encodeURIComponent(original)}` : `${CHAT}/api/admin/users`, { method: original ? "PUT" : "POST", ...jsonBody(body) });
            const image = $("#user-image-file").files?.[0];
            if (image) await request(`${CHAT}/api/admin/users/${encodeURIComponent(saved.id)}/image`, { method: "PUT", headers: { "Content-Type": "image/png" }, body: image });
            $("#user-dialog").close(); await reload();
        } catch (error) { message.textContent = error.message; message.hidden = false; }
    });

    // ---- groups
    function renderGroupFolder(group = null) {
        const characterFolder = group?.folder?.kind === "character" ? group.folder : null;
        $("#group-folder").value = group?.folder?.kind === "named" ? group.folder.name : "";
        const names = [...new Set(groups().map((item) => item.folder?.kind === "named" ? item.folder.name : null).filter(Boolean))].sort((a, b) => a.localeCompare(b));
        $("#group-folder-options").replaceChildren(...names.map((name) => { const option = document.createElement("option"); option.value = name; return option; }));
        $("#group-folder-field").hidden = !group || Boolean(characterFolder);
        $("#group-folder-hint").hidden = !group;
        $("#group-folder-character").hidden = !characterFolder;
        if (characterFolder) {
            const name = characters().find((item) => item.instanceId === characterFolder.id)?.characterName ?? characterFolder.id;
            $("#group-folder-character").textContent = t("group.characterFolder", { name });
        }
    }
    function groupFolderInput() {
        if (!$("#group-folder-field").hidden) { const name = $("#group-folder").value.trim(); return name ? { kind: "named", name } : null; }
        return undefined;
    }
    function groupMemberState() {
        return [...document.querySelectorAll("#group-member-editor .group-member-row")].map((row) => ({ id: row.dataset.characterId, checked: row.querySelector("input[type=checkbox]").checked }));
    }
    function updateGroupMemberButtons() {
        const rows = [...document.querySelectorAll("#group-member-editor .group-member-row")];
        rows.forEach((row, index) => { row.querySelector('[data-move="up"]').disabled = index === 0; row.querySelector('[data-move="down"]').disabled = index === rows.length - 1; });
    }
    function moveGroupMember(row, direction) {
        const editor = $("#group-member-editor"); const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
        if (!sibling) return;
        if (direction < 0) editor.insertBefore(row, sibling); else editor.insertBefore(sibling, row);
        updateGroupMemberButtons(); row.querySelector(`[data-move="${direction < 0 ? "up" : "down"}"]`).focus();
    }
    function groupPersonState(group, id) {
        if (!group) return null;
        if (group.members?.includes(id) || group.userIds?.includes(id)) return "member";
        const invitation = (group.invitations ?? []).find((item) => item.inviteeId === id);
        return invitation?.state === "pending" ? "invited" : invitation?.state === "declined" ? "declined" : null;
    }
    function memberStateLabel(state) {
        const label = document.createElement("span"); label.className = `member-state${state === "declined" ? " declined" : ""}`; label.dataset.memberState = state || "";
        label.textContent = state ? t(state === "member" ? "group.stateMember" : state === "invited" ? "group.stateInvited" : "group.stateDeclined") : ""; return label;
    }
    function renderGroupMemberEditor(group = null) {
        const editor = $("#group-member-editor"); editor.replaceChildren();
        const registered = characters();
        const byId = new Map(registered.map((item) => [item.instanceId, item]));
        const members = [...(group?.members ?? []), ...(group?.invitations ?? []).filter((item) => item.state === "pending" && !(group?.userIds ?? []).includes(item.inviteeId) && byId.has(item.inviteeId)).map((item) => item.inviteeId)];
        const ids = [...members, ...registered.map((item) => item.instanceId).filter((id) => !members.includes(id))];
        if (!ids.length) { const empty = document.createElement("p"); empty.className = "form-note"; empty.textContent = t("group.noCharacters"); editor.append(empty); return; }
        for (const id of ids) {
            const item = byId.get(id); const displayName = item?.characterName || id;
            const row = document.createElement("div"); row.className = `group-member-row${item ? "" : " unregistered"}`; row.dataset.characterId = id;
            const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = members.includes(id); checkbox.addEventListener("change", () => { $("#group-dialog-message").hidden = true; }); checkbox.setAttribute("aria-label", t("group.includeAria", { name: displayName }));
            const name = document.createElement("label"); name.className = "group-member-name";
            const strong = document.createElement("strong"); strong.textContent = displayName;
            const small = document.createElement("small"); small.textContent = item ? id : `${id} · ${t("group.notRegistered")}`;
            name.append(strong, small, memberStateLabel(groupPersonState(group, id))); name.addEventListener("click", () => { checkbox.checked = !checkbox.checked; $("#group-dialog-message").hidden = true; });
            const up = document.createElement("button"); up.type = "button"; up.className = "ghost-button group-order-button"; up.dataset.move = "up"; up.textContent = "↑"; up.title = t("group.moveUp"); up.setAttribute("aria-label", t("group.moveUp")); up.addEventListener("click", () => moveGroupMember(row, -1));
            const down = document.createElement("button"); down.type = "button"; down.className = "ghost-button group-order-button"; down.dataset.move = "down"; down.textContent = "↓"; down.title = t("group.moveDown"); down.setAttribute("aria-label", t("group.moveDown")); down.addEventListener("click", () => moveGroupMember(row, 1));
            row.append(checkbox, up, down, name); editor.append(row);
        }
        updateGroupMemberButtons();
    }
    function renderGroupUserEditor(group = null) {
        const editor = $("#group-user-editor"); editor.replaceChildren();
        const members = group ? [...(group.userIds ?? []), ...(group.invitations ?? []).filter((item) => item.state === "pending").map((item) => item.inviteeId)] : [data?.users?.activeUserId].filter(Boolean);
        for (const user of users()) {
            const row = document.createElement("label"); row.className = "group-user-row"; row.dataset.userId = user.id;
            const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = members.includes(user.id); checkbox.setAttribute("aria-label", t("group.includeUserAria", { name: user.name }));
            checkbox.addEventListener("change", () => { $("#group-dialog-message").hidden = true; });
            const strong = document.createElement("strong"); strong.textContent = user.name; const small = document.createElement("small"); small.textContent = user.id;
            row.append(checkbox, strong, small, memberStateLabel(groupPersonState(group, user.id))); editor.append(row);
        }
    }
    const groupUserIds = () => [...document.querySelectorAll("#group-user-editor .group-user-row")].filter((row) => row.querySelector("input[type=checkbox]").checked).map((row) => row.dataset.userId);
    function openGroupDialog(group = null) {
        $("#group-dialog-title").textContent = t(group ? "group.editTitle" : "group.addTitle"); $("#group-original-id").value = group?.id || ""; $("#group-id").value = group?.id || ""; $("#group-id").disabled = Boolean(group);
        $("#group-title").value = group?.title || ""; renderGroupFolder(group); renderGroupMemberEditor(group); renderGroupUserEditor(group); $("#group-dialog-message").hidden = true; markDialogMode($("#group-dialog"), !group, t); $("#group-dialog").showModal(); // v0.8.19.129: markDialogMode
    }
    $("#group-form").addEventListener("submit", async (event) => {
        event.preventDefault(); const original = $("#group-original-id").value;
        const members = groupMemberState().filter((item) => item.checked).map((item) => item.id); const folder = groupFolderInput();
        const body = { id: $("#group-id").value.trim(), title: $("#group-title").value.trim(), members, userIds: groupUserIds(), ...(folder === undefined ? {} : { folder }) };
        const message = $("#group-dialog-message"); message.hidden = true;
        if (!members.length) { message.textContent = t("group.needsMember"); message.hidden = false; return; }
        try { await request(original ? `${CHAT}/api/admin/groups/${encodeURIComponent(original)}` : `${CHAT}/api/admin/groups`, { method: original ? "PUT" : "POST", ...jsonBody(body) }); $("#group-dialog").close(); await reload(); }
        catch (error) { message.textContent = error.message; message.hidden = false; }
    });

    // ---- Characters: [Edit] is this program's page of the Character, [+ Create] its creation page, [BAN] Akane Chat's
    async function banCharacter(item, button) {
        const name = item.characterName || item.instanceId;
        const folderChat = (group) => group.folder?.kind === "character" && group.folder.id === item.instanceId && group.members.every((member) => member === item.instanceId);
        const chats = groups().filter(folderChat).map((group) => group.title);
        const inGroups = groups().filter((group) => group.members.includes(item.instanceId) && !folderChat(group)).map((group) => group.title);
        const message = [t("characterLifecycle.deleteConfirm", { name }), chats.length ? t("characterLifecycle.deleteChats", { chats: chats.join(", ") }) : "", inGroups.length ? t("characterLifecycle.deleteGroups", { groups: inGroups.join(", ") }) : ""].filter(Boolean).join("\n\n");
        if (!confirm(message)) return;
        button.disabled = true; showMessage(t("characterLifecycle.deleting", { name }));
        try {
            await request(`${CHAT}/api/admin/characters/${encodeURIComponent(item.instanceId)}/ban`, { method: "POST", body: "{}" });
            showMessage(t("characterLifecycle.deleted", { name }));
            await reload();
        } catch (error) { showMessage(t("characterLifecycle.deleteFailed", { message: error.message }), true); button.disabled = false; }
    }

    $("#add-user").addEventListener("click", () => openUserDialog());
    $("#manage-user-select").addEventListener("change", renderUserDetail);
    $("#manage-edit-user").addEventListener("click", () => { const user = managedUser(); if (user) openUserDialog(user); });
    $("#manage-delete-user").addEventListener("click", async () => {
        const user = managedUser(); if (!user || !confirm(t("confirm.deleteUser", { name: user.name }))) return;
        try { await request(`${CHAT}/api/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE" }); await reload(); } catch (error) { showMessage(error.message, true); }
    });
    $("#add-group").addEventListener("click", () => openGroupDialog());
    $("#manage-group-select").addEventListener("change", renderGroupDetail);
    $("#manage-edit-group").addEventListener("click", () => { const group = managedGroup(); if (group) openGroupDialog(group); });
    $("#manage-delete-group").addEventListener("click", async () => {
        const group = managedGroup(); if (!group || !confirm(t("confirm.deleteGroup", { name: group.title }))) return;
        try { await request(`${CHAT}/api/admin/groups/${encodeURIComponent(group.id)}`, { method: "DELETE" }); await reload(); } catch (error) { showMessage(error.message, true); }
    });
    $("#manage-character-select").addEventListener("change", renderCharacterDetail);
    // the Character's page at the level of this page. v0.8.19.127 (the Settings page behind the editor; [+ Add] a popup as
    // the burger menu's): both over this page (until 0.8.19.126 in a new tab)
    $("#manage-edit-character").addEventListener("click", () => { const item = managedCharacter(); if (item) editCharacter(item.instanceId); });
    $("#add-character").addEventListener("click", () => { openPopupFrame("/create/?popup=1", (answer) => void afterCharacterPopup(answer)); });
    $("#manage-ban-character").addEventListener("click", () => { const item = managedCharacter(); if (item) void banCharacter(item, $("#manage-ban-character")); });
    window.addEventListener("focus", () => { if (data) void reload().catch(() => undefined); }); // a Character made or changed in another tab
    /** v0.8.19.127: the editor of a Character over this page (`editLevel`: this page's, or the menu's simple), then `done` */
    function editCharacter(instanceId, editLevel = level(), done = () => undefined) {
        openPopupFrame(`/?character=${encodeURIComponent(instanceId)}&level=${editLevel}&popup=1`, async (answer) => { await afterCharacterPopup(answer); done(); });
    }
    /** v0.8.19.127: after the popup: the list read again (a name or a model changed, a Character made), the one made chosen, what it said */
    async function afterCharacterPopup(answer) {
        await reload().catch((error) => showMessage(error.message, true));
        if (answer.created) { $("#manage-character-select").value = answer.created; $("#manage-character-select").dispatchEvent(new Event("change")); }
        if (answer.message) showMessage(answer.message, answer.error === true);
    }
    /** v0.8.19.127 (the burger menu's [Edit] of a Character has the Settings page behind it): ?character=<instance id>&level= */
    function openCharacterOf(instanceId, editLevel, done) {
        if (!instanceId) return;
        if (characters().some((item) => item.instanceId === instanceId)) { $("#manage-character-select").value = instanceId; $("#manage-character-select").dispatchEvent(new Event("change")); }
        editCharacter(instanceId, ["simple", "detailed"].includes(editLevel) ? editLevel : level(), done);
    }
    /** v0.8.19.111 ([Edit] and [+ Add] of Group chats in Akane Chat's menu): ?group=<id> opens that one, ?group=new a new one. */
    function openGroupOf(wanted) {
        if (wanted === "new") { openGroupDialog(); return; }
        const group = groups().find((item) => item.id === wanted);
        if (!group) return;
        $("#manage-group-select").value = group.id; $("#manage-group-select").dispatchEvent(new Event("change"));
        openGroupDialog(group);
    }
    return { reload, render, openGroupOf, openCharacterOf };
}
