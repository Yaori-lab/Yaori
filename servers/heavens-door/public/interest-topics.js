// 0.9.45 (T47, the second part): the topics the Character gave its interests, in a window of the editor (only to look at). One box
// for each topic: its name, how many of its interests are in the Active Context now and how many it put under it, and the texts of
// its interests (those now first; the others marked as not now); how many cannot be read now is said. The topics with interests
// now come first, the others the one named last first; the interests now without a topic are last, under "no topic name".
// Nothing here changes anything.

/** One topic's box: its name and counts, then the texts of its interests. */
function topicBox(topic, { t, element }) {
    const box = element("div", topic.now ? "memory-item interest-topic-now" : "memory-item"), head = element("div", "memory-item-head");
    head.append(element("strong", "", topic.topic), element("span", "", t("interestTopics.counts", { now: topic.now, items: topic.items })));
    box.append(head);
    for (const item of topic.texts) {
        const text = element("p", item.now ? "memory-item-text" : "memory-item-text interest-not-now");
        if (!item.now) text.append(element("span", "interest-not-now-label", t("interestTopics.notNow")));
        text.append(item.text);
        box.append(text);
    }
    if (topic.unread) box.append(element("p", "memory-item-meta", t("interestTopics.unread", { count: topic.unread })));
    return box;
}

/** The box of the interests now that have no topic (none when every one has one). */
function unnamedBox(texts, { t, element }) {
    const box = element("div", "memory-item"), head = element("div", "memory-item-head");
    head.append(element("strong", "", t("interestTopics.unnamed")), element("span", "", t("interestTopics.counts", { now: texts.length, items: texts.length })));
    box.append(head, ...texts.map((text) => element("p", "memory-item-text", text)));
    return box;
}

/**
 * The window: `button` opens it for the Character being edited (`characterId()`, its name `name()`), `load(url)` reads the topics
 * (with the edit session), `t` the texts, `element(tag, className, text)` makes an element.
 */
export function installInterestTopics({ button, dialog, characterId, name, load, t, element }) {
    const list = dialog.querySelector("#interest-topics-list"), message = dialog.querySelector("#interest-topics-message");
    button.addEventListener("click", async () => {
        dialog.querySelector("#interest-topics-title").textContent = t("interestTopics.title", { name: name() });
        list.replaceChildren(); message.hidden = true; dialog.showModal();
        try {
            const { topics, unnamed } = await load(`/api/admin/characters/${encodeURIComponent(characterId())}/interest-topics`);
            const tools = { t, element };
            list.append(...topics.map((topic) => topicBox(topic, tools)), ...(unnamed.length ? [unnamedBox(unnamed, tools)] : []));
            if (!topics.length && !unnamed.length) list.append(element("p", "form-note", t("interestTopics.none")));
        } catch (error) { message.textContent = t("conceptMap.failed", { message: error.message }); message.hidden = false; }
    });
    for (const close of dialog.querySelectorAll("[data-interest-topics-close]")) close.addEventListener("click", () => dialog.close());
}
