import { existsSync, readdirSync } from "node:fs";
import { StoredDataError, storedJson, storedObject, storedStringAt } from "./stored-file.ts";
import path from "node:path";
import { deviceTimeZone } from "./console-log-format.ts";

/**
 * T330: D4C's time zone, for what cannot wait for Akane Chat (the log's times): the zone of all chats as Akane Chat told it last
 * (chatInfo); this device's before it told any. D4C keeps none of its own.
 */
let toldTimeZone: string | null = null;
export function d4cTimeZone(): string { return toldTimeZone ?? deviceTimeZone(); }

/**
 * Yaori as D4C sees it: only through the existing paths — Akane Chat's admin API (USERs, groups, API keys, imported
 * history) and Gold Experience (new Characters). D4C never writes Yaori's files itself; it only reads the sibling
 * services' config/settings.json (ports) and IC-Source's package.json (version).
 */
export type YaoriPaths = { akaneChat: string; independentCharacterSource: string; heavensDoor: string };
/**
 * v0.8.22.75: why Akane Chat did not save an API key it was given (its answer's `refused`: akane-chat api-key-check.ts
 * ApiKeyRefusal): the kind, the service's HTTP status and words, and Akane Chat's own words by name (`said`).
 */
export type KeyRefusal = { kind: "refused" | "unreachable" | "unchecked"; status: number | null; message: string; said?: { code: string; params?: Record<string, string> } };
export class YaoriError extends Error {
    readonly status: number; readonly code: string; readonly refused?: KeyRefusal;
    constructor(status: number, code: string, message: string, refused?: KeyRefusal) { super(message); this.status = status; this.code = code; this.refused = refused; }
}

/** v0.8.22.75: the `refused` of Akane Chat's answer when it is why a key was not saved (else none: the answer's `error` says it). */
function keyRefusalOf(value: unknown): KeyRefusal | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const refused = value as Partial<KeyRefusal>;
    if (!["refused", "unreachable", "unchecked"].includes(String(refused.kind)) || typeof refused.message !== "string") return undefined;
    const said = refused.said && typeof refused.said.code === "string" ? { said: refused.said } : {};
    return { kind: refused.kind!, status: typeof refused.status === "number" ? refused.status : null, message: refused.message, ...said };
}

/**
 * v0.8.15.19 (B37): a sibling program's config/settings.json (Akane Chat, Gold Experience, Heaven's Door, Crazy
 * Diamond) that is missing, unreadable or lacks what D4C reads is an error naming the file and the reason; D4C never
 * falls back to a default port or folder.
 */
export class NeighbourSettingsError extends Error {
    readonly problem: { code: string; params: Record<string, string> };
    constructor(message: string) { super(message); this.problem = { code: "neighbourSettings", params: { message } }; }
}
function neighbourSettings(dir: string): { file: string; value: Record<string, unknown> } {
    const file = path.join(dir, "config", "settings.json");
    // v0.8.20.15 (R10): through the one entry, whose error names the file and the reason; no such file is an error too
    try {
        const value = storedJson(file, storedObject);
        if (value === null) throw new StoredDataError(file, "no such file");
        return { file, value };
    } catch (error) { throw new NeighbourSettingsError(error instanceof Error ? error.message : String(error)); }
}
export function portOf(dir: string, key: string): number {
    const { file, value } = neighbourSettings(dir);
    const port = (value.ports as Record<string, unknown> | undefined)?.[key];
    if (!Number.isInteger(port) || (port as number) < 1 || (port as number) > 65535) throw new NeighbourSettingsError(`${file}: ports.${key} is missing or is not a port number (1-65535).`);
    return port as number;
}

/** producerUserId: the producer (its individual chat is theirs). */
export type ChatCharacter = { instanceId: string; characterName?: string; connected?: boolean; producerUserId?: string };
export type ChatUser = { id: string; name: string; birthDate?: string; sex?: string }; // v0.8.19.48: optional
/** members: the group's Characters; userIds: its USER members (who see the group and may talk in it). */
/** folder (v0.8.13.4): the talk-list folder (a Character's folder by its ID, or a named one). */
export type ChatFolder = { kind: "character"; id: string } | { kind: "named"; name: string };
export type ChatGroup = { id: string; title: string; members: string[]; userIds?: string[]; historyImport?: true; folder?: ChatFolder };
export type StoredMessage = { id: string; speakerId: string; historyImport?: boolean };

export class Yaori {
    readonly paths: YaoriPaths;
    constructor(paths: YaoriPaths) { this.paths = paths; }
    chatUrl(): string { return `http://127.0.0.1:${portOf(this.paths.akaneChat, "akaneChat")}`; }
    /** v0.8.19.1: new Characters are created by Heaven's Door (its creation API; the program Gold Experience until v0.8.19.0). */
    creationUrl(): string { return `http://127.0.0.1:${this.heavensDoorPort()}`; }
    heavensDoorPort(): number { return portOf(this.paths.heavensDoor, "heavensDoor"); }
    /** B37: every sibling setting D4C reads (checked at startup; a failure is a startup error). */
    checkNeighbourSettings(): void { this.chatUrl(); this.heavensDoorPort(); this.independentCharactersDir(); }
    /** v0.8.20.15 (R10): IC-Source's version from its package.json; null when there is no such file or it names none. One that cannot be read is an error (it was "no version"). */
    sourceVersion(): string | null { return storedJson(path.join(this.paths.independentCharacterSource, "package.json"), (value) => storedStringAt(storedObject(value), "version") ?? null); }
    /** independent-characters as Heaven's Door's settings name it (paths.independentCharacters). */
    private independentCharactersDir(): string {
        const { file, value } = neighbourSettings(this.paths.heavensDoor);
        const configured = (value.paths as Record<string, unknown> | undefined)?.independentCharacters;
        if (typeof configured !== "string" || !configured.trim()) throw new NeighbourSettingsError(`${file}: paths.independentCharacters is missing or empty.`);
        return path.resolve(this.paths.heavensDoor, configured);
    }
    /** Folders already in independent-characters (the creation refuses those IDs). */
    characterFolders(): string[] {
        const dir = this.independentCharactersDir();
        return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name) : [];
    }

    private async request(base: string, pathname: string, options: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<{ status: number; body: Record<string, unknown> }> {
        let response: Response;
        try {
            response = await fetch(`${base}${pathname}`, {
                method: options.method ?? "GET", headers: options.body === undefined ? {} : { "content-type": "application/json" },
                ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }), signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
            });
        } catch (error) { throw new YaoriError(503, "unreachable", `${base}${pathname}: ${error instanceof Error ? error.message : String(error)}`); }
        const text = await response.text();
        let body: Record<string, unknown> = {};
        try { const parsed = JSON.parse(text || "{}") as unknown; body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : { value: parsed }; }
        catch { body = { error: text.slice(0, 300) }; }
        return { status: response.status, body };
    }
    private async ok(base: string, pathname: string, options: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<Record<string, unknown>> {
        const result = await this.request(base, pathname, options);
        if (result.status >= 400) {
            const problem = Array.isArray(result.body.problems) ? (result.body.problems as Array<{ code?: string }>)[0]?.code : undefined;
            throw new YaoriError(result.status, String(result.body.code ?? problem ?? "refused"), String(result.body.error ?? `HTTP ${result.status}`), keyRefusalOf(result.body.refused));
        }
        return result.body;
    }

    /**
     * v0.8.15.156 (a card that does not fit the AI model is warned of in the migration's preview): the card's
     * size against the AI model it will be used with: a new Character's (Akane Chat's default AI model) or, when it
     * replaces the texts of an existing Character, that Character's own (asked through Akane Chat). Null when it cannot
     * be told (Akane Chat or that Character not answering): the preview then says nothing.
     */
    async cardBudget(card: { personality: string; description: string }, existingId: string | null): Promise<Record<string, unknown> | null> {
        const pathname = existingId ? `/api/admin/characters/${encodeURIComponent(existingId)}/card-budget` : "/api/admin/card-budget";
        try {
            const result = await this.request(this.chatUrl(), pathname, { method: "POST", body: { personality: card.personality, description: card.description }, timeoutMs: 10_000 });
            return result.status < 400 ? result.body : null;
        } catch { return null; }
    }

    // The URL is taken outside the try: a sibling's unreadable settings are an error, not "not running" (B37).
    async chatRunning(): Promise<boolean> { const url = this.chatUrl(); try { return (await this.request(url, "/api/info", { timeoutMs: 3000 })).status === 200; } catch { return false; } }
    async creationHealth(): Promise<{ version: string } | null> {
        const url = this.creationUrl();
        try { const r = await this.request(url, "/api/health", { timeoutMs: 3000 }); return r.status === 200 ? { version: String(r.body.version ?? "") } : null; } catch { return null; }
    }
    async chatInfo(): Promise<{ version: string; timeZone: string; users: ChatUser[] }> {
        const body = await this.ok(this.chatUrl(), "/api/info", { timeoutMs: 5000 });
        if (typeof body.timeZone === "string" && body.timeZone) toldTimeZone = body.timeZone; // T330: the log follows it (d4cTimeZone)
        return { version: String(body.version ?? ""), timeZone: String(body.timeZone ?? "UTC"), users: (body.users as ChatUser[]) ?? [] };
    }
    async chatConfig(): Promise<{ users: ChatUser[]; activeUserId: string | null; groups: ChatGroup[]; characters: ChatCharacter[] }> {
        const body = await this.ok(this.chatUrl(), "/api/admin/config", { timeoutMs: 10_000 });
        const activeUserId = (body.users as { activeUserId?: unknown })?.activeUserId;
        return {
            users: ((body.users as { users?: ChatUser[] })?.users) ?? [], activeUserId: typeof activeUserId === "string" ? activeUserId : null, groups: (body.groups as ChatGroup[]) ?? [],
            characters: ((body.independentCharacters as { instances?: ChatCharacter[] })?.instances) ?? [],
        };
    }
    /** Which API key slots IC-Source's .env has (what new Characters get); null when Akane Chat cannot tell. */
    async apiKeyStatus(): Promise<Record<string, boolean> | null> {
        try { const body = await this.ok(this.chatUrl(), "/api/admin/api-keys", { timeoutMs: 30_000 }); return ((body.source as { apiKeyStatus?: Record<string, boolean> })?.apiKeyStatus) ?? null; }
        catch { return null; }
    }
    /** The same path as the menu: IC-Source's .env and every Character's .env. The key is in the body only. */
    async putApiKey(slot: string, key: string): Promise<void> { await this.ok(this.chatUrl(), "/api/admin/api-keys", { method: "PUT", body: { slot, key }, timeoutMs: 120_000 }); }
    /** v0.8.19.0: a migration finished without a failure; Akane Chat moves its button from the menu to Settings. */
    async migrationCompleted(): Promise<void> { await this.ok(this.chatUrl(), "/api/admin/migration-completed", { method: "POST", body: {}, timeoutMs: 10_000 }); }
    async createUser(user: { id: string; name: string; birthDate?: string; sex?: string; profile?: string }): Promise<void> { await this.ok(this.chatUrl(), "/api/admin/users", { method: "POST", body: user }); }
    /** T348: the USER selected in Akane Chat, as its menu selects one. */
    async selectUser(id: string): Promise<void> { await this.ok(this.chatUrl(), "/api/active-user", { method: "POST", body: { userId: id } }); }
    async putUserImage(id: string, png: Buffer): Promise<void> {
        let response: Response;
        try { response = await fetch(`${this.chatUrl()}/api/admin/users/${encodeURIComponent(id)}/image`, { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array(png), signal: AbortSignal.timeout(30_000) }); }
        catch (error) { throw new YaoriError(503, "unreachable", error instanceof Error ? error.message : String(error)); }
        if (!response.ok) { const body = await response.json().catch(() => ({})) as { error?: string }; throw new YaoriError(response.status, "refused", body.error ?? `HTTP ${response.status}`); }
    }
    async createGroup(group: ChatGroup): Promise<void> { await this.ok(this.chatUrl(), "/api/admin/groups", { method: "POST", body: group }); }
    async chatMessages(chatId: string): Promise<StoredMessage[]> {
        // The admin read: a chat's USER members need not include the USER active in Akane Chat.
        const result = await this.request(this.chatUrl(), `/api/admin/chats/${encodeURIComponent(chatId)}/messages`, { timeoutMs: 120_000 });
        if (result.status === 404) throw new YaoriError(404, "chat_not_found", `Akane Chat has no chat ${chatId}.`);
        if (result.status >= 400) throw new YaoriError(result.status, "refused", String(result.body.error ?? `HTTP ${result.status}`));
        return Array.isArray(result.body.value) ? result.body.value as StoredMessage[] : [];
    }
    async importHistory(chatId: string, expectedLastId: string | null, messages: unknown[]): Promise<{ appended: number; alreadyImported: boolean }> {
        const body = await this.ok(this.chatUrl(), `/api/admin/chats/${encodeURIComponent(chatId)}/history-import`, { method: "POST", body: { expectedLastId, messages }, timeoutMs: 120_000 });
        return { appended: Number(body.appended ?? 0), alreadyImported: body.alreadyImported === true };
    }
    async startCreation(): Promise<void> { await this.ok(this.chatUrl(), "/api/admin/services/heavensDoor/start", { method: "POST", timeoutMs: 10_000 }); }
    /**
     * Heaven's Door's own graceful shutdown; waits until it no longer answers. True when it has stopped. v0.8.19.1: not when a
     * screen of it was opened meanwhile (`unlessUsed`: it then answers 200 and keeps running).
     */
    async stopCreation(waitMs = 60_000): Promise<boolean> {
        const result = await this.request(this.creationUrl(), "/api/admin/shutdown", { method: "POST", body: { unlessUsed: true }, timeoutMs: 10_000 });
        if (result.status !== 202) return false;
        const until = Date.now() + waitMs;
        while (Date.now() < until) {
            if (!(await this.creationHealth())) return true;
            await new Promise((r) => setTimeout(r, 200));
        }
        return !(await this.creationHealth());
    }
    /**
     * v0.8.19.2: a Character's name and card texts are read and changed with Heaven's Door's one request for a Character at the
     * simple level (GET / PUT /api/characters/<id>?level=simple). Heaven's Door chooses the road — the running Character
     * itself, or the files of one that does not run — so D4C no longer asks Akane Chat's character management for them.
     */
    private characterUrl(id: string): string { return `/api/characters/${encodeURIComponent(id)}?level=simple`; }
    /** A Character's settings and card texts. */
    async characterManagement(id: string): Promise<{ character: Record<string, unknown>; card: { cardFile?: string; description?: string } }> {
        const body = await this.ok(this.creationUrl(), this.characterUrl(id), { timeoutMs: 150_000 });
        return { character: (body.character ?? {}) as Record<string, unknown>, card: (body.card ?? {}) as { cardFile?: string; description?: string } };
    }
    /** These card texts are written into the Character's card (description required; the others optional; `expectedCardFile` with them). */
    async putCharacterTexts(id: string, texts: Record<string, string>): Promise<void> {
        await this.ok(this.creationUrl(), this.characterUrl(id), { method: "PUT", body: { card: texts }, timeoutMs: 150_000 });
    }
    /** The settings with the change (at the simple level: the name; what is sent back as it was read is no change). */
    async putCharacterSettings(id: string, settings: Record<string, unknown>): Promise<void> {
        await this.ok(this.creationUrl(), this.characterUrl(id), { method: "PUT", body: { character: settings }, timeoutMs: 300_000 });
    }
    /** The Character replaces its card picture (image/png; its card texts are kept). */
    async putCharacterImage(id: string, png: Buffer): Promise<void> {
        let response: Response;
        try { response = await fetch(`${this.chatUrl()}/api/admin/characters/${encodeURIComponent(id)}/character/image`, { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array(png), signal: AbortSignal.timeout(120_000) }); }
        catch (error) { throw new YaoriError(503, "unreachable", error instanceof Error ? error.message : String(error)); }
        if (!response.ok) { const body = await response.json().catch(() => ({})) as { error?: string }; throw new YaoriError(response.status, "refused", body.error ?? `HTTP ${response.status}`); }
    }
    async createCharacter(input: Record<string, unknown>): Promise<{ instanceId: string; started: boolean }> {
        const body = await this.ok(this.creationUrl(), "/api/characters?level=full", { method: "POST", body: input, timeoutMs: 300_000 }); // v0.8.19.2: a migrated Character has the whole settings
        return { instanceId: String(body.instanceId ?? ""), started: body.started === true };
    }
}
