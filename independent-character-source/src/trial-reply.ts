/**
 * v0.8.19.107 (to find the AI model that suits a Character, its replies with several AI models side by side, in
 * Akane Chat's window [Compare AI models]): what Akane Chat asks for one reply of the comparison. The conversation is the window's
 * own (kept in the page only); the Character answers in the chat it has with that USER (its title, people and language), with
 * the AI model asked for, and nothing of it is kept (chat.ts trialCharacterReply). v0.8.19.108: with pictures (trial-images.ts).
 */
import type { AttachmentRef, ChatId, StoredMessage } from "./types.ts";

// v0.8.23.4.1 (T87): any number of messages, each of any length, and a USER name of any length (until then at most 200 messages of
// 20,000 characters, a name of 200): the reply fits the conversation into the model's context as every reply does (R15).

export class TrialReplyError extends Error {
    readonly code: string;
    constructor(code: string, message: string) { super(message); this.code = code; }
}

/** v0.8.19.108: `session`, the page whose pictures are kept (trial-images.ts); a message's pictures by their ids there. */
/** v0.8.19.153: `imageModelId`, the window's image model ("": the AI model's own image models, as before). */
export type TrialRequest = { chatId: ChatId; modelId: string; imageModelId: string; session: string; history: StoredMessage[] };

/**
 * v0.8.19.108: the pictures of a message of the window, by the ids the Character gave them (trial-images.ts). v0.8.23.4 (T87):
 * any number of them, a name of any length (were at most 8, a name at most 200 characters).
 */
function trialAttachments(value: unknown, index: number): AttachmentRef[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new TrialReplyError("invalid_trial_request", `messages[${index}].images is a list.`);
    return value.map((item, at) => {
        const image = item && typeof item === "object" ? item as Record<string, unknown> : {};
        return { id: text(image.id, `messages[${index}].images[${at}].id`, 200), name: text(image.name, `messages[${index}].images[${at}].name`, Number.POSITIVE_INFINITY), mimeType: "image/png", size: 0 };
    });
}

const text = (value: unknown, name: string, max: number): string => {
    if (typeof value !== "string" || !value.trim()) throw new TrialReplyError("invalid_trial_request", `${name} is required.`);
    if (Array.from(value).length > max) throw new TrialReplyError("invalid_trial_request", `${name} is longer than ${max} characters.`);
    return value;
};

/** v0.8.19.153 (the image models in [Compare AI models]): the window's image model; absent or "": the AI model's own. */
function trialImageModel(value: unknown): string { return value === undefined || value === "" ? "" : text(value, "imageModel", 200); }

const withAttachments = (attachments: AttachmentRef[]): { attachments?: AttachmentRef[] } => (attachments.length ? { attachments } : {});

/** v0.8.19.108: a message's words; none when it is a picture only. */
function trialText(value: unknown, index: number, hasImages: boolean): string {
    return hasImages && typeof value === "string" && !value.trim() ? "" : text(value, `messages[${index}].text`, Number.POSITIVE_INFINITY);
}

/** One message of the window: the USER's or the Character's, with its time (now when it is not a time). */
function trialMessage(item: unknown, index: number, chatId: ChatId, user: { id: string; name: string }, character: { id: string; name: string }): StoredMessage {
    const message = item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : {};
    if (message.from !== "user" && message.from !== "character") throw new TrialReplyError("invalid_trial_request", `messages[${index}].from is "user" or "character".`);
    const at = typeof message.at === "string" && Number.isFinite(Date.parse(message.at)) ? new Date(message.at).toISOString() : new Date().toISOString();
    const speaker = message.from === "user" ? { speakerId: user.id, userId: user.id, speakerName: user.name } : { speakerId: character.id, speakerName: character.name };
    const attachments = trialAttachments(message.images, index);
    const content = trialText(message.text, index, attachments.length > 0);
    return { id: `trial-${index + 1}`, chatId, ...speaker, content, timestamp: at, ...withAttachments(attachments) } as StoredMessage;
}

/** The request of Akane Chat's window: { chatId, model, imageModel?, session, user: { id, name }, messages: [{ from, text, at, images? }] } (the last one the USER's). */
export function parseTrialRequest(body: Record<string, unknown>, character: { id: string; name: string }): TrialRequest {
    const chatId = text(body.chatId, "chatId", 200) as ChatId;
    const modelId = text(body.model, "model", 200);
    const session = text(body.session, "session", 200);
    const userInput = body.user && typeof body.user === "object" ? body.user as Record<string, unknown> : {};
    const user = { id: text(userInput.id, "user.id", 200), name: text(userInput.name, "user.name", Number.POSITIVE_INFINITY) };
    if (!Array.isArray(body.messages) || !body.messages.length) throw new TrialReplyError("invalid_trial_request", "messages is required.");
    const history = body.messages.map((item, index) => trialMessage(item, index, chatId, user, character));
    if (history.at(-1)!.speakerId !== user.id) throw new TrialReplyError("invalid_trial_request", "The last message is the USER's.");
    return { chatId, modelId, imageModelId: trialImageModel(body.imageModel), session, history }; // v0.8.19.153: imageModelId
}
