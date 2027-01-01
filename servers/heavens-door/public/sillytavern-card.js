// v0.8.10.12: read a SillyTavern Character Card (PNG with tEXt "ccv3" or "chara" = base64 JSON) in the browser, so a
// new Character can be created from it. Only the name, personality, description and first_mes are read here (to fill
// the form, v0.8.10.13: personality and first_mes too); the card
// itself is sent as it is, and the Character keeps every card field when it creates its own card.

import { base64ToUtf8 } from "./png-card.js"; // T279: base64 in one place
import { cardFieldsOf } from "./card-texts.js"; // T280

/** { name, description, personality, firstMes, systemPrompt, postHistoryInstructions, fields (T280: nickname, scenario, greetings)[, yaori] } from the card's ccv3 (preferred) or chara metadata, or null when the PNG has none. */
export function readSillyTavernCard(buffer) {
    const bytes = new Uint8Array(buffer);
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 33 || signature.some((value, index) => bytes[index] !== value)) return null;
    const found = cardTextChunks(buffer, bytes);
    for (const keyword of ["ccv3", "chara"]) {
        if (!found[keyword]) continue;
        try {
            const json = JSON.parse(base64ToUtf8(found[keyword]));
            const data = json && typeof json.data === "object" && json.data ? json.data : json;
            const name = typeof data.name === "string" ? data.name.trim() : "";
            if (!name) continue;
            const text = (key) => (typeof data[key] === "string" ? data[key] : "");
            const yaori = yaoriSettingsOf(data);
            return {
                name, description: text("description"), personality: text("personality"), firstMes: text("first_mes"),
                systemPrompt: text("system_prompt"), postHistoryInstructions: text("post_history_instructions"), fields: cardFieldsOf(data), ...(yaori ? { yaori } : {}),
            };
        } catch { /* try the other keyword */ }
    }
    return null;
}

/** v0.8.19.227 (from readSillyTavernCard, complexity rule B): the texts of the PNG's ccv3 and chara tEXt chunks, by keyword. */
function cardTextChunks(buffer, bytes) {
    const view = new DataView(buffer);
    const found = {};
    for (let offset = 8; offset + 12 <= bytes.length;) {
        const length = view.getUint32(offset);
        const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
        if (offset + 12 + length > bytes.length) break;
        if (type === "tEXt") {
            const data = bytes.subarray(offset + 8, offset + 8 + length);
            const zero = data.indexOf(0);
            const keyword = zero > 0 ? String.fromCharCode(...data.subarray(0, zero)).toLowerCase() : "";
            if (keyword === "ccv3" || keyword === "chara") found[keyword] = new TextDecoder("latin1").decode(data.subarray(zero + 1));
        }
        if (type === "IEND") break;
        offset += 12 + length;
    }
    return found;
}

/** v0.8.19.227 (from readSillyTavernCard, complexity rule B): the card's Yaori settings, or null when it has none. */
function yaoriSettingsOf(data) {
    // v0.8.10.16: a card exported from Yaori also carries its Yaori settings (extensions.yaori).
    const own = data.extensions && typeof data.extensions === "object" ? data.extensions.yaori : null;
    return own && typeof own === "object" ? formSettingsOf(own) : null;
}

/** v0.8.10.18: its other Yaori settings, to fill the creation form (never apiKeyEnvs, lineage or sexChanged). (v0.8.19.227: its own function.) */
function formSettingsOf(own) {
    const object = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : undefined);
    return {
        id: typeof own.id === "string" ? own.id : "", birthDate: typeof own.birthDate === "string" ? own.birthDate : "",
        // v0.8.15.19 (B2): a card without sex is created as "unspecified" (Not set), never another type.
        sex: typeof own.sex === "string" && own.sex ? own.sex : "unspecified", preCyberizationSex: typeof own.preCyberizationSex === "string" ? own.preCyberizationSex : "",
        model: typeof own.model === "string" ? own.model : "", cognition: object(own.cognition),
        webSearch: typeof own.webSearch === "boolean" ? own.webSearch : undefined,
        cardSystemPrompt: own.cardSystemPrompt === true, cardPostHistoryInstructions: own.cardPostHistoryInstructions === true,
        // v0.8.11.3: Akane Chat display settings (the form clamps the typing speed).
        activeContextHover: own.activeContextHover === true,
        cardGreetingChoice: own.cardGreetingChoice === true, // T339: how a new chat starts (the form shows the card's)
        modelFollowsDefault: own.modelFollowsDefault === true, // A98-01: whether its AI model follows the default (the form's [Auto] of Cognition / Memory)
        typingSecondsPerCharacter: typeof own.typingSecondsPerCharacter === "number" && Number.isFinite(own.typingSecondsPerCharacter) ? own.typingSecondsPerCharacter : undefined,
        values: cardValuesOf(own.values), // v0.8.19.227
    };
}

/** The file as base64 (for the creation request). */
export function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/u, ""));
        reader.onerror = () => reject(reader.error ?? new Error("The file could not be read."));
        reader.readAsDataURL(file);
    });
}

// v0.8.19.227: the card's values (extensions.yaori.values: its core, what it holds important and good) in a form, one a line.
/** The card's values that are texts (a card read in may have anything there). */
export function cardValuesOf(values) { return Array.isArray(values) ? values.filter((value) => typeof value === "string") : []; }
/** The lines of the values field as the card's values: each trimmed, the empty ones dropped. */
export function valuesFromText(text) { return String(text ?? "").split(/\r?\n/u).map((line) => line.trim()).filter(Boolean); }
/** The values of a card's settings (or of a Character's) as the text of the values field; none: empty. */
export function valuesToText(settings) { return cardValuesOf(settings ? settings.values : undefined).join("\n"); }
