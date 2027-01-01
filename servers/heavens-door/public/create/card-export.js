// v0.8.18.5 (the Character Card's [Export] in "+ Add" too): the Character Card of a Character not made yet,
// written from what the dialog holds, in the browser. The picture is the one chosen (else the Character Card's, else the
// default picture); the card's data is the loaded card's (every field kept) with the dialog's name and profile, or a new
// SillyTavern card (chara_card_v2); the Yaori settings chosen (birth date, type, AI model) go into extensions.yaori,
// as a Character writes them, so that "+ Add" or Gold Experience reads them back. No ID is written (a new one is made).

import { pngChunks, pngOf, cardTextChunk, base64ToUtf8, cardDataOf, V3_ONLY_DATA_KEYS } from "../png-card.js"; // T279: the chunks and base64 in one place
export { pngChunks };

/** The card JSON of a PNG by its tEXt keyword ("ccv3" or "chara"), or null. */
function cardJson(chunks, keyword) {
    for (const chunk of chunks) {
        if (chunk.type !== "tEXt") continue;
        const zero = chunk.data.indexOf(0);
        if (zero <= 0 || String.fromCharCode(...chunk.data.subarray(0, zero)).toLowerCase() !== keyword) continue;
        try { return JSON.parse(base64ToUtf8(new TextDecoder("latin1").decode(chunk.data.subarray(zero + 1)))); } catch { return null; }
    }
    return null;
}
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
/** T338: a part of the loaded card with its texts under `data` (a V1 card has them at its top: in this part's shape); one that holds no card: null. */
function partOf(json, spec, version) {
    const data = cardDataOf(json);
    if (data && data !== json) return json;
    return typeof data?.name === "string" ? { spec, spec_version: version, data } : null;
}
/** T338: the V2 card of a V3 card: all of its data but what only a V3 card has. */
function v2Of(v3) {
    return { spec: "chara_card_v2", spec_version: "2.0", data: Object.fromEntries(Object.entries(v3.data).filter(([key]) => !V3_ONLY_DATA_KEYS.includes(key))) };
}

/** The card's JSON with the dialog's values (the loaded card's other fields kept). */
/** v0.8.19.227 (from withValues, complexity rule B): the card's Yaori settings with the form's choices (birth date, type, the sex before cyberization, AI model, values). */
function yaoriSettingsWith(own, values) {
    const yaori = isObject(own) ? own : {};
    delete yaori.id; // a new Character gets its own ID
    const settings = { ...yaori, ...(values.birthDate ? { birthDate: values.birthDate } : {}), sex: values.sex || "unspecified", ...(values.preCyberizationSex ? { preCyberizationSex: values.preCyberizationSex } : {}), ...(values.model ? { model: values.model } : {}) };
    if (!values.preCyberizationSex) delete settings.preCyberizationSex;
    if (!values.birthDate) delete settings.birthDate;
    setCardValues(settings, values.cardValues); // v0.8.19.227
    return settings;
}
/** v0.8.19.227: the card's values typed in the form (none: none). */
function setCardValues(settings, list) {
    if (Array.isArray(list) && list.length) settings.values = list;
    else delete settings.values;
}
/**
 * T339: the nickname, the scenario and the greetings typed in the form (each only when the screen gives it: Gold Experience). The
 * nickname and the group-only greetings are a V3 card's alone (an empty nickname: none).
 */
function setCardTexts(data, spec, values) {
    if (typeof values.scenario === "string") data.scenario = values.scenario;
    if (Array.isArray(values.alternateGreetings)) data.alternate_greetings = values.alternateGreetings;
    if (spec !== "chara_card_v3") return;
    if (typeof values.nickname === "string") { if (values.nickname.trim()) data.nickname = values.nickname.trim(); else delete data.nickname; }
    if (Array.isArray(values.groupOnlyGreetings)) data.group_only_greetings = values.groupOnlyGreetings;
}
/** T339: whether the form gives what only a V3 card carries (a nickname, group-only greetings). */
function givesV3Texts(values) {
    return (typeof values.nickname === "string" && values.nickname.trim() !== "") || (Array.isArray(values.groupOnlyGreetings) && values.groupOnlyGreetings.length > 0);
}
function withValues(json, spec, version, values) {
    const card = json ? structuredClone(json) : { spec, spec_version: version, data: {} };
    const data = card.data;
    for (const [key, empty] of [["name", ""], ["description", ""], ["personality", ""], ["scenario", ""], ["first_mes", ""], ["mes_example", ""], ["creator_notes", ""], ["system_prompt", ""], ["post_history_instructions", ""], ["alternate_greetings", []], ["tags", []], ["creator", ""], ["character_version", ""]]) if (data[key] === undefined) data[key] = empty;
    data.name = values.name;
    data.description = values.description;
    // v0.8.18.10: Gold Experience's form has the personality and the first message too (absent: the card's kept)
    if (typeof values.personality === "string") data.personality = values.personality;
    if (typeof values.firstMes === "string") data.first_mes = values.firstMes;
    setCardTexts(data, spec, values); // T339
    if (!isObject(data.extensions)) data.extensions = {};
    data.extensions.yaori = yaoriSettingsWith(data.extensions.yaori, values);
    // T280: a V3 card exported now: modification_date the time of the export, creation_date kept (none: now); Unix seconds
    if (spec === "chara_card_v3") {
        const now = Math.floor(Date.now() / 1000);
        data.modification_date = now;
        if (!(typeof data.creation_date === "number" && data.creation_date > 0)) data.creation_date = now;
    }
    // SillyTavern reads the top-level fields of a V2 card too
    if (card.spec === "chara_card_v2") Object.assign(card, { name: data.name, description: data.description, personality: data.personality, first_mes: data.first_mes, scenario: data.scenario, mes_example: data.mes_example });
    return card;
}

/**
 * The PNG of the card: `picture` (the chosen picture, the card or the default picture; a PNG), `card` (the loaded Character
 * Card's PNG or null) and the dialog's `values` { name, description, birthDate, sex, preCyberizationSex, model } (v0.8.18.10: and
 * personality, firstMes when the screen has them: Gold Experience; T339: and nickname, scenario, alternateGreetings, groupOnlyGreetings.
 * A card without a V3 part gets one when the form gives what only V3 carries; T338: one without a V2 part (a CHARX or JSON V3 card
 * loaded into the form) gets it from its V3 part).
 */
export function buildCardPng(picture, card, values) {
    const pictureChunks = pngChunks(picture);
    if (!pictureChunks) throw new Error("The picture is not a PNG image.");
    const cardChunks = card ? pngChunks(card) ?? [] : [];
    const loadedV3 = partOf(cardJson(cardChunks, "ccv3"), "chara_card_v3", "3.0");
    const v2 = withValues(partOf(cardJson(cardChunks, "chara"), "chara_card_v2", "2.0") ?? (loadedV3 && v2Of(loadedV3)), "chara_card_v2", "2.0", values);
    const v3 = loadedV3 ?? (givesV3Texts(values) ? { spec: "chara_card_v3", spec_version: "3.0", data: structuredClone(v2.data) } : null); // T339
    const keep = pictureChunks.filter((chunk) => !(chunk.type === "tEXt" && /^(?:chara|ccv3)\0/iu.test(new TextDecoder("latin1").decode(chunk.data.subarray(0, 6)))) && chunk.type !== "IEND");
    const texts = [cardTextChunk("chara", v2), ...(v3 ? [cardTextChunk("ccv3", withValues(v3, "chara_card_v3", "3.0", values))] : [])];
    return pngOf([...keep, ...texts, { type: "IEND", data: new Uint8Array(0) }]);
}
