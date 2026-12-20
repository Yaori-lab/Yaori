import { storedOneOf, storedTime, type StoredPart } from "./stored-file.ts";
/**
 * Group chats are joined by invitation. Whoever creates a group (a USER today; the inviter may also be a Character) is
 * its first member; everyone else is invited and becomes a member only by accepting. A Character always answers by
 * itself (Akane Chat only delivers the invitation and records the answer); a USER answers in the talk list.
 *
 * Kept in data/groups/groups.json with each group:
 * - creatorId: who created the group (absent for a group brought in as a past fact by D4C, and for "+ New chat": the same
 *   people as a chat they are in already, members at once);
 * - establishedAt: when the first invitee accepted (a group with a creator can be used only from then on);
 * - invitations: one record per invitee, the latest invitation: { inviteeId, inviterId, invitedAt, state, answeredAt?,
 *   message?, deliveredAt? } (deliveredAt: a Character's inbox accepted it; Akane Chat keeps delivering until then).
 */
export type InvitationState = "pending" | "accepted" | "declined";
export type Invitation = { inviteeId: string; inviterId: string; invitedAt: string; state: InvitationState; answeredAt?: string; message?: string; deliveredAt?: string };
/** The state of a group chat as its creator sees it. */
export type GroupState = "established" | "waiting" | "declined";

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/u;

/** v0.8.23.4.1 (T87): of any length (until then at most 1,000 characters); no control characters but tab and line breaks. */
export function invitationMessage(value: unknown): string | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") throw new Error("Invitation message must be text.");
    const text = value.trim();
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) throw new Error("Invitation message must not contain control characters.");
    return text || undefined;
}
/**
 * v0.8.22.11 (R10): an invitation as data/groups/groups.json holds it, for the description of that file (config.ts): what
 * each part is (a text, a time, one of the three states). The parts with "?" are written only once there is one: the answer,
 * a message, the delivery.
 */
export const STORED_INVITATION: StoredPart = { inviteeId: "string", inviterId: "string", invitedAt: storedTime, state: storedOneOf("pending", "accepted", "declined"), "answeredAt?": storedTime, "message?": "string", "deliveredAt?": storedTime };
const INVITATION_FIELDS: readonly string[] = Object.keys(STORED_INVITATION).map((name) => name.replace(/\?$/u, "")); // the description's keys: one list
/** What the description cannot say of the invitations of a group read from groups.json: no unknown field, the IDs' form, no invitee twice, the message's length. */
export function validateInvitations(value: readonly Invitation[], groupId: string): Invitation[] {
    const seen = new Set<string>();
    return value.map((item, index) => {
        const where = `Group ${groupId} invitations[${index}]`;
        for (const key of Object.keys(item)) if (!INVITATION_FIELDS.includes(key)) throw new Error(`${where}: unknown field '${key}'.`);
        if (!SAFE_ID.test(item.inviteeId) || seen.has(item.inviteeId)) throw new Error(`${where}.inviteeId is invalid or repeated.`);
        if (!SAFE_ID.test(item.inviterId)) throw new Error(`${where}.inviterId is invalid.`);
        seen.add(item.inviteeId);
        const message = invitationMessage(item.message);
        return {
            inviteeId: item.inviteeId, inviterId: item.inviterId, invitedAt: item.invitedAt, state: item.state,
            ...(item.answeredAt !== undefined ? { answeredAt: item.answeredAt } : {}),
            ...(message ? { message } : {}),
            ...(item.deliveredAt !== undefined ? { deliveredAt: item.deliveredAt } : {}),
        };
    });
}
/** A group without a creator (one brought in as a past fact, or "+ New chat" with the people of a chat) is in use as it is. */
export function groupState(group: { creatorId?: string; establishedAt?: string; invitations: readonly Invitation[] }): GroupState {
    if (!group.creatorId || group.establishedAt) return "established";
    return group.invitations.some((item) => item.state === "pending") ? "waiting" : "declined";
}
/**
 * An edit of the people of a group: the wanted Characters and USERs (members and invitees, as checked in the dialog).
 * A member no longer wanted leaves at once; a pending invitation no longer wanted is cancelled; a wanted person who is
 * neither a member nor invited (never invited, or declined) is invited now. Declined records not wanted stay as they are.
 */
export function planGroupPeople(current: { members: readonly string[]; userIds: readonly string[]; invitations: readonly Invitation[] },
    wanted: { members: readonly string[]; userIds: readonly string[] }, inviterId: string, now: string, message?: string): { members: string[]; userIds: string[]; invitations: Invitation[]; invited: string[] } {
    const wantedIds = new Set([...wanted.members, ...wanted.userIds]);
    const members = wanted.members.filter((id) => current.members.includes(id));
    const userIds = wanted.userIds.filter((id) => current.userIds.includes(id));
    const memberIds = new Set([...members, ...userIds]);
    const invitations: Invitation[] = [], invited: string[] = [];
    for (const item of current.invitations) {
        if (item.state === "pending" && !wantedIds.has(item.inviteeId)) continue; // cancelled
        if (item.state === "accepted" && !memberIds.has(item.inviteeId)) continue; // left: may be invited again later
        if (item.state === "declined" && wantedIds.has(item.inviteeId)) continue; // invited again below
        invitations.push({ ...item });
    }
    for (const id of [...wanted.members, ...wanted.userIds]) {
        if (memberIds.has(id) || invitations.some((item) => item.inviteeId === id && item.state === "pending")) continue;
        invitations.push({ inviteeId: id, inviterId, invitedAt: now, state: "pending", ...(message ? { message } : {}) });
        invited.push(id);
    }
    return { members, userIds, invitations, invited };
}
