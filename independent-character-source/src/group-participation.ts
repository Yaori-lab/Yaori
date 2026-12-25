/**
 * T191 (R24/T54: config.ts recordGroupParticipation, 18, by its parts): one group's record of the Character's participation
 * changed by what the Character observed (its title, the interval open while it takes part), and whether anything changed.
 */
export type ParticipationInterval = { from: string; to?: string };
export type GroupParticipation = { title: string; members: Record<string, ParticipationInterval[]> };

/** `entry` with the title and the Character's intervals as observed at `at` (`isNew`: the record has not the group yet). Whether it changed. */
export function withParticipation(entry: GroupParticipation, title: string, characterId: string, participating: boolean, at: string, isNew: boolean): boolean {
    let changed = isNew;
    if (title && entry.title !== title) { entry.title = title; changed = true; }
    const intervals = entry.members[characterId] ?? [];
    const open = intervals.find((interval) => !interval.to);
    if (participating && !open) { intervals.push({ from: at }); changed = true; }
    else if (!participating && open) { open.to = at; changed = true; }
    if (!changed) return false;
    if (intervals.length) entry.members[characterId] = intervals;
    return true;
}
