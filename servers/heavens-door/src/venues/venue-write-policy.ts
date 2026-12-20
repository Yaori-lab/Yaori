/**
 * v0.8.15.169 (with the EU AI Act in view): who may write on a place outside Akane Chat, and how a
 * Synthetic marks what it writes.
 *   1. Only a Synthetic Character writes on SNS and bulletin boards.
 *   2. A Synthetic says that it is one in everything it posts (a fixed line the product appends; never the model's choice).
 *   3. On a service for Japan (the user marks the venue so; nothing is inferred from its host) a person (male, female,
 *      diverse, type not set) and a prosthetic body may write as well. An AI never writes (it can be made a Synthetic).
 * Reading, remembering and cognition are open to every type. The check is made where the note is posted (misskey-venue.ts
 * publish), and the venue's chats are no choice for Speech Intent while the Character may not write there (server.ts).
 * This replaces the rule of DECISION-LOG v0.8.15.59 ("Synthetic only where the service forces a bot API").
 */
import { cognitionFamily } from "../cognition.ts";

export type VenueWriteFamily = ReturnType<typeof cognitionFamily> | "unknown";
export type VenueWriteAccess = { allowed: true; family: VenueWriteFamily } | { allowed: false; family: VenueWriteFamily; reason: string };

/**
 * Whether a Character of type `sex` (the card's value) may write on a venue; `domesticJapan`: the user marked it as a
 * service for Japan. No type yet (the card not loaded): refused, with that reason (never assumed).
 */
export function venueWriteAccess(sex: string | undefined, domesticJapan: boolean): VenueWriteAccess {
    if (sex === undefined) return { allowed: false, family: "unknown", reason: "the Character's type is not known yet" };
    const family = cognitionFamily(sex);
    if (family === "synthetic") return { allowed: true, family };
    if (family === "ai") return { allowed: false, family, reason: "an AI does not write on SNS or bulletin boards (a Synthetic does; an AI can be made one)" };
    if (domesticJapan) return { allowed: true, family };
    return { allowed: false, family, reason: `a ${family === "prosthetic" ? "prosthetic body" : "person"} writes only on a service for Japan (this venue is not marked as one); only a Synthetic writes here` };
}

/**
 * The default line a Synthetic's notes carry: Japanese on a service for Japan, else English (by the venue's mark, not by a screen's
 * language). v0.8.22.102 (T84, R13): the one place of the two lines; Heaven's Door's form shows them from here (venue-values.ts
 * defaultSyntheticNotices; until 0.8.22.101 they were written again in its words, venues.syntheticNoticeDefaultJa and ...En).
 */
export const SYNTHETIC_NOTICES = Object.freeze({ japan: "（この投稿は Synthetic〈AI〉によるものです）", other: "[Posted by a Synthetic (AI) character]" });
export function defaultSyntheticNotice(domesticJapan: boolean): string {
    return domesticJapan ? SYNTHETIC_NOTICES.japan : SYNTHETIC_NOTICES.other;
}

/** The line this venue uses: the user's own (venue settings) or the default. */
export function syntheticNoticeFor(domesticJapan: boolean, custom: string | null): string {
    return custom ?? defaultSyntheticNotice(domesticJapan);
}

/** The note's text with the Synthetic's line appended (its own last line, after a blank line). */
export function withSyntheticNotice(text: string, notice: string): string {
    return `${text.trimEnd()}\n\n${notice}`;
}
