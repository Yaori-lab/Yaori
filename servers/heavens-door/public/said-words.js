// v0.8.22.75 (R17): the reasons Akane Chat gives in the API key window and the router window, in the reader's language. Akane
// Chat answers each of its own reasons with a name (`said.code`) and values (`said.params`) beside the English sentence; the
// words a service answered (the text after an HTTP status, why there was no answer) are shown as they are. A reason without a
// name is shown as it came.

/** Akane Chat's own words in an answer (api-key-check.ts OwnWords). */
export function ownWords(t, said) {
    return t(`apiKey.said.${said.code}`, said.params ?? {});
}

/** An HTTP status with the words a service answered after it (as they came), when it answered any. */
export const httpWords = (status, words) => `HTTP ${status}${words ? `: ${words}` : ""}`;

/** What a router's model typed by name answered when it did not do what it was asked (`refused[]` of a save). */
function answerWords(t, item) {
    const own = item.said ? ownWords(t, item.said) : item.message;
    const base = item.status === null
        ? (item.said ? own : t("apiKey.router.answer.noAnswer", { why: item.message }))
        : httpWords(item.status, own);
    return item.keyWithheld ? `${base} ${t("apiKey.router.savedKeyNotSent")}` : base;
}

/** What a model kept because it is used is used as (`kept[]`: router-models.ts ModelUse). */
export function useWords(t, item) {
    return t(`apiKey.router.use.${item.use}`, { names: item.names.join(", ") });
}

/** The models kept, each with what it is used as; the names refused, each with what it answered. */
export const keptList = (t, kept) => kept.map((item) => `${item.label} (${useWords(t, item)})`).join(", ");
export const refusedList = (t, refused) => refused.map((item) => `${item.id} (${answerWords(t, item)})`).join(", ");

/** The sentence of each named refusal of a router's request (server.ts `said.code`), from its values. */
const ERROR_WORDS = {
    noAnswer: (t, p) => t("apiKey.router.error.noAnswer", { url: p.url, why: p.why }),
    http: (t, p) => t("apiKey.router.error.http", { url: p.url, answer: httpWords(p.status, p.message) }),
    notJson: (t, p) => t("apiKey.router.error.notJson", { url: p.url }),
    noList: (t, p) => t("apiKey.router.error.noList", { url: p.url }),
    nothingChecked: (t) => t("apiKey.router.error.nothingChecked"),
    urlTaken: (t, p) => t("apiKey.router.error.urlTaken", { url: p.url }),
    leftEmpty: (t, p) => [
        t("apiKey.router.error.leftEmpty"),
        p.refused.length ? t("apiKey.router.error.leftEmptyRefused", { names: refusedList(t, p.refused) }) : "",
        p.skipped.length ? t("apiKey.router.error.leftEmptyTaken", { names: p.skipped.join(", ") }) : "",
        t("apiKey.router.error.leftEmptyRemove"),
    ].filter((text) => text !== "").join(" "),
    inUse: (t, p) => t("apiKey.router.error.inUse", { models: keptList(t, p.kept) }),
    inUseAddress: (t, p) => t("apiKey.router.error.inUseAddress", { models: keptList(t, p.kept) }),
};

/** A failed request's reason: by its name when Akane Chat named it (with the note of a saved key not sent), else as it came. */
export function errorWords(t, error) {
    const words = error.said && ERROR_WORDS[error.said.code];
    if (!words) return error.message;
    const text = words(t, error.said.params ?? {});
    return error.said.params?.keyWithheld ? `${text} ${t("apiKey.router.savedKeyNotSent")}` : text;
}

/**
 * The error of a request Akane Chat did not do (its answer `body`, not ok): its sentence, and what the windows word it from: why
 * a key was refused (`refused`), what Akane Chat said by name (`said`), the status and the answer's code. The one way the
 * requests of the API key window and the router window (Akane Chat's page and Heaven's Door's Settings page) carry them.
 */
export function failedAnswer(response, body) {
    return Object.assign(new Error(body.error || `HTTP ${response.status}`), { status: response.status, code: body.code, log: body.log, refused: body.refused, said: body.said });
}
