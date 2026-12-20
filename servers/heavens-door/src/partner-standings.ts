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
