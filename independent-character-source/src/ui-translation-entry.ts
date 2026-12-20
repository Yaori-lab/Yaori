/**
 * T165: run by Akane Chat in IC-Source's folder (node src/ui-translation-entry.ts <input> <output>), not by a Character.
 * <input>: { "code", "name", "texts": [English words] }. <output>: { "translations": { English: translated }, "failedGroups": n }.
 * Each group done is one line on stdout: { "done": groups done, "total": groups }. The default AI model (Akane Chat's setting,
 * IC-Source's config/settings.json defaultModel) on its fallback route translates, with IC-Source's own keys (.env).
 * A group whose answer cannot be read is left out (its words stay English; [Translate the rest] asks for them again).
 * No default AI model, or an input that cannot be read, is an error (exit code 1, the reason on stderr).
 * T188 (audit 0.8.23.52 MA-01): its calls (each model the route tries) go to AI Model Activity as Akane Chat's (<input>'s
 * "activity": the ID, name and version Akane Chat's own calls have there, image-chat-activity.ts), purpose ui_translation, with
 * Akane Chat's heartbeat while it runs. Not the words nor the translations: only what every call says (model, tokens, time).
 */
import "./own-env.ts"; // IC-Source's own .env decides the keys (as a Character's does)
import { writeFileSync } from "node:fs";
import { getDefaultModelSetting, getLlmActivityConnectionConfig, getServicePortsConfig, loadConfiguration, type ModelConfig } from "./config.ts";
import { llmActivityTransportConfig, sendCalls, sendingWithHeartbeat } from "./llm-activity-transport.ts";
import { resolveProviderApiKey } from "./api-keys.ts";
import { ConfiguredFallbackModel } from "./model-router.ts";
import { requiredStoredJson, storedShape } from "./stored-file.ts";
import { uiTranslationGroups, uiTranslationInput, uiTranslationsOf, uiTranslationSystem, type UiTranslationLanguage } from "./ui-translation.ts";

type ActivityOwner = { id: string; name: string; version: string };
type UiTranslationRequest = UiTranslationLanguage & { texts: string[]; activity: ActivityOwner };
const requestShape = storedShape<UiTranslationRequest>({ code: "string", name: "string", texts: ["string"], activity: { id: "string", name: "string", version: "string" } });

/** The default AI model on its route (an error when none is chosen yet). */
function defaultModel(): ConfiguredFallbackModel {
    const id = getDefaultModelSetting();
    if (!id) throw new Error("No default AI model is set (Settings, Default AI model).");
    return new ConfiguredFallbackModel(id, undefined, undefined, { advanceOnPolicyRefusal: true });
}

/** A model's answer room: its maxTokens, which the check of models.json gives every model (models-file.ts). */
function answerRoomOf(entry: ModelConfig): number {
    if (entry.maxTokens === undefined) throw new Error(`Model ${entry.id} has no maxTokens after the check of models.json.`);
    return entry.maxTokens;
}

/** One group's translations (null when its answer cannot be read; the reason is logged). */
async function translatedGroup(model: ConfiguredFallbackModel, language: UiTranslationLanguage, group: readonly string[], owner: ActivityOwner): Promise<Map<string, string> | null> {
    try {
        const answer = await model.streamText({
            getApiKey: (provider, configuredEnvName) => resolveProviderApiKey(provider, [configuredEnvName]),
            system: uiTranslationSystem(language), messages: [{ role: "user", content: uiTranslationInput(group) }],
            allowWebSearch: false, logLabel: `UiTranslation:${language.code}`, onText() {},
            telemetry: { characterId: owner.id, purpose: "ui_translation", fallbackIndex: 0 },
        });
        const translations = uiTranslationsOf(group, answer);
        if (!translations) console.warn(`[UiTranslation] ${language.code}: an answer was not a JSON object; its ${group.length} words stay English.`);
        return translations;
    } catch (error) {
        console.warn(`[UiTranslation] ${language.code}: a group of ${group.length} words stays English: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

async function main(inputFile: string, outputFile: string): Promise<void> {
    loadConfiguration();
    const request = requiredStoredJson(inputFile, requestShape);
    const model = defaultModel();
    const closeLlmActivity = sendingWithHeartbeat(sendCalls(llmActivityTransportConfig(getServicePortsConfig(), getLlmActivityConnectionConfig())), request.activity);
    try { await translateInto(model, request, outputFile); }
    finally { await closeLlmActivity(); }
}

/** The words translated group by group, each group's end told on stdout, and the answer written. */
async function translateInto(model: ConfiguredFallbackModel, request: UiTranslationRequest, outputFile: string): Promise<void> {
    const answerTokens = Math.min(...model.route.map((entry) => answerRoomOf(entry)));
    const groups = uiTranslationGroups(request.texts, answerTokens);
    const translations: Record<string, string> = {};
    let failedGroups = 0;
    for (const [index, group] of groups.entries()) {
        const done = await translatedGroup(model, request, group, request.activity);
        if (done) for (const [english, translated] of done) translations[english] = translated;
        else failedGroups += 1;
        process.stdout.write(`${JSON.stringify({ done: index + 1, total: groups.length })}\n`);
    }
    writeFileSync(outputFile, JSON.stringify({ translations, failedGroups }));
}

const [inputFile, outputFile] = process.argv.slice(2);
if (!inputFile || !outputFile) {
    console.error("Usage: node src/ui-translation-entry.ts <input.json> <output.json>");
    process.exit(1);
}
main(inputFile, outputFile).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
});
