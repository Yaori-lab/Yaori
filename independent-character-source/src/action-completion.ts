/**
 * A private event after one of the Character's own actions, offered to its Speech Intent (it decides whether to speak).
 * v0.8.13.53: also its own research stopped by the runaway guard (it may grumble about it).
 */
export type ActionCompletion =
    // 0.9.18 (T217, G1): every Claim it added, with its ID (the speech reads it with its sources), whole (were the first 8)
    | { kind: "autonomous-research"; newKnowledgeCount: number; claims: Array<{ claimId: string; claimText: string; status: string }> }
    | { kind: "autonomous-research-stopped"; question: string | null; detail: string };
