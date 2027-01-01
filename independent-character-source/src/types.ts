export type CharacterId = string;
export type UserId = string;
export type ChatId = string;
export type SpeakerId = string;
export type ModelRole = "user" | "assistant";

export type ModelMessage = {
    role: ModelRole;
    content: string;
};

export type AttachmentRef = {
    id: string;
    name: string;
    mimeType: string;
    size: number;
};

export type StoredMessage = {
    id: string;
    chatId: ChatId;
    speakerId: SpeakerId;
    userId?: UserId;
    speakerName?: string;
    /** Human-facing USER identity snapshot at message time; internal userId is not shown to characters. */
    userBirthDate?: string;
    userSex?: "male" | "female" | "diverse";
    timestamp: string;
    /** Character generation processing start; timestamp remains the committed utterance time. */
    processingStartedAt?: string;
    turnId?: string;
    generationId?: string;
    selectorRunId?: string;
    speechIntentId?: string;
    /** models.json model.id that actually generated this AI utterance after fallback resolution. */
    modelId?: string;
    /** T132: the persona in front of the Character's mind when it made this record (absent: its card's own; persona.ts memoryOf). */
    personaId?: string;
    /** Imported from another chat app (D4C): history the Character remembers, never a turn it answers on reconnect. */
    historyImport?: true;
    /** v0.8.23.65 (T193): a USER's message that corrects the same USER's previous message (its ID), as Akane Chat tells it. */
    corrects?: string;
    content: string;
    attachments?: AttachmentRef[];
};

/** A person taking part in a chat: an ID and a name, whether Character or USER (a Character cannot tell them apart). */
export type ChatParticipant = { id: string; name: string; birthDate?: string };

export type ChatDefinition = {
    id: ChatId;
    title: string;
    participantIds: readonly CharacterId[];
    kind: "individual" | "group";
    /**
     * Everyone in the chat, this Character included, as Akane Chat tells it. Absent when the chat did not come from
     * Akane Chat (or from an Akane Chat that does not send it): the prompts then use the participants known locally.
     */
    participants?: readonly ChatParticipant[];
};

export type StreamEvent =
    | { type: "start"; speakerId: CharacterId; speakerName: string; timestamp: string; generationId?: string }
    | { type: "delta"; speakerId: CharacterId; text: string }
    | { type: "retry"; speakerId: CharacterId; attempt: number; maxAttempts: number; waitUntil?: string; busy?: true } // T346: waits until then for a limit of the AI service (busy: for a service that cannot answer now)
    | { type: "end"; speakerId: CharacterId; timestamp: string; messageId?: string; generationId?: string; content?: string }
    | { type: "error"; speakerId: CharacterId; speakerName: string; message: string; generationId?: string; refused?: boolean; limit?: { span: "minute" | "day"; until: string; service: string }; busy?: true; tooLarge?: true } // T346: limit, the AI service's limit of use; busy, it could not answer for the moment; tooLarge, it takes less in one request than the reply needs (free-limit.ts)
    | { type: "cancel"; speakerId: CharacterId; generationId: string; reason?: "withheld" }
    | { type: "presentation"; speakerId: CharacterId; speakerName: string; timestamp: string; generationId: string; html: string; text: string; revealed: number; mode: "thinking" | "flow" | "unpaced"; edit?: number }
    | { type: "done" };
