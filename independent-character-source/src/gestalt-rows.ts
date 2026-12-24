/**
 * 0.9.55.6 (R13): the one shape of two kinds of rows of a Character's memory database, for the one entry of stored data
 * (stored-file.ts storedShape): a judged situation (recall_situations.data_json, as the Character's night writes it:
 * recall-firing-db.ts addSituations) and an expectation (gestalt_expectations.data_json: gestalt-db.ts addExpectation and
 * saveExpectation). The Character reads its rows with them, and Heaven's Door reads the same rows with them to trace a view's
 * grounds (gestalt-view.ts). The same file in the Character and in Heaven's Door (integration-tests shared-files): a shape that
 * changes in one changes in both.
 */
import { storedOneOf, storedOrNull, type StoredPart } from "./stored-file.ts";

/** The kind of a situation as far as it was told: what was going on, the Character's role, the partner's standing. */
export const SITUATION_KIND: StoredPart = { "activity?": "string", "role?": "string", "partner?": "string" };

/** A judged situation: the reply, who was there, its kind and where, about what and what was within, as far as told, and when it was judged. */
export const SITUATION_ROW: StoredPart = {
    replyId: "string", chatId: "string", utteredAt: "string", partnerId: storedOrNull("string"), present: ["string"],
    "activity?": "string", "role?": "string", "partner?": "string", "place?": "string", "topic?": "string", "inner?": "string", judgedAt: "string",
};

/** An expectation: what the Character expected when it replied, in which situation, what came of it, and when it was brought back to which views. */
export const EXPECTATION_ROW: StoredPart = {
    replyId: "string", chatId: "string", utteredAt: "string", expect: "string",
    situation: storedOrNull(SITUATION_KIND),
    outcome: storedOrNull({ verdict: storedOneOf("held", "otherwise", "unclear"), happened: "string", followed: "number", checkedAt: "string" }),
    revisited: storedOrNull({ at: "string", views: ["string"] }),
};
