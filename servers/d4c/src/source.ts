import type { CardText } from "./png-card.ts";

/**
 * The boundary between D4C and the app it migrates from. A source only READS its own data and describes it in
 * these terms; everything Yaori-specific (IDs, USERs, chunks, the ledger) is D4C's. SillyTavern is the only source
 * today (sillytavern.ts); another one (e.g. RisuAI) implements MigrationSource the same way.
 */
export type Problem = { code: string; params?: Record<string, string | number> };
export type ApiKeySlotHint = "openai" | "anthropic" | "google" | "xai" | "meta" | "sakana" | "deepseek" | "groq" | "mistral" | "moonshot" | "openrouter";

export type SourceCharacter = {
    key: string;
    scope: string;
    name: string;
    fileName: string;
    cardPath: string;
    card: CardText;
    /** Explicit birth date found in the card (Yaori metadata or a labelled date in the card text). */
    birthDate?: string;
    birthDateSource: "yaori" | "card-text" | "none";
    birthDateAmbiguous?: boolean;
    sex?: string;
    preCyberizationSex?: string;
};
export type SourcePersona = { key: string; scope: string; name: string; avatarPath?: string; profile?: string };
export type SourceGroup = { key: string; scope: string; title: string; memberKeys: string[]; unresolvedMembers: string[] };
/** One SillyTavern chat file: it becomes one Yaori chat of its own (a group chat). */
export type SourceConversation = {
    key: string;
    /** character: a chat file of one Character; group: a chat file of a SillyTavern group. */
    kind: "character" | "group";
    scope: string;
    /** character: the Character whose chat file this is; group: the group. */
    characterKey?: string;
    groupKey?: string;
    file: { path: string; relative: string };
    /** The file name without its extension (the Yaori chat's title). */
    name: string;
};
/** An API key found in the source. The value is never part of a snapshot; secretValue() reads it when needed. */
export type SourceSecret = { id: string; slot: ApiKeySlotHint; label: string; scope: string };
export type Fingerprint = { path: string; size: number; sha256: string };

export type SourceSnapshot = {
    source: string;
    root: string;
    dataRoot: string | null;
    layouts: string[];
    characters: SourceCharacter[];
    personas: SourcePersona[];
    groups: SourceGroup[];
    conversations: SourceConversation[];
    secrets: SourceSecret[];
    fingerprints: Fingerprint[];
    warnings: Problem[];
};

export type ImportMessage = {
    /** Deterministic: the same source message always gets the same ID. */
    id: string;
    role: "user" | "character";
    characterKey?: string;
    personaKey?: string;
    speakerName: string;
    timestamp: string;
    content: string;
    /** Same speaker, original send date and text (part of the message ID). */
    dedupeKey: string;
};
export type ConversationStats = {
    files: number;
    messages: number;
    hidden: number;
    empty: number;
    swipesDropped: number;
    reasoning: number;
    attachments: number;
    chatMetadata: number;
    unresolvedSpeakers: number;
    timestampGuesses: number;
    timestampAdjusted: number;
    invalidLines: number;
};
export const emptyStats = (): ConversationStats => ({
    files: 0, messages: 0, hidden: 0, empty: 0, swipesDropped: 0, reasoning: 0, attachments: 0, chatMetadata: 0,
    unresolvedSpeakers: 0, timestampGuesses: 0, timestampAdjusted: 0, invalidLines: 0,
});
export type ConversationRead = { messages: ImportMessage[]; stats: ConversationStats };

export interface MigrationSource {
    readonly id: string;
    scan(root: string, options: { timeZone: string }): Promise<SourceSnapshot>;
    readConversation(snapshot: SourceSnapshot, conversationKey: string, timeZone: string): Promise<ConversationRead>;
    secretValue(snapshot: SourceSnapshot, secretId: string): Promise<string | null>;
}
