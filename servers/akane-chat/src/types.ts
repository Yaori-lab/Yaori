export type UserId = string;
export type ChatId = string;
export type SpeakerId = string;

export type AttachmentRef = {
    id: string;
    name: string;
    mimeType: string;
    size: number;
};

/** A line of a chat's record (data/chats/<chat>.jsonl); what each part is, and which a writer leaves out: storage.ts STORED_MESSAGE. */
export type StoredMessage = {
    id: string;
    chatId: ChatId;
    speakerId: SpeakerId;
    userId?: UserId;
    speakerName?: string;
    userBirthDate?: string;
    userSex?: "male" | "female" | "diverse";
    timestamp: string;
    content: string;
    attachments?: AttachmentRef[];
    processingStartedAt?: string;
    turnId?: string;
    generationId?: string;
    speechIntentId?: string;
    modelId?: string;
    /** Imported from another chat app by D4C (POST /api/admin/chats/:chatId/history-import). */
    historyImport?: true;
    /** v0.8.19.115: the Character talked this reply over in its own mind first (the inner talk itself is only the Character's). */
    deliberated?: true;
    /** v0.8.23.65 (T193): a USER's message that corrects that USER's previous message in the chat (its ID); the earlier line stays as written. */
    corrects?: string;
};

/**
 * participantIds are the chat's Characters (opaque Independent Character IDs); userIds are its USER members.
 * An individual chat belongs to exactly one USER: the Character's producer.
 */
export type ChatDefinition = {
    id: ChatId;
    title: string;
    participantIds: readonly string[];
    userIds: readonly UserId[];
    kind: "individual" | "group";
    /** established: in use. waiting / declined: a new group whose invitees have not accepted yet / have all declined (only its creator is in it; nobody can post). */
    state: "established" | "waiting" | "declined";
    /** v0.8.13.4: the talk-list folder (an individual chat is always in its Character's folder). */
    folder?: ChatFolder;
};

/**
 * v0.8.13.4: a talk-list folder. character: the folder of one Character (its 1:1 chat is always in it; the row shows the
 * Character's current name, so the folder survives a rename); named: a folder with a free name (1-120 characters, no
 * control characters). Folder key: "character:<id>" / "named:<name>".
 */
export type ChatFolder = { kind: "character"; id: string } | { kind: "named"; name: string };
export function chatFolderKey(folder: ChatFolder): string { return folder.kind === "character" ? `character:${folder.id}` : `named:${folder.name}`; }

export type StreamEvent = { type: "done" };
