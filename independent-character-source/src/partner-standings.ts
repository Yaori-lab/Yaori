/**
 * v0.8.21.1 (the redesign's 13A: the partner's standing, by person and by situation): what one person has been to a Character in
 * each situation. It is not kept a second time: it is counted from the situations the Character's nights judged (recall_situations
 * in its memory database, each row with whom the reply answered).
 * The same file in the Character (what it recalls before it answers that person) and in Heaven's Door (what the map of concepts
 * shows for a person's point), so that both count in one way (integration-tests: specification-v0.8.15.8).
 * R10: each judged situation is read as what a night stores (an object; what was going on, the role and the standing each a text,
 * or left out when the Character did not tell it). A row that is anything else is an error that names the database and the reply;
 * it is never left out and never counted as something else.
 */
import { storedJsonOf, storedObject, storedStringAt } from "./stored-file.ts";

/** What one person was to the Character in one situation (what was going on, its own role): the standing, in how many replies, the last when. */
export type PartnerStanding = { activity: string; role: string; partner: string; replies: number; lastAt: string };

/** A situation part compared: the same characters, any case, spaces folded. */
export const situationKey = (text: string | undefined): string => (text ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

/** The kind of a situation: what is going on, the Character's own role, the partner's standing, each as it is compared. */
export const signatureOf = (situation: { activity?: string; role?: string; partner?: string }): string =>
    [situation.activity, situation.role, situation.partner].map(situationKey).join(" | ");

/**
 * 0.9.55.7 (the audit of 0.9.55.6, A556-01: two people of the same standing in the same activity and role made one view, and what was
 * formed with one was given in a reply to the other): the key of the view a judged situation is counted into. A situation that tells
 * the partner's standing is how the Character sees its relation with someone: its view is that person's (the kind and " | @" with
 * whom the reply answered); one that tells no standing is of the situation alone, for anyone (the kind alone). The Character counts,
 * mixes and binds expectations by it, and Heaven's Door traces a view's grounds by it (this same file in both).
 */
export const viewSignatureOf = (situation: { activity?: string; role?: string; partner?: string; partnerId: string | null }): string =>
    situationKey(situation.partner) ? `${signatureOf(situation)} | @${situation.partnerId ?? ""}` : signatureOf(situation);

/**
 * 0.9.55.7 (A556-01): the key the update gives a view of a standing that a version before had formed with more than one person (or
 * with nobody it can tell): the kind, and " | *" with how far its nights had counted then (the last judged_at it counted). Such a view
 * is kept as it is (R27); no reply is counted into it any more and it is mixed into no reply (no one's key is this). Deploy keys
 * such views, and the views it gives to one person, by this file of the release (gestaltPerPerson).
 */
export const setApartSignatureOf = (situation: { activity?: string; role?: string; partner?: string }, countedThrough: string): string =>
    `${signatureOf(situation)} | *${countedThrough}`;

/**
 * The key of the view a judged situation was counted into, among the keys of the views kept (`keys`: every view's, gestalt_views
 * signature). 0.9.55.7 (A556-01) and the audit of 0.9.55.7 (A557-01: after the update set apart a view formed with two people, a view
 * of the same kind formed afterwards with one of them showed, as its grounds, the replies counted into the view set apart): a
 * situation of a standing judged up to how far a view of its kind set apart had counted (" | *<views_through>") was counted into
 * that view, whoever it answered; one judged after it, into the view of the one it answered (viewSignatureOf), as the Character's
 * nights count it (gestalt.ts: only the situations judged after views_through). The Character binds an expectation to a view and
 * Heaven's Door traces a view's grounds by it (this same file in both).
 */
export function countedKeyOf(situation: { activity?: string; role?: string; partner?: string; partnerId: string | null; judgedAt: string }, keys: readonly string[]): string {
    if (situationKey(situation.partner) !== "") {
        const apart = setApartSignatureOf(situation, "");
        const kept = keys.find((key) => key.startsWith(apart) && situation.judgedAt <= key.slice(apart.length));
        if (kept !== undefined) return kept;
    }
    return viewSignatureOf(situation);
}

/** 0.9.55.7 (A556-01, A557-01): whether a judged situation was counted into the view with this key (Heaven's Door's grounds of a view; `keys`: countedKeyOf). */
export const countedInto = (signature: string, situation: { activity?: string; role?: string; partner?: string; partnerId: string | null; judgedAt: string }, keys: readonly string[]): boolean =>
    countedKeyOf(situation, keys) === signature;

/** The part of a memory database this reads with (node:sqlite's DatabaseSync). */
type StandingsSource = { prepare(sql: string): { all(...values: string[]): unknown[] } };

/** A stored situation's three parts that make its kind; a part the Character did not tell is left out there, and "" here. Also what Heaven's Door shows of a reply's mix. */
export function toldKind(value: unknown): { activity: string; role: string; partner: string } {
    const situation = storedObject(value);
    return { activity: storedStringAt(situation, "activity") ?? "", role: storedStringAt(situation, "role") ?? "", partner: storedStringAt(situation, "partner") ?? "" };
}

/**
 * What the person with this id was to the Character in the situations judged so far: per situation and standing (the same by
 * signatureOf, in the words first used), in how many replies and the last when; the most replies first, among equals the newest.
 * A reply whose judgement told no standing is not counted. `file` is the database (for an error); it must hold recall_situations.
 */
export function partnerStandings(db: StandingsSource, file: string, partnerId: string): PartnerStanding[] {
    const rows = db.prepare("SELECT reply_id, uttered_at, data_json FROM recall_situations WHERE partner_id = ? ORDER BY uttered_at, reply_id")
        .all(partnerId) as Array<{ reply_id: string; uttered_at: string; data_json: string }>;
    const counted = new Map<string, PartnerStanding>();
    for (const row of rows) {
        const told = storedJsonOf(row.data_json, `${file} (recall_situations ${row.reply_id})`, toldKind);
        if (!situationKey(told.partner)) continue;
        const before = counted.get(signatureOf(told));
        counted.set(signatureOf(told), before ? { ...before, replies: before.replies + 1, lastAt: row.uttered_at } : { ...told, replies: 1, lastAt: row.uttered_at });
    }
    return [...counted.values()].sort((a, b) => b.replies - a.replies || b.lastAt.localeCompare(a.lastAt));
}
