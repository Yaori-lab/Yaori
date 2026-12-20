import { CHATS } from "./chats.ts";
import { chatSchedules } from "./chat-schedule-runtime.ts";
import { ScheduleReminderService } from "./schedule-reminders.ts";
let userChanged: ((chatId: string) => void) | undefined;
export function setReminderChangedListener(listener: typeof userChanged): void { userChanged = listener; }
export const scheduleReminders = new ScheduleReminderService({ schedules: chatSchedules, userPresent: (chatId) => Boolean(CHATS[chatId]?.userIds.length), /* a chat with USER members */ userChanged: (chatId) => userChanged?.(chatId) });
