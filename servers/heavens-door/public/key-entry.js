// T350 (Settings takes an API key and the AI of this device as the first screen does): the one field for a key of any company, used
// by the first screen (settings/first-start.js) and by [API keys / local LLM settings] (api-keys.js). What is pasted into it, or typed and
// taken, is looked at on this page only: who issued it by its shape (key-company.js), else the user says it. It goes out when [Connect to ...] is
// pressed, to the addresses shown beside it only, and is saved only when that company takes it; a service used as a router asks which of its models
// to use first. What did not work is said under the field, with what to do next. The same file in Akane Chat and Heaven's Door.
import { COMPANIES, companyOf, hostsOf, judgeKey, keyAsCopied, SAKANA_CONTRACTS } from "./key-company.js";
import { usd } from "./model-price.js";
import { errorWords, httpWords, ownWords } from "./said-words.js";

const COMPANY_WORDS = { sakana_payg: "sakanaPayg", sakana_subscription: "sakanaSubscription", brave_search: "braveSearch" };
/** The name of a key's company; of what is no company of key-company.js (a contract of Sakana's, a router, Brave Search), in the reader's language. */
export function companyName(t, slot) { return COMPANIES[slot]?.name ?? t(`characterEditor.apiKey.providers.${COMPANY_WORDS[slot] ?? slot}`); }
/** Why a key is sent nowhere, by its shape: it is of a service that is no AI, or none of its company's that an AI answers to; "" for every other key. */
export function neverSent(t, key) {
    const { unusable, secretOf } = judgeKey(key);
    if (secretOf) return t(`${WORDS}.secret`, { vendor: secretOf });
    return unusable ? t(`${WORDS}.unusable`, { vendor: unusable.map((one) => companyName(t, one)).join(" / ") }) : "";
}
/** [slot, name] pairs by name (the UI language's collation). */
export function byName(pairs, locale) { return [...pairs].sort((a, b) => a[1].localeCompare(b[1], locale, { sensitivity: "base", numeric: true })); }
/** The company of key-company.js whose address a router has, by its name; undefined for every other router (it has its URL only). */
export const companyAt = (url) => Object.values(COMPANIES).find(({ base }) => base === url)?.name;

const sendJson = (request, url, method, body) => request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
/** A key saved everywhere, or (an empty one) taken out; `model`: the one chosen of a service used as a router. */
export function putKey(request, slot, key, model) { return sendJson(request, "/api/admin/api-keys", "PUT", { slot, key, ...(model ? { model } : {}) }); }

/** Why a service's list of models was not received, as a refused key says it (said-words.js: what Akane Chat answered by name); null for anything else. */
function listRefusal({ said }) {
    if (said?.code === "http") return { kind: "refused", ofList: true, status: said.params.status, message: said.params.message };
    return said?.code === "noAnswer" ? { kind: "unreachable", status: null, message: said.params.why } : null;
}
/** The answers of a service used as a router that are of the model asked, not of the key. */
const OF_THE_MODEL = new Set([400, 404, 410, 422]);
/** Whether a service used as a router answered of the model asked (also with a success that holds no message), not of the key. */
const ofTheModel = ({ slot, status, said }) => Boolean(COMPANIES[slot]?.models) && (OF_THE_MODEL.has(status) || said?.code === "noMessage");
/** Whether nothing was said of the key: no list at the address, an answer without a message, one that sends on to another address, nothing to ask with. */
const saysNothing = ({ ofList, status, said }) => status === null || status >= 300 && status < 400 || said?.code === "noMessage" || Boolean(ofList) && OF_THE_MODEL.has(status);
/** What kind of failure a refusal of a key is, of those the field has words for ("other": only what the service said). */
export function failureKind(refused) {
    if (refused.kind === "unreachable") return refused.kind;
    const { status } = refused;
    if (ofTheModel(refused)) return "badModel";
    if (status === 402 || /location is not supported/iu.test(refused.message ?? "")) return "noFree";
    if (saysNothing(refused)) return "other";
    return status === 429 || status >= 500 ? "busy" : "refused";
}

/** What the service answered, as it came: the HTTP status and its words (no answer: the system's). */
function serviceWords(t, { status, said, message }) {
    const own = said ? ownWords(t, said) : message;
    return status === null ? own : httpWords(status, own);
}

const WORDS = "characterEditor.apiKey.entry";
/** Two choices that are no company of key-company.js: any other OpenAI-compatible service, and the companies not shown yet. */
const ROUTER = "router", OTHER = "other";
const el = (tag, className) => { const node = document.createElement(tag); if (className) node.className = className; return node; };
/** An element whose words follow the UI language (data-i18n, drawn again by the page). */
function worded(t, tag, className, key) { const node = el(tag, className); node.dataset.i18n = key; node.textContent = t(key); return node; }

/** A large button that opens a window ([AI on this device]): its name, and under it a line that the page writes. */
export function wayButton(t, id, name) {
    const button = el("button", "first-start-other"), words = el("span"), line = el("span", "first-start-small"), mark = el("span");
    button.type = "button"; button.id = id; mark.ariaHidden = "true"; mark.textContent = "›";
    words.append(worded(t, "strong", "", name), line); button.append(words, mark);
    return { button, line };
}

/**
 * The field. `id`: the input's; `label`, `hint`: the words over and under it; `request(url, options)`: Akane Chat asked, its answer's JSON; `onSaved(slot, answer)`: it was saved;
 * `openRouter(key)`: the router's window, a new router with this key; `withLocal()`: [words, what it does] of the AI of this device, or nothing where it cannot be used;
 * `onBusy(on)`: a key is being checked.
 */
export function keyEntry({ t, id, label, hint, request, onSaved, openRouter, withLocal = () => null, onBusy = () => {}, locale = () => document.documentElement.lang || "en" }) {
    const form = el("form", "key-entry-field"), input = el("input", "first-start-key"), take = worded(t, "button", "first-start-take", `${WORDS}.paste`), row = el("div", "first-start-row");
    const title = worded(t, "label", "first-start-label", label), note = el("div", "first-start-note");
    title.htmlFor = id;
    Object.assign(input, { id, type: "password", autocomplete: "off", spellcheck: false, maxLength: 4096, placeholder: t(`${WORDS}.placeholder`) });
    input.dataset.i18nPlaceholder = `${WORDS}.placeholder`;
    take.type = "submit"; row.append(input, take);
    form.append(title, row, worded(t, "p", "first-start-small", hint), worded(t, "p", "first-start-small", `${WORDS}.noKey`));
    note.id = `${id}-note`; note.hidden = true; note.setAttribute("role", "status");
    let busy = false;
    const words = (key, values) => t(`${WORDS}.${key}`, values);

    function actionButton(text, act) {
        const button = el("button", "small-button");
        button.type = "button"; button.textContent = text; button.addEventListener("click", act);
        return button;
    }
    function clear() { note.hidden = true; }
    /** What happened, what to do next ([words, what it does] or an element; the first one first), and what the service itself said. */
    function say(heading, text = "", actions = [], failed = true, service = "") {
        const strong = el("strong"), line = el("p"), its = el("p", "first-start-small"), next = el("div", "first-start-row");
        strong.textContent = heading; line.textContent = text; line.hidden = !text;
        next.append(...actions.filter(Boolean).map((item) => item instanceof Node ? item : actionButton(...item)));
        its.textContent = service; its.dir = "auto"; its.hidden = !service;
        note.replaceChildren(strong, line, its, next);
        note.classList.toggle("failed", failed);
        note.hidden = false;
        note.scrollIntoView({ block: "nearest" });
    }
    function setBusy(on) { busy = on; form.toggleAttribute("aria-busy", on); input.disabled = on; take.disabled = on; onBusy(on); }

    const again = (key, slot) => [words("again"), () => { void tryKey(key, slot); }], pasteAgain = () => [words("pasteKey"), () => { clear(); input.focus(); input.select(); }];
    /** What each kind of failure offers next. */
    const NEXT = {
        refused: () => [pasteAgain()], noFree: () => [pasteAgain(), withLocal()], badModel: (key, slot) => [again(key, slot)],
        busy: (key, slot) => [again(key, slot), withLocal()], other: (key, slot) => [again(key, slot), pasteAgain()], unreachable: (key, slot) => [again(key, slot), pasteAgain(), withLocal()],
    };
    function sayFailure(key, slot, error) {
        const refused = error.refused ?? listRefusal(error);
        if (!refused) { say(words("otherTitle"), errorWords(t, error), [again(key, slot)]); return; }
        const kind = failureKind(refused), stopped = refused.stoppedAt ? t(`apiKey.stoppedAt.${refused.stoppedAt}`) : refused.message;
        const text = kind === "other" ? "" : words(kind, { vendor: companyName(t, slot), stopped });
        say(words(`${kind}Title`), text, [...NEXT[kind](key, slot), kind === "refused" && keysLink(slot)], true, serviceWords(t, refused));
    }
    /** The company's page where a key is made, where it is known. */
    function keysLink(slot) {
        const { keysUrl } = companyOf(slot) ?? {};
        if (!keysUrl) return null;
        const link = worded(t, "a", "key-page-link", `${WORDS}.keysPage`);
        link.href = keysUrl; link.target = "_blank"; link.rel = "noopener noreferrer";
        return link;
    }
    async function tryKey(key, slot) {
        if (companyOf(slot).models) { await askModel(key, slot); return; }
        await saveKey(key, slot);
    }
    /** One step with the key's company (a request that says "checking" meanwhile): its answer, or null when it failed, which is said. */
    async function withCompany(key, slot, ask, doing = words("checking", { vendor: companyName(t, slot) })) {
        say(doing, "", [], false); setBusy(true);
        let answer = null, failure = null;
        try { answer = await ask(); } catch (error) { failure = error; }
        setBusy(false);
        if (failure?.refused?.kind === "unsure") askCompany(key, SAKANA_CONTRACTS, [words("contractTitle", { vendor: companyName(t, slot) }), ""]); // Sakana's key whose contract its service did not tell
        else if (failure) sayFailure(key, slot, failure);
        return failure ? null : answer;
    }
    async function saveKey(key, slot, model) {
        const answer = await withCompany(key, slot, () => putKey(request, slot, key, model));
        if (!answer) return;
        clear(); input.value = "";
        await onSaved(slot, answer);
    }
    /**
     * A service used as a router: its models are listed, and the user says which to use first (a usual one is chosen already). A list says nothing of the key
     * (some services give it to anyone): the key is checked when it is saved.
     */
    async function askModel(key, slot) {
        const { base, models: usual } = companyOf(slot);
        const list = await withCompany(key, slot, () => sendJson(request, "/api/admin/router/models", "POST", { slot: "", url: base, key }), t("apiKey.router.receiving"));
        if (!list) return;
        const { models } = list;
        if (!models.length) { if (usual.length) await saveKey(key, slot); else go(key, ROUTER); return; } // a list that names none: a usual model is tried, or the names are asked for
        const form = el("form", "key-company-choice"), select = el("select"), use = worded(t, "button", "first-start-take", `${WORDS}.useModel`);
        select.required = true; select.ariaLabel = words("modelTitle"); use.type = "submit";
        select.append(el("option"), ...models.map((model) => {
            const option = el("option"), price = model.input === undefined ? "" : ` (${t("apiKey.router.price", { input: usd(model.input), output: usd(model.output) })})`;
            option.value = model.id; option.textContent = `${model.name}${price}`;
            return option;
        }));
        select.value = usual.find((id) => models.some((model) => model.id === id)) ?? "";
        form.append(select, use);
        form.addEventListener("submit", (event) => { event.preventDefault(); void saveKey(key, slot, select.value); });
        say(words("modelTitle"), words("model", { vendor: companyName(t, slot) }), [form], false);
        select.focus({ preventScroll: true });
    }
    /** Where a company's keys are sent, as shown before any is. */
    const sentTo = (slot) => hostsOf(slot).join(", ");
    /** One of the companies to choose from, with where its keys are sent. */
    function companyChoice(slot) {
        const choice = el("label"), radio = el("input"), name = el("span");
        Object.assign(radio, { type: "radio", name: `${id}-company`, value: slot, required: true });
        name.textContent = slot === OTHER ? words("other") : companyName(t, slot);
        if (companyOf(slot)) { const host = el("span", "first-start-small"); host.textContent = sentTo(slot); host.dir = "ltr"; name.append(" ", host); }
        choice.append(radio, name);
        return choice;
    }
    /** Every company there is, by name, then any other OpenAI-compatible service. */
    const everyCompany = () => [...byName(Object.keys(COMPANIES).map((slot) => [slot, companyName(t, slot)]), locale()).map(([slot]) => slot), ROUTER];
    /** What choosing `slot` leads to: the other companies, the router's window with the key, or the company itself, asked. */
    function go(key, slot) {
        if (slot === OTHER) askCompany(key, everyCompany());
        else if (slot === ROUTER) { clear(); openRouter(key); }
        else void tryKey(key, slot);
    }
    /** What to know before a key goes to the company: that some of its keys are not for AI models ("" for the others). */
    const beforeConnect = (slot) => companyOf(slot)?.mixed ? words("mixed", { vendor: companyName(t, slot) }) : "";
    /** The user says who issued the key (or, asked so: `asked`, its title and text, which contract it is of). Nothing is sent before the button, which names the company, is pressed. */
    function askCompany(key, slots, asked = [words("unknownTitle"), words("issuer")]) {
        const form = el("form", "key-company-choice"), next = worded(t, "button", "first-start-take", `${WORDS}.next`), told = el("p", "first-start-small");
        next.type = "submit";
        form.append(...slots.map(companyChoice), told, next);
        told.hidden = true;
        const chosen = () => form.querySelector("input:checked").value;
        form.addEventListener("change", () => {
            const company = companyOf(chosen());
            next.textContent = company ? words("connect", { vendor: companyName(t, chosen()) }) : words("next");
            told.textContent = beforeConnect(chosen()); told.hidden = !told.textContent;
        });
        form.addEventListener("submit", (event) => { event.preventDefault(); go(key, chosen()); });
        say(...asked, [form], false);
        form.querySelector("input").focus({ preventScroll: true });
    }
    /** The company the key's shape names, and where the key would be sent; [Connect to ...] sends it. */
    function confirmCompany(key, slot, mark) {
        const facts = el("dl", "key-facts"), connect = el("button", "first-start-take");
        for (const [name, value] of [[words("issuedBy"), companyName(t, slot)], [t("apiKey.value"), `${mark}••••••••`], [words("sentTo"), sentTo(slot)]]) {
            const term = el("dt"), fact = el("dd"), text = el("bdi");
            term.textContent = name; text.textContent = value; fact.append(text); facts.append(term, fact);
        }
        connect.type = "button"; connect.textContent = words("connect", { vendor: companyName(t, slot) });
        connect.addEventListener("click", () => { void tryKey(key, slot); });
        say(words("foundTitle"), beforeConnect(slot), [facts, connect, [words("notIssuer"), () => askCompany(key, everyCompany())]], false);
        connect.focus({ preventScroll: true });
    }
    /** A key pasted or typed: who issued it by its shape, else the user is asked. Nothing is sent here. */
    function takeKey(text) {
        const key = keyAsCopied(text);
        if (!key || busy) return;
        input.value = key;
        const { slot, mark, unusable, noKey, like } = judgeKey(key), never = neverSent(t, key);
        if (never) say(words("unusableTitle"), never, [pasteAgain(), ...(unusable ?? []).map(keysLink)]);
        else if (noKey) go(key, ROUTER);
        else if (slot) confirmCompany(key, slot, mark);
        else askCompany(key, like.length ? [...like, OTHER] : everyCompany());
    }
    /** What is in the field, or what was copied, is taken: the button beside the field, and Enter in it. */
    async function takeField() {
        if (!input.value.trim()) { try { input.value = await navigator.clipboard.readText(); } catch { /* the browser does not let a page read what was copied: pasted by hand */ } }
        if (input.value.trim()) takeKey(input.value); else input.focus();
    }
    form.addEventListener("submit", (event) => { event.preventDefault(); void takeField(); });
    input.addEventListener("input", clear); // what is under the field is of the key that was there
    input.addEventListener("paste", (event) => {
        const text = event.clipboardData?.getData("text") ?? "";
        if (text.trim()) { event.preventDefault(); takeKey(text); }
    });
    return { form, note, input, takeKey, say, clear, isBusy: () => busy };
}
