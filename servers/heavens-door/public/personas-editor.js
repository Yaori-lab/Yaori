// T132 (the screen of its personas): the personas of the Character's card in a window of the editor (the full level, a book only).
// One box for each persona: its ID, name and description; its AI model (the card's when none is chosen); the topics it puts in front;
// what brings it to the front (topics, conversation languages, views of the Character's own, or being called by its name); whether
// it stays in front; its memory (shared, separate, one way, an outside memory added). [Add] adds a box, [Remove] takes one away,
// [Save] writes them into the card (the Character reads them when it starts). What a box does not show (such as its voices) is kept.

const MEMORIES = ["shared", "separate", "one-way", "external"];

/** A list of texts from what is typed: by commas or new lines, without empty ones. */
function listOf(text) {
    return text.split(/[,\n]/u).map((item) => item.trim()).filter(Boolean);
}

/** A labelled field of a box. */
function field(label, input, { element }) {
    const wrap = element("label", "persona-field");
    wrap.append(element("span", "", label), input);
    return wrap;
}

/** A persona's box from what the card has (`persona`), with the AI models it may choose (`models`). */
function personaBox(persona, models, tools) {
    const { t, element } = tools, box = element("div", "memory-item persona-box"), input = (value, type = "text") => {
        const item = element(type === "textarea" ? "textarea" : "input");
        if (type !== "textarea") item.type = type;
        item.value = value ?? "";
        return item;
    };
    const when = persona.when ?? {};
    const parts = {
        id: input(persona.id), name: input(persona.name), description: input(persona.description, "textarea"),
        model: element("select"), topics: input((persona.topics ?? []).join(", ")),
        whenTopics: input((when.topics ?? []).join(", ")), languages: input((when.languages ?? []).join(", ")), views: input((when.views ?? []).join(", ")),
        called: input("", "checkbox"), stays: input("", "checkbox"), memory: element("select"),
    };
    parts.model.append(new Option(t("personas.cardModel"), ""), ...models.map((model) => new Option(model.label, model.id)));
    if (persona.model && !models.some((model) => model.id === persona.model)) parts.model.append(new Option(persona.model, persona.model));
    parts.model.value = persona.model ?? "";
    parts.memory.append(...MEMORIES.map((memory) => new Option(t(`personas.memory.${memory}`), memory)));
    parts.memory.value = persona.memory ?? "shared";
    parts.called.checked = when.called === true; parts.stays.checked = persona.stays === true;
    const remove = element("button", "ghost-button", t("personas.remove"));
    remove.type = "button"; remove.addEventListener("click", () => box.remove());
    box.append(field(t("personas.id"), parts.id, tools), field(t("personas.name"), parts.name, tools), field(t("personas.description"), parts.description, tools),
        field(t("personas.model"), parts.model, tools), field(t("personas.topics"), parts.topics, tools),
        element("p", "form-note", t("personas.whenHint")), field(t("personas.whenTopics"), parts.whenTopics, tools), field(t("personas.languages"), parts.languages, tools),
        field(t("personas.views"), parts.views, tools), field(t("personas.called"), parts.called, tools), field(t("personas.stays"), parts.stays, tools),
        field(t("personas.memoryLabel"), parts.memory, tools), element("p", "form-note", t("personas.memoryHint")), remove);
    box.persona = () => edited(persona, parts);
    return box;
}

/** The persona a box says: what it had that the box does not show, with what the box shows (an empty field: none). */
function edited(before, parts) {
    const { id: _id, name: _name, description: _description, model: _model, topics: _topics, when: _when, stays: _stays, memory: _memory, ...kept } = before;
    const { topics: _t, languages: _l, views: _v, called: _c, ...whenKept } = before.when ?? {}; // R27: what the box does not show is kept
    const when = { ...whenKept, ...(listOf(parts.whenTopics.value).length ? { topics: listOf(parts.whenTopics.value) } : {}),
        ...(listOf(parts.languages.value).length ? { languages: listOf(parts.languages.value) } : {}),
        ...(listOf(parts.views.value).length ? { views: listOf(parts.views.value) } : {}), ...(parts.called.checked ? { called: true } : {}) };
    return { ...kept, id: parts.id.value.trim(), name: parts.name.value.trim(), description: parts.description.value.trim(),
        ...(parts.model.value ? { model: parts.model.value } : {}), ...(listOf(parts.topics.value).length ? { topics: listOf(parts.topics.value) } : {}),
        ...(Object.keys(when).length ? { when } : {}), ...(parts.stays.checked ? { stays: true } : {}),
        ...(parts.memory.value !== "shared" ? { memory: parts.memory.value } : {}) };
}

/**
 * The window: `button` opens it for the Character being edited (`characterId()`, its name `name()`); `load(url)` reads and
 * `save(url, body)` writes (with the edit session); `t` the texts; `element(tag, className, text)` makes an element.
 */
export function installPersonasEditor({ button, dialog, characterId, name, load, save, t, element }) {
    const list = dialog.querySelector("#personas-list"), message = dialog.querySelector("#personas-message"), tools = { t, element };
    let models = [];
    const say = (text) => { message.textContent = text; message.hidden = !text; };
    // R10: [Add] and [Save] wait for the card's list: a list that could not be read is never written over by a save
    const ready = (on) => { for (const id of ["#personas-add", "#personas-save"]) dialog.querySelector(id).disabled = !on; };
    button.addEventListener("click", async () => {
        dialog.querySelector("#personas-title").textContent = t("personas.title", { name: name() });
        list.replaceChildren(); say(""); ready(false); dialog.showModal();
        try {
            const read = await load(`/api/admin/characters/${encodeURIComponent(characterId())}/personas`);
            models = read.models;
            list.append(...read.personas.map((persona) => personaBox(persona, models, tools)));
            ready(true);
        } catch (error) { say(t("personas.failed", { message: error.message })); }
    });
    dialog.querySelector("#personas-add").addEventListener("click", () => list.append(personaBox({}, models, tools)));
    dialog.querySelector("#personas-save").addEventListener("click", async () => {
        try {
            await save(`/api/admin/characters/${encodeURIComponent(characterId())}/personas`, { personas: [...list.children].map((box) => box.persona()) });
            say(t("personas.saved"));
        } catch (error) { say(t("personas.failed", { message: error.message })); }
    });
    for (const close of dialog.querySelectorAll("[data-personas-close]")) close.addEventListener("click", () => dialog.close());
}
