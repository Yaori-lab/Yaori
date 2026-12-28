// T301: a small dot at the top right of a Character's icon says what it is doing now. Green: awake and free to
// talk; blue: awake, at its own activity (research); purple: in a conversation; red: a book or in maintenance (its process has
// stopped: not connected); grey: asleep. The Character reports the first, second, third and fifth in /info (its presence.ts, which
// also decides which comes first when two are true); Akane Chat passes it on in /api/info. The colour is not the only sign: the dot
// says the name and the state to the mouse (title) and to screen readers, and the open chat's header says the state in words.

/** A registered Character's state for its dot: null when it is not a registered Character or reports nothing. */
export function presenceOf(instances, instanceId) {
    const item = (Array.isArray(instances) ? instances : []).find((entry) => entry.instanceId === instanceId);
    if (!item) return null;
    if (!item.connected) return "stopped";
    return item.presence ?? null; // Akane Chat keeps only the states a Character can say (independent-character-interface.ts reportedPresence)
}

/** The words for a state (presence.<state> of the screen's language). */
export function presenceText(t, presence) { return presence ? t(`presence.${presence}`) : ""; }

/** Put the dot on a Character's icon (createCharacterAvatar), drawn for its state now. */
export function addPresenceDot(avatar, instanceId, presenceNow, t, nameOf) {
    const dot = avatar.ownerDocument.createElement("span"); dot.className = "presence-dot"; dot.dataset.presenceId = instanceId; dot.setAttribute("role", "img");
    avatar.classList.add("has-presence"); avatar.append(dot);
    drawPresenceDot(dot, presenceNow(instanceId), t, nameOf(instanceId));
}

/** Every dot on the page drawn again for the states now (after /api/info was read again). */
export function syncPresenceDots(root, presenceNow, t, nameOf) {
    for (const dot of root.querySelectorAll(".presence-dot[data-presence-id]")) drawPresenceDot(dot, presenceNow(dot.dataset.presenceId), t, nameOf(dot.dataset.presenceId));
}

function drawPresenceDot(dot, presence, t, name) {
    dot.hidden = !presence;
    dot.dataset.presence = presence || "";
    const label = presence ? t("presence.label", { name, state: presenceText(t, presence) }) : "";
    dot.title = label;
    if (label) dot.setAttribute("aria-label", label); else dot.removeAttribute("aria-label");
}
