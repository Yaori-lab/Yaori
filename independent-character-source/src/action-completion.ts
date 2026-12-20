/**
 * A private event after one of the Character's own actions, offered to its Speech Intent (it decides whether to speak).
 * v0.8.13.53: also its own research stopped by the runaway guard (it may grumble about it).
 */
export type ActionCompletion =
    | { kind: "autonomous-research"; newKnowledgeCount: number; claims: Array<{ claimText: string; status: string }> }
    | { kind: "autonomous-research-stopped"; question: string | null; detail: string };
