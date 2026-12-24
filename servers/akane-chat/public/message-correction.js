// v0.8.23.65 (T193: only the message just said can be edited and sent again, for an Enter pressed by mistake): the USER's
// newest message in the open chat has [Edit]. Pressing it puts that message's text in the input, under a bar that says so with
// [Cancel]; sent, it is a new message that names the one it corrects (corrects: the chat's record is only ever added to, and a
// Character's memory is its own). The message corrected is folded under "Before the edit", the correction marked "Edited".

/** The message the USER may correct among `messages` (in record order): that USER's newest; null when there is none. */
export function correctableMessage(messages, userId) {
    for (let index = messages.length - 1; index >= 0; index -= 1) if (messages[index].userId === userId) return messages[index];
    return null;
}

/** What a send posts: the text, the attachments' IDs, and the message it corrects while one is being corrected. */
export function messageBody(text, attachmentIds, correcting) {
    return { message: text, attachmentIds, ...(correcting ? { corrects: correcting.id } : {}) };
}

/** The IDs of the attachments a correction keeps: those of the message corrected (none when nothing is being corrected). */
export function keptAttachmentIds(correcting) {
    return correcting ? (correcting.attachments ?? []).map((ref) => ref.id) : [];
}

/**
 * The chat screen's part. `bar` (the bar over the input), `input` and `changed` (called when the input's text was set). Returns
 * show(container, messages, userId, whole) for the rows drawn, the one being corrected (current), and cancel.
 */
export function installMessageCorrection({ t, bar, text, cancelButton, input, changed }) {
    let correcting = null, button = null;
    const cancel = () => { correcting = null; bar.hidden = true; };
    const start = (message) => {
        correcting = message; input.value = message.content ?? ""; changed();
        const names = (message.attachments ?? []).map((ref) => ref.name).join(", ");
        text.textContent = names ? t("chat.correctingAttachments", { names }) : t("chat.correcting");
        bar.hidden = false; input.focus();
    };
    cancelButton.addEventListener("click", () => { cancel(); input.focus(); });
    input.addEventListener("keydown", (event) => { if (event.key === "Escape" && correcting) { event.preventDefault(); cancel(); } });
    /** [Edit] on the row of the USER's newest message (`whole`: the rows were drawn anew, so the newest is among `messages` or none). */
    const offer = (container, messages, userId, whole) => {
        const own = correctableMessage(messages, userId);
        if (!own && !whole) return;
        button?.remove(); button = null;
        const row = own && container.querySelector(`.message-row[data-message-id="${CSS.escape(own.id)}"] .message-meta`);
        if (!row) return;
        button = document.createElement("button"); button.type = "button"; button.className = "correct-button"; button.textContent = t("chat.correctLast");
        button.addEventListener("click", () => start(own));
        row.append(button);
    };
    /** The rows of the messages corrected by `messages` folded under "Before the edit". */
    const fold = (container, messages) => {
        for (const message of messages) {
            if (!message.corrects) continue;
            const bubble = container.querySelector(`.message-row[data-message-id="${CSS.escape(message.corrects)}"] .bubble`);
            if (!bubble || bubble.parentElement.tagName === "DETAILS") continue;
            const details = document.createElement("details"); details.className = "corrected-fold";
            const summary = document.createElement("summary"); summary.textContent = t("chat.correctedBefore");
            bubble.replaceWith(details); details.append(summary, bubble);
        }
    };
    /**
     * 0.9 (T265): an earlier page drawn above the rows. Its messages corrected by a message drawn below are folded too (the rows
     * say what they correct: data-corrects); [Edit] goes into it only when no message of the USER is drawn below it.
     */
    const showEarlier = (container, messages, userId) => {
        const drawnCorrections = [...container.querySelectorAll(".message-row[data-corrects]")].map((row) => ({ corrects: row.dataset.corrects }));
        fold(container, [...messages, ...drawnCorrections]);
        const earlier = new Set(messages.map((message) => message.id));
        const ownBelow = [...container.querySelectorAll(".message-row[data-user-id]")].some((row) => row.dataset.userId === userId && !earlier.has(row.dataset.messageId));
        if (!ownBelow) offer(container, messages, userId, false);
    };
    return {
        show(container, messages, userId, whole) { fold(container, messages); offer(container, messages, userId, whole); },
        showEarlier,
        current: () => correcting,
        cancel,
    };
}

/** The mark of a correction, under its speaker's name. */
export function correctionMark(t, message) {
    if (!message.corrects) return [];
    const mark = document.createElement("span"); mark.className = "corrected-mark"; mark.textContent = t("chat.correctedMark");
    return [mark];
}
