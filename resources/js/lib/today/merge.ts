import type { CheckItem, DayEntry } from '@/types/today';

/**
 * Merge two edits of the same day made from a common starting point (`base`): edits made here
 * (`local`) and edits another device saved (`remote`). Whatever only one side changed is kept;
 * where both changed the same item, agenda hour or note, this device's edit wins.
 *
 * Without a base (an offline edit whose starting point is unknown) every item either side has
 * is kept and this device wins any clash, so nothing anyone wrote is dropped.
 */
export function mergeDays(base: DayEntry | null, local: DayEntry, remote: DayEntry): DayEntry {
    const merged: DayEntry = {
        date: local.date,
        checkItems: mergeItems(base?.checkItems ?? null, local.checkItems, remote.checkItems),
        agenda: mergeRecord(base?.agenda ?? null, local.agenda, remote.agenda),
    };

    const note = mergeValue(base ? base.note : undefined, local.note, remote.note, base !== null);
    if (note !== undefined && note !== '') merged.note = note;

    const slotNotes = mergeRecord(base?.slotNotes ?? (base ? {} : null), local.slotNotes ?? {}, remote.slotNotes ?? {});
    if (Object.keys(slotNotes).length > 0) merged.slotNotes = slotNotes;

    return merged;
}

function mergeItems(base: CheckItem[] | null, local: CheckItem[], remote: CheckItem[]): CheckItem[] {
    const baseById = new Map((base ?? []).map((item) => [item.id, item]));
    const localById = new Map(local.map((item) => [item.id, item]));
    const remoteById = new Map(remote.map((item) => [item.id, item]));
    const ids = [...new Set([...local.map((item) => item.id), ...remote.map((item) => item.id)])];

    const items: CheckItem[] = [];
    for (const id of ids) {
        const was = baseById.get(id);
        const mine = localById.get(id);
        const theirs = remoteById.get(id);

        if (base !== null) {
            // Deleted on one side and left alone on the other: the delete wins.
            if (was && !mine && theirs && same(was, theirs)) continue;
            if (was && !theirs && mine && same(was, mine)) continue;
        }

        if (mine && theirs) {
            items.push(base !== null && was && same(was, mine) ? theirs : mine);
        } else {
            items.push((mine ?? theirs)!);
        }
    }

    return renumber(items);
}

function mergeRecord(
    base: Record<number, string> | null,
    local: Record<number, string>,
    remote: Record<number, string>,
): Record<number, string> {
    const keys = new Set([...Object.keys(local), ...Object.keys(remote)].map(Number));
    const merged: Record<number, string> = {};
    for (const key of keys) {
        const value = mergeValue(base?.[key], local[key], remote[key], base !== null);
        if (value !== undefined) merged[key] = value;
    }
    return merged;
}

function mergeValue<T>(
    base: T | undefined,
    local: T | undefined,
    remote: T | undefined,
    hasBase: boolean,
): T | undefined {
    if (!hasBase) return local !== undefined && local !== ('' as T) ? local : remote;
    return local === base ? remote : local;
}

function same(a: CheckItem, b: CheckItem): boolean {
    return (
        a.text === b.text &&
        a.done === b.done &&
        a.order === b.order &&
        (a.description ?? '') === (b.description ?? '') &&
        a.slot === b.slot
    );
}

function renumber(items: CheckItem[]): CheckItem[] {
    return [...items].sort((a, b) => a.order - b.order).map((item, order) => ({ ...item, order }));
}
