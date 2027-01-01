/**
 * v0.8.19.19 (the chat with an image model is to come back after closing, the image model being registered as a Character of its own; decided: one made per image model by the USER, the message is the prompt as it is, 1:1 only, the window goes; a reference image stays until [×] (0.8.19.20), a drawing cut by a stop of Akane Chat is answered "send it again", the icon is the image model's kind): an image model as a partner to talk with.
 *
 * It is not a Character (no process, no AI model to speak, no memory): Akane Chat keeps it in config/image-partners.json and
 * answers for it. Its individual chat is made as a Character's is (chats.ts). A message to it is a job of Akane Chat: the
 * picture is drawn by the partner's image model (model-details.ts drawWithSourceImageModel), and arrives as the partner's
 * message with the PNG attached, whether or not a page is open. A job is kept in data/image-jobs.json until it ends; one that
 * a stop of Akane Chat cut is answered at the next start.
 */
import { existsSync } from "node:fs";
import { StoredDataError } from "./stored-file.ts";
import { requiredStoredObject } from "./stored-object.ts";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { partnerLines } from "./image-partner-lines.ts"; // v0.8.19.168
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
// v0.8.22.76 (R13): the sizes an OpenAI image model takes, the screens' one list (v0.8.19.26 to 0.8.22.75: OPENAI_PARTNER_SIZES here, a copy)
import { OPENAI_IMAGE_SIZES } from "../public/image-size.js";

// v0.8.19.26 (the name and the image model's settings in a popup, editable at any time; the picture's width and height each
// in its own field): `size` "WxH" asked of the image model for this partner (absent: the image model's own size in models.json).
// v0.8.19.63: `timeoutSeconds` (v0.8.19.64: 1 second or more, no upper bound) and `referenceStrength` (above 0, at most 1; an image server's model) of its own
export type ImagePartner = { id: string; name: string; imageModel: string; size?: string; timeoutSeconds?: number; referenceStrength?: number; producerUserId: string; createdAt: string };
/** v0.8.19.63: a timeout of whole seconds (v0.8.19.64: 1 or more, no upper bound; the drawing waits at most a timer's longest), or null. */
export function partnerTimeoutOf(value: unknown): number | null { const n = Number(value); return Number.isSafeInteger(n) && n >= 1 ? n : null; } // v0.8.19.64: 1 s or more, no upper bound
/** v0.8.19.63: a reference strength above 0 and at most 1, or null. */
export function partnerStrengthOf(value: unknown): number | null { const n = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN; return Number.isFinite(n) && n > 0 && n <= 1 ? n : null; }
const PARTNER_SIZE = /^(\d{2,4})x(\d{2,4})$/u;
/** v0.8.19.26: a size "WxH" each side 64 to 2048, or null. */
export function partnerSizeOf(value: unknown): string | null {
    const match = typeof value === "string" ? PARTNER_SIZE.exec(value.trim()) : null;
    if (!match) return null;
    const width = Number(match[1]), height = Number(match[2]);
    return width >= 64 && width <= 2048 && height >= 64 && height <= 2048 ? `${width}x${height}` : null;
}
// v0.8.19.20: no parameter properties (Node's type stripping refuses them: 0.8.19.19 did not start)
export class ImagePartnerError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

export const IMAGE_PARTNERS_FILE = path.resolve("config/image-partners.json");
export const IMAGE_JOBS_FILE = path.resolve("data/image-jobs.json");
/** v0.8.19.23 (a reference image stays until [×]): each partner chat's reference images (attachment IDs). */
export const IMAGE_REFERENCES_FILE = path.resolve("data/image-partner-references.json");
export const MAX_PARTNER_REFERENCES = 3;
const ATTACHMENT_ID = /^[a-f0-9-]{36}$/u;
/** An image partner's ID: "img-" and 12 hex digits (never the ID of a Character, which a Character chooses itself). */
export const IMAGE_PARTNER_ID = /^img-[a-f0-9]{12}$/u;
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;
export const MAX_PARTNER_NAME = 40;
export const MAX_IMAGE_PARTNERS = 50;

function writeJson(file: string, value: unknown): void {
    const temp = `${file}.${process.pid}.tmp`;
    writeFileDurableSync(temp, `${JSON.stringify(value, null, 2)}\n`);
    placeWrittenSync(temp, file);
}

/** v0.8.23.9.1 (R24: checkedPartner, 27, by its parts): one stored partner of config/image-partners.json, every field checked. */
function checkedPartner(value: unknown, index: number): ImagePartner {
    const where = `config/image-partners.json partners[${index}]`;
    const item = storedPartnerObject(value, where);
    const id = storedPartnerText(item, "id", where, (text) => IMAGE_PARTNER_ID.test(text));
    const name = storedPartnerText(item, "name", where, (text) => Boolean(text.trim()) && [...text].length <= MAX_PARTNER_NAME);
    const imageModel = storedPartnerText(item, "imageModel", where, (text) => Boolean(text.trim()) && text.length <= 200);
    const producerUserId = storedPartnerText(item, "producerUserId", where, (text) => SAFE_ID.test(text));
    const createdAt = storedPartnerText(item, "createdAt", where, (text) => Number.isFinite(Date.parse(text)));
    return { id, name: name.trim(), imageModel, ...storedPartnerSettings(item, where), producerUserId, createdAt };
}
const STORED_PARTNER_FIELDS = ["id", "name", "imageModel", "size", "timeoutSeconds", "referenceStrength", "producerUserId", "createdAt"];
/** A stored partner is an object with no field but the partner's own. */
function storedPartnerObject(value: unknown, where: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${where}: must be an object.`);
    const item = value as Record<string, unknown>;
    for (const key of Object.keys(item)) if (!STORED_PARTNER_FIELDS.includes(key)) throw new Error(`${where}: unknown field '${key}'.`);
    return item;
}
/** A required text field of a stored partner, which `valid` accepts. */
function storedPartnerText(item: Record<string, unknown>, key: string, where: string, valid: (text: string) => boolean): string {
    const text = item[key];
    if (typeof text !== "string" || !valid(text)) throw new Error(`${where}.${key} is invalid.`);
    return text;
}
/** The partner's own image settings (size v0.8.19.26, timeout and reference strength v0.8.19.63): each absent, or valid. */
function storedPartnerSettings(item: Record<string, unknown>, where: string): { size?: string; timeoutSeconds?: number; referenceStrength?: number } {
    const size = storedPartnerSetting(item, "size", where, partnerSizeOf, "size must be WIDTHxHEIGHT, each 64 to 2048.");
    const timeoutSeconds = storedPartnerSetting(item, "timeoutSeconds", where, partnerTimeoutOf, "timeoutSeconds must be a whole number of 1 or more."); // v0.8.19.65: was "30"
    const referenceStrength = storedPartnerSetting(item, "referenceStrength", where, partnerStrengthOf, "referenceStrength must be above 0 and at most 1.");
    return { ...(size !== undefined ? { size } : {}), ...(timeoutSeconds !== undefined ? { timeoutSeconds } : {}), ...(referenceStrength !== undefined ? { referenceStrength } : {}) };
}
/** An optional setting of a stored partner: absent (undefined), or the value `parse` makes of it; one it refuses is an error (`refused`: the field and its rule). */
function storedPartnerSetting<T>(item: Record<string, unknown>, key: string, where: string, parse: (value: unknown) => T | null, refused: string): T | undefined {
    if (item[key] === undefined) return undefined;
    const value = parse(item[key]);
    if (value === null) throw new Error(`${where}.${refused}`);
    return value;
}

/** The image partners (no file: none). A file that cannot be read is an error, never taken as "none". */
export function imagePartners(file = IMAGE_PARTNERS_FILE): ImagePartner[] {
    if (!existsSync(file)) return [];
    const raw = requiredStoredObject<{ version?: unknown; partners?: unknown }>(file); // v0.8.20.13 (R10): the one entry
    if (raw.version !== 1 || !Array.isArray(raw.partners)) throw new Error("config/image-partners.json must use version 1 with a partners array.");
    const list = raw.partners.map(checkedPartner);
    if (new Set(list.map((item) => item.id)).size !== list.length) throw new Error("config/image-partners.json: an ID is given twice.");
    return list;
}
export function imagePartner(id: string, file = IMAGE_PARTNERS_FILE): ImagePartner | undefined { return IMAGE_PARTNER_ID.test(id) ? imagePartners(file).find((item) => item.id === id) : undefined; }

/**
 * v0.8.19.26: the fields a partner is made or edited with: its name, its image model and its size (`width` and `height`, both or
 * neither; neither: the image model's own size). `providerOf` gives the image model's provider when it can draw now (IC-Source's
 * models), else undefined; an OpenAI image model takes only its three sizes.
 */
function partnerFields(input: { name?: unknown; imageModel?: unknown; width?: unknown; height?: unknown; timeoutSeconds?: unknown; referenceStrength?: unknown }, providerOf: (id: string) => string | undefined): { name: string; imageModel: string; size?: string; timeoutSeconds?: number; referenceStrength?: number } {
    const name = partnerNameOf(input.name);
    const { imageModel, provider } = partnerImageModelOf(input.imageModel, providerOf);
    const own = partnerOwnOf(input, provider);
    const size = partnerSizeFrom(fieldText(input.width), fieldText(input.height), provider);
    return size ? { name, imageModel, size, ...own } : { name, imageModel, ...own };
}
/** v0.8.22.76 (R24: partnerFields, 25, by its parts): a field's text, "" when it is empty. */
const fieldText = (value: unknown): string => value === undefined || value === null || String(value).trim() === "" ? "" : String(value).trim();
/** The partner's name: given, and not too long. */
function partnerNameOf(value: unknown): string {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name) throw new ImagePartnerError(400, "Give the partner a name.");
    if ([...name].length > MAX_PARTNER_NAME) throw new ImagePartnerError(400, `The name is longer than ${MAX_PARTNER_NAME} characters.`);
    return name;
}
/** The partner's image model, one that can draw now, and its provider. */
function partnerImageModelOf(value: unknown, providerOf: (id: string) => string | undefined): { imageModel: string; provider: string } {
    const imageModel = typeof value === "string" ? value.trim() : "";
    const provider = imageModel ? providerOf(imageModel) : undefined;
    if (!imageModel || provider === undefined) throw new ImagePartnerError(400, `Image model ${imageModel || "(none)"} cannot be used (it is not in IC-Source's image models, or it has no API key or server).`);
    return { imageModel, provider };
}
/** v0.8.19.63: its own timeout and reference strength (empty: the image model's own). */
function partnerOwnOf(input: { timeoutSeconds?: unknown; referenceStrength?: unknown }, provider: string): { timeoutSeconds?: number; referenceStrength?: number } {
    const timeoutText = fieldText(input.timeoutSeconds), strengthText = fieldText(input.referenceStrength);
    const timeoutSeconds = timeoutText ? partnerTimeoutOf(timeoutText) : undefined;
    if (timeoutSeconds === null) throw new ImagePartnerError(400, "Give the timeout as a whole number of seconds, 1 or more, or leave it empty (the image model's own)."); // v0.8.19.65: was "30"
    const referenceStrength = strengthText ? partnerStrengthOf(strengthText) : undefined;
    if (referenceStrength === null) throw new ImagePartnerError(400, "Give the reference image strength above 0 and at most 1, or leave it empty (the image model's own).");
    if (referenceStrength !== undefined && provider !== "local" && provider !== "") throw new ImagePartnerError(400, "The reference image strength is only for a model of an image server (the cloud APIs take none).");
    return { ...(timeoutSeconds !== undefined ? { timeoutSeconds } : {}), ...(referenceStrength !== undefined ? { referenceStrength } : {}) };
}
/** Its size: both sides or neither (undefined: the image model's own size); an OpenAI image model takes only its three sizes. */
function partnerSizeFrom(width: string, height: string, provider: string): string | undefined {
    if (!width && !height) return undefined;
    const size = width && height ? partnerSizeOf(`${width}x${height}`) : null;
    if (!size) throw new ImagePartnerError(400, "Give both the width and the height (each 64 to 2048), or neither (the image model's own size).");
    if (provider === "openai" && !OPENAI_IMAGE_SIZES.includes(size)) throw new ImagePartnerError(400, `This image model takes only ${OPENAI_IMAGE_SIZES.join(", ")}.`);
    return size;
}
/** The image model's provider for `partnerFields` from a "can it draw now" check (the provider unknown: any size of 64 to 2048). */
const providerFrom = (check: ((id: string) => boolean) | ((id: string) => string | undefined)) => (id: string): string | undefined => { const found = check(id); return found === true ? "" : found === false ? undefined : found; };
/** A new image partner of `producerUserId`; `imageModelUsable` says whether the image model can draw now (IC-Source's models): true / false, or its provider / undefined (v0.8.19.26). */
export function createImagePartner(input: { name?: unknown; imageModel?: unknown; width?: unknown; height?: unknown; timeoutSeconds?: unknown; referenceStrength?: unknown }, producerUserId: string, imageModelUsable: ((id: string) => boolean) | ((id: string) => string | undefined), file = IMAGE_PARTNERS_FILE): ImagePartner {
    const fields = partnerFields(input, providerFrom(imageModelUsable));
    if (!SAFE_ID.test(producerUserId)) throw new ImagePartnerError(400, "No USER is active.");
    const list = imagePartners(file);
    if (list.length >= MAX_IMAGE_PARTNERS) throw new ImagePartnerError(409, `There are ${MAX_IMAGE_PARTNERS} image partners already.`);
    let id = "";
    do id = `img-${randomBytes(6).toString("hex")}`; while (list.some((item) => item.id === id));
    const partner: ImagePartner = { id, ...fields, producerUserId, createdAt: new Date().toISOString() };
    writeJson(file, { version: 1, partners: [...list, partner] });
    return partner;
}
/** v0.8.19.26 ([Edit] next to the pull-down; the name and the settings can be edited at any time): the partner's name,
 * image model and size, changed; its ID, its producer, its chat and its reference images stay. */
export function updateImagePartner(id: string, input: { name?: unknown; imageModel?: unknown; width?: unknown; height?: unknown; timeoutSeconds?: unknown; referenceStrength?: unknown }, imageModelUsable: ((id: string) => boolean) | ((id: string) => string | undefined), file = IMAGE_PARTNERS_FILE): ImagePartner {
    const list = imagePartners(file);
    const found = list.find((item) => item.id === id);
    if (!found) throw new ImagePartnerError(404, "This image partner does not exist.");
    const fields = partnerFields(input, providerFrom(imageModelUsable));
    const partner: ImagePartner = { id: found.id, ...fields, producerUserId: found.producerUserId, createdAt: found.createdAt };
    writeJson(file, { version: 1, partners: list.map((item) => item.id === id ? partner : item) });
    return partner;
}
/** Removes an image partner (its chat's record stays in data/chats, as a deleted Character's does; it is not shown). */
export function deleteImagePartner(id: string, file = IMAGE_PARTNERS_FILE): ImagePartner {
    const list = imagePartners(file);
    const found = list.find((item) => item.id === id);
    if (!found) throw new ImagePartnerError(404, "This image partner does not exist.");
    writeJson(file, { version: 1, partners: list.filter((item) => item.id !== id) });
    return found;
}

/** v0.8.20.13 (R10): a chat's reference images as the record holds them: an image partner's chat with a list of attachment IDs. Anything else is an error naming the file (it was dropped without a word, and gone from the file at the next save). */
function storedReferenceIds(file: string, chatId: string, ids: unknown): string[] {
    if (!IMAGE_PARTNER_ID.test(chatId) || !Array.isArray(ids) || !ids.every((id) => typeof id === "string" && ATTACHMENT_ID.test(id))) throw new StoredDataError(file, `the reference images of "${chatId}" are not a list of attachment IDs of an image partner's chat`);
    return ids as string[];
}
export function readReferences(file: string): Record<string, string[]> {
    if (!existsSync(file)) return {};
    const raw = requiredStoredObject<{ version?: unknown; chats?: unknown }>(file); // v0.8.20.13 (R10): the one entry
    if (raw.version !== 1 || !raw.chats || typeof raw.chats !== "object" || Array.isArray(raw.chats)) throw new Error(`${file} must use version 1 with a chats object.`);
    const out: Record<string, string[]> = {};
    for (const [chatId, ids] of Object.entries(raw.chats as Record<string, unknown>)) out[chatId] = storedReferenceIds(file, chatId, ids).slice(-MAX_PARTNER_REFERENCES);
    return out;
}
/** v0.8.19.23: the reference images of a partner chat (attachment IDs, oldest first; at most MAX_PARTNER_REFERENCES). */
export function chatReferences(chatId: string, file = IMAGE_REFERENCES_FILE): string[] { return readReferences(file)[chatId] ?? []; }
/** v0.8.19.23: sets them (the same one once; the newest MAX_PARTNER_REFERENCES are kept) and answers what is kept. */
export function setChatReferences(chatId: string, ids: readonly string[], file = IMAGE_REFERENCES_FILE): string[] {
    if (!IMAGE_PARTNER_ID.test(chatId)) throw new ImagePartnerError(400, "Not an image partner's chat.");
    const unique: string[] = [];
    for (const id of ids) { if (!ATTACHMENT_ID.test(id)) throw new ImagePartnerError(400, "Invalid attachment ID."); const at = unique.indexOf(id); if (at >= 0) unique.splice(at, 1); unique.push(id); }
    const kept = unique.slice(-MAX_PARTNER_REFERENCES);
    const all = readReferences(file);
    if (kept.length) all[chatId] = kept; else delete all[chatId];
    writeJson(file, { version: 1, chats: all });
    return kept;
}

/** What a job needs of Akane Chat (server.ts gives the real ones; tests their own). */
export type ImagePartnerDeps = {
    /** Draws: the partner's image model, the prompt, the reference images (base64 PNG). */
    draw(partner: ImagePartner, prompt: string, references: string[]): Promise<{ ok: true; label: string; width: number; height: number; png: string; seconds: number } | { ok: false; label: string; message: string; seconds: number }>;
    /** The PNG bytes of an attachment of the USER's message (null: not a PNG picture). */
    pictureOf(attachmentId: string): Promise<Buffer | null>;
    /** Stores the picture as an attachment of the chat. */
    storePicture(chatId: string, fileName: string, png: Buffer): Promise<{ id: string; name: string; mimeType: string; size: number }>;
    /** Appends the partner's message (generationId: the job's ID, written once). */
    append(chatId: string, partner: ImagePartner, content: string, generationId: string, attachments: Array<{ id: string; name: string; mimeType: string; size: number }>): Promise<void>;
    /** The "drawing" bubble: shown (text), or taken away (null). */
    drawing(chatId: string, partner: ImagePartner, generationId: string, text: string | null, startedAt: string): void;
    /** v0.8.19.168: the chat's conversation language (the partner's lines are written in it; until 0.8.19.167 the UI language). */
    languageOf(chatId: string): string;
    log(line: string): void;
};
type Job = { id: string; chatId: string; partnerId: string; partnerName: string; messageId: string; prompt: string; attachmentIds: string[]; startedAt: string; cutTries?: number };
/** v0.8.19.202: how many starts try to answer a cut job whose answer could not be written (a chat that is gone is then let go). */
const CUT_ANSWER_STARTS = 3;


/** The jobs of the image partners: one per message, kept in data/image-jobs.json until it ends. */
export class ImagePartnerJobs {
    private readonly running = new Map<string, Job>();
    /** v0.8.19.202: the cut jobs whose "send it again" could not be written at this start: kept in the file for the next start. */
    private unanswered: Job[] = [];
    private readonly deps: ImagePartnerDeps;
    private readonly file: string;
    constructor(deps: ImagePartnerDeps, file = IMAGE_JOBS_FILE) { this.deps = deps; this.file = file; }
    /**
     * v0.8.19.185 (a multilingual review: an unreadable conversation-languages.json threw here, before the job's try, so the job and
     * its clean-up never ran and the rejection was unhandled): the chat's language, or English when it cannot be read.
     */
    private lines(chatId: string) { return partnerLines(this.languageOf(chatId)); }
    private languageOf(chatId: string): string {
        try { return this.deps.languageOf(chatId); }
        catch (error) {
            this.deps.log(`[ImagePartner] the chat's language could not be read (${error instanceof Error ? error.message : String(error)}); English is used`);
            return "en";
        }
    }
    private save(): void {
        try { writeJson(this.file, { version: 1, jobs: [...this.unanswered, ...this.running.values()] }); }
        catch (error) { this.deps.log(`[ImagePartner] the jobs could not be written (${error instanceof Error ? error.message : String(error)})`); }
    }
    /** The jobs running now (the screen asks it to show their bubbles again). */
    list(): Array<{ id: string; chatId: string; partnerId: string; startedAt: string }> { return [...this.running.values()].map(({ id, chatId, partnerId, startedAt }) => ({ id, chatId, partnerId, startedAt })); }
    /** A USER's message to an image partner: its picture is drawn by a job (answered at once; the picture comes later). */
    // v0.8.19.23: `references` (attachment IDs), the chat's reference images; without it, the message's own attachments.
    submit(chatId: string, partner: ImagePartner, message: { id: string; content: string; attachments?: ReadonlyArray<{ id: string }> }, references?: readonly string[]): string {
        const job: Job = { id: randomUUID(), chatId, partnerId: partner.id, partnerName: partner.name, messageId: message.id, prompt: message.content.trim(),
            attachmentIds: references ? [...references] : (message.attachments ?? []).map((item) => item.id), startedAt: new Date().toISOString() };
        this.running.set(job.id, job);
        this.save();
        void this.run(job, partner);
        return job.id;
    }
    private async run(job: Job, partner: ImagePartner): Promise<void> {
        const lines = this.lines(job.chatId);
        try {
            if (!job.prompt) { await this.deps.append(job.chatId, partner, lines.noPrompt, job.id, []); return; }
            this.deps.drawing(job.chatId, partner, job.id, lines.drawing, job.startedAt);
            const references: string[] = [];
            for (const id of job.attachmentIds) { const png = await this.deps.pictureOf(id); if (png) references.push(png.toString("base64")); }
            const drawing = await this.deps.draw(partner, job.prompt, references);
            if (drawing.ok) {
                const png = Buffer.from(drawing.png, "base64");
                const ref = await this.deps.storePicture(job.chatId, `${partner.name} ${drawing.width}x${drawing.height}.png`, png);
                await this.deps.append(job.chatId, partner, lines.drawn(drawing.label, drawing.width, drawing.height, drawing.seconds), job.id, [ref]);
                this.deps.log(`[ImagePartner] ${partner.name}: ${drawing.label} ${drawing.width}x${drawing.height} in ${drawing.seconds} s${references.length ? ` from ${references.length} reference image(s)` : ""}`);
            } else {
                await this.deps.append(job.chatId, partner, lines.failed(drawing.message), job.id, []);
                this.deps.log(`[ImagePartner] ${partner.name}: ${drawing.label} failed: ${drawing.message}`);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.deps.log(`[ImagePartner] ${partner.name}: the job failed: ${message}`);
            try { await this.deps.append(job.chatId, partner, lines.failed(message), job.id, []); } catch { /* the chat is gone */ }
        } finally {
            this.deps.drawing(job.chatId, partner, job.id, null, job.startedAt);
            this.running.delete(job.id);
            this.save();
        }
    }
    /** v0.8.19.202: a cut job whose answer could not be written stays in the file for the next start (it used to be dropped with the rest). */
    private keepUnanswered(job: Job): void {
        const cutTries = (Number.isInteger(job.cutTries) ? job.cutTries as number : 0) + 1;
        if (cutTries < CUT_ANSWER_STARTS) this.unanswered.push({ ...job, cutTries });
    }
    /** At the start: the jobs a stop of Akane Chat cut are answered "send it again" (the picture cannot be received any more). */
    async recover(partnerOf: (id: string) => ImagePartner | undefined): Promise<number> {
        if (!existsSync(this.file)) return 0;
        // v0.8.20.13 (R10): a file of jobs that cannot be read, or holds something that is not a job, is an error and is left as it
        // is (it was logged, read as "no jobs" and written over by the save below).
        const jobs = requiredStoredObject<{ jobs?: unknown }>(this.file).jobs;
        const isJob = (job: unknown): job is Job => Boolean(job) && typeof (job as Job).id === "string" && typeof (job as Job).chatId === "string" && typeof (job as Job).partnerId === "string";
        if (!Array.isArray(jobs) || !jobs.every(isJob)) throw new StoredDataError(this.file, '"jobs" is not a list of jobs');
        let answered = 0;
        for (const job of jobs) {
            const partner = partnerOf(job.partnerId);
            if (!partner) continue;
            try { await this.deps.append(job.chatId, partner, this.lines(job.chatId).cut, job.id, []); answered += 1; }
            catch (error) {
                this.deps.log(`[ImagePartner] a cut job of ${partner.name} could not be answered (${error instanceof Error ? error.message : String(error)})`);
                this.keepUnanswered(job);
            }
        }
        this.save();
        return answered;
    }
}
