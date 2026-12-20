/** Chat-owned conversation-language preference. Prompt language remains a separate internal concern. */
// The choices are the one list of conversation-languages.js (v0.8.22.102, T85: the same file as the Character's; until 0.8.22.101
// the list was written here and again in the Character's src/speech-language.ts).
import { CONVERSATION_LANGUAGES } from "./conversation-languages.js";
export const CONVERSATION_LANGUAGE_CHOICES = Object.freeze(CONVERSATION_LANGUAGES.map(({ tag, nativeName }) => Object.freeze({ tag, nativeName })));

/**
 * Human-readable name for a BCP 47 tag in the current UI locale, e.g. "yue" -> "Cantonese (yue)".
 * Browsers do not name "wuu" consistently (some show only the tag, others "Wu Chinese"), so Shanghainese uses the
 * UI bundle's own name when a translator is given.
 */
export function languageLabel(tag, uiLocale, t) {
    let name;
    try {
        if (t && new Intl.Locale(tag).language === "wuu") name = t("conversationLanguage.shanghaineseName");
        else name = new Intl.DisplayNames([uiLocale || "en"], { type: "language" }).of(tag);
    } catch { return tag; }
    return name && name !== tag ? `${name} (${tag})` : tag;
}

/** Dropdown text: native name, plus the UI-language name when it differs, e.g. Bengali's own name, then "Bengali" in the UI language, then (bn). */
export function languageChoiceLabel(choice, uiLocale, t) {
    const local = languageLabel(choice.tag, uiLocale, t).replace(/ \([^()]*\)$/u, "");
    const extra = local && local !== choice.tag && local !== choice.nativeName ? ` — ${local}` : "";
    return `${choice.nativeName}${extra} (${choice.tag})`;
}

/** Options for the select. A stored tag that is not in the list is kept as an extra first option. */
export function conversationLanguageOptions(uiLocale, t, current) {
    const options = CONVERSATION_LANGUAGE_CHOICES.map((choice) => ({ value: choice.tag, label: languageChoiceLabel(choice, uiLocale, t) }));
    const known = new Set(options.map((item) => item.value.toLowerCase()));
    if (typeof current === "string" && current && !known.has(current.toLowerCase())) options.unshift({ value: current, label: languageLabel(current, uiLocale, t), extra: true });
    return options;
}

export function installConversationLanguage({ getChat, t, getLocale = () => "en" }) {
    const dialog = document.querySelector("#conversation-language-dialog");
    const form = document.querySelector("#conversation-language-form");
    // v0.8.18.5 ([Mode] and [Language] are one [Conversation language], with [Auto] first and the default):
    // one pull-down; its first choice "" is the automatic mode, the others name the language.
    const tag = document.querySelector("#conversation-language-tag");
    const resolved = document.querySelector("#conversation-language-resolved");
    const error = document.querySelector("#conversation-language-error");
    const save = document.querySelector("#conversation-language-save");
    let chatId = null, busy = false;

    /** Rebuild the options so they follow the UI language and always contain `selected` ("" = Auto, first). */
    function renderOptions(selected) {
        const options = [{ value: "", label: t("conversationLanguage.auto") }, ...conversationLanguageOptions(getLocale(), t, selected)];
        tag.replaceChildren(...options.map((item) => {
            const option = document.createElement("option");
            option.value = item.value; option.textContent = item.label;
            if (item.extra) option.dataset.extra = "true";
            return option;
        }));
        const match = options.find((item) => item.value.toLowerCase() === String(selected ?? "").toLowerCase());
        tag.value = match ? match.value : options[0].value;
    }
    const endpoint = () => `/api/chats/${encodeURIComponent(chatId)}/language`;
    function render(value) {
        renderOptions(value.mode === "explicit" ? value.explicitLanguage : "");
        const sourceKey = value.source === "explicit" ? "explicitSource" : value.source === "auto-sticky" ? "autoStickySource" : "fallbackSource";
        resolved.textContent = t("conversationLanguage.resolved", { language: languageLabel(value.resolvedLanguage, getLocale(), t), source: t(`conversationLanguage.${sourceKey}`) });
    }
    async function request(options = {}) {
        const response = await fetch(endpoint(), { cache: "no-store", ...options });
        const value = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(value.error || response.statusText);
        return value;
    }
    document.querySelector("#conversation-language-open").addEventListener("click", async () => {
        const chat = getChat(); if (!chat || busy) return;
        chatId = chat.id; error.hidden = true; resolved.textContent = ""; renderOptions("");
        document.querySelector("#conversation-language-chat").textContent = chat.title;
        dialog.showModal(); busy = true; save.disabled = true;
        try { render(await request()); }
        catch (value) { error.textContent = String(value?.message ?? value); error.hidden = false; }
        finally { busy = false; save.disabled = false; }
    });
    form.addEventListener("submit", async (event) => {
        event.preventDefault(); if (busy) return;
        busy = true; save.disabled = true; error.hidden = true;
        try {
            const body = tag.value ? { mode: "explicit", language: tag.value } : { mode: "auto" };
            render(await request({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
        } catch (value) { error.textContent = String(value?.message ?? value); error.hidden = false; }
        finally { busy = false; save.disabled = false; }
    });
}
