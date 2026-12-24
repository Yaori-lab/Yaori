/**
 * T191 (R24/T54: server.ts scheduleRequest, 16, by its parts): what a request to a chat's schedule asks for, apart from the
 * answer. A list is read by GET without an entry; an entry is made by POST without one, changed by PUT and removed by DELETE
 * with one; any other is 405.
 */
export type ScheduleOperation = Record<string, unknown> & { op: "create" | "update" | "delete"; id?: string };

/** Whether `method` changes the schedule with (PUT, DELETE) or without (POST) an entry's id. */
export function scheduleChangeAllowed(method: string | undefined, entryId: string | null | undefined): boolean {
    if (entryId) return method === "PUT" || method === "DELETE";
    return method === "POST";
}

/** The change a request's fields ask for: create (POST), update (PUT) or delete, with the entry's id when it names one. */
export function scheduleOperation(method: string | undefined, fields: Record<string, unknown>, entryId: string | null | undefined): ScheduleOperation {
    const op = method === "POST" ? "create" : method === "PUT" ? "update" : "delete";
    return { ...fields, op, ...(entryId ? { id: entryId } : {}) };
}
