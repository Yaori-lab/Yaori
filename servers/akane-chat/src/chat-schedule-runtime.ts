import { CHATS } from "./chats.ts";
import { chatTimeZone } from "./chat-time-zone.ts";
import { ChatScheduleService } from "./chat-schedule.ts";
let changed: ((chatId: string, revision: number) => void) | undefined;
export function setScheduleChangedListener(listener: typeof changed): void { changed = listener; }
export const chatSchedules = new ChatScheduleService({
    chatExists: (chatId) => Object.hasOwn(CHATS, chatId),
    canEdit: (chatId, editor) => editor.kind === "user" || (editor.kind === "character" && Boolean(CHATS[chatId]?.participantIds.includes(editor.id))),
    timeZone: chatTimeZone, // v0.8.18.0: a new entry is set in its chat's time zone
    changed: (chatId, revision) => changed?.(chatId, revision),
});
