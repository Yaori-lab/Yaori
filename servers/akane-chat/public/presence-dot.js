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

// T339: the number at the top left of a Character's icon: how many social networks and boards it is connected to now (the Character
// says their names in /info). Nothing is shown for none. The names are said to the mouse, to screen readers and in the chat's header.

/** The names of the venues a Character is connected to; none when it is not registered or not connected to Akane Chat. */
export function venuesOf(instances, instanceId) {
    const item = (Array.isArray(instances) ? instances : []).find((entry) => entry.instanceId === instanceId);
    return item?.connected ? item.venues ?? [] : [];
}

/** The words for the venues ("" for none). */
export function venuesText(t, venues) { return venues.length ? t("presence.venues", { places: venues.join(", ") }) : ""; }

/** Put the number on a Character's icon (createCharacterAvatar), drawn for its venues now. */
export function addVenueCount(avatar, instanceId, venuesNow, t, nameOf) {
    const mark = avatar.ownerDocument.createElement("span"); mark.className = "venue-count"; mark.dataset.venueCountId = instanceId; mark.setAttribute("role", "img");
    avatar.append(mark);
    drawVenueCount(mark, venuesNow(instanceId), t, nameOf(instanceId));
}

/** Every number on the page drawn again for the venues now (after /api/info was read again). */
export function syncVenueCounts(root, venuesNow, t, nameOf) {
    for (const mark of root.querySelectorAll(".venue-count[data-venue-count-id]")) drawVenueCount(mark, venuesNow(mark.dataset.venueCountId), t, nameOf(mark.dataset.venueCountId));
}

function drawVenueCount(mark, venues, t, name) {
    mark.hidden = venues.length === 0;
    mark.textContent = venues.length ? String(venues.length) : "";
    mark.title = venues.length ? t("presence.label", { name, state: venuesText(t, venues) }) : "";
    mark.setAttribute("aria-label", mark.title);
}
