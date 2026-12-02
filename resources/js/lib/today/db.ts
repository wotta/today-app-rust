import Dexie, { type EntityTable } from 'dexie';

import type { DayEntry } from '@/types/today';

/**
 * A day as kept in this browser. `dirty` is 1 while the day holds edits the
 * server hasn't confirmed (or that were made while signed out), so they can be
 * pushed the next time the account is reachable. `version` is the `updatedAt`
 * the account last reported for it (null: no row there), sent back as
 * `If-Match` so an offline edit never overwrites another device's newer one.
 * `owner` is the account the edits were made under; null for a guest.
 */
export interface StoredDay extends DayEntry {
    dirty: 0 | 1;
    version?: string | null;
    owner?: number | null;
}

/** What `saveDay` records beside the day itself. Left out, the stored value is kept. */
export interface SaveMeta {
    version?: string | null;
    owner?: number | null;
}

/** One IndexedDB table: a single day per calendar date, keyed by "YYYY-MM-DD". */
const db = new Dexie('today') as Dexie & {
    days: EntityTable<StoredDay, 'date'>;
};

db.version(1).stores({
    days: 'date, dirty',
});

/** How long a local write may take before the save goes on without it. */
const LOCAL_WRITE_TIMEOUT_MS = 4000;

/** A fresh, empty entry for a date — not persisted until the user touches it. */
export function emptyDay(date: string): DayEntry {
    return { date, checkItems: [], agenda: {} };
}

/** True once a day has any content worth keeping. */
export function hasContent(entry: DayEntry): boolean {
    if (entry.checkItems.length > 0) return true;
    if (Object.values(entry.agenda).some((text) => text.trim() !== '')) return true;
    if (entry.note && entry.note.trim() !== '') return true;
    return Object.values(entry.slotNotes ?? {}).some((text) => text.trim() !== '');
}

export function toEntry(stored: StoredDay): DayEntry {
    const { dirty: _dirty, version: _version, owner: _owner, ...entry } = stored;
    return entry;
}

export async function getStoredDay(date: string): Promise<StoredDay | undefined> {
    return db.days.get(date);
}

/** Load the entry for a date, or an in-memory empty one if none exists. */
export async function getDay(date: string): Promise<DayEntry> {
    const stored = await db.days.get(date);
    return stored ? toEntry(stored) : emptyDay(date);
}

/**
 * Persist a day. Lazy: an empty day is removed rather than stored, so browsing
 * across many dates never bloats the database. An empty day that still needs
 * to reach the server is kept (dirty) so the deletion can be pushed later.
 *
 * A write that hangs (a blocked IndexedDB, a full disk) gives up after a few
 * seconds with an error instead of stalling every save after it.
 */
export async function saveDay(entry: DayEntry, dirty: boolean, meta: SaveMeta = {}): Promise<void> {
    const write = async () => {
        if (!hasContent(entry) && !dirty) {
            await db.days.delete(entry.date);
            return;
        }
        await db.transaction('rw', db.days, async () => {
            const existing = await db.days.get(entry.date);
            await db.days.put({
                ...entry,
                dirty: dirty ? 1 : 0,
                version: meta.version !== undefined ? meta.version : (existing?.version ?? null),
                owner: meta.owner !== undefined ? meta.owner : (existing?.owner ?? null),
            });
        });
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error(`Saving ${entry.date} in this browser timed out`)),
            LOCAL_WRITE_TIMEOUT_MS,
        );
    });
    try {
        await Promise.race([write(), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/** Every day with edits the server hasn't confirmed yet. */
export async function dirtyDays(): Promise<StoredDay[]> {
    return db.days.where('dirty').equals(1).toArray();
}

/** Dates of every day the server already confirmed. */
export async function cleanDates(): Promise<string[]> {
    return db.days.where('dirty').equals(0).primaryKeys();
}

export async function deleteDays(dates: string[]): Promise<void> {
    await db.days.bulkDelete(dates);
}

/** All locally kept days with content, keyed by date. */
export async function allDays(): Promise<Record<string, DayEntry>> {
    const days: Record<string, DayEntry> = {};
    for (const stored of await db.days.toArray()) {
        const entry = toEntry(stored);
        if (hasContent(entry)) days[entry.date] = entry;
    }
    return days;
}

/** Test seam: empty the table between tests. */
export async function __clearDays(): Promise<void> {
    await db.days.clear();
}

// --- Days an open planner is editing right now: background merges leave them alone ---

const busy = new Map<string, number>();

export function markBusy(date: string): () => void {
    busy.set(date, (busy.get(date) ?? 0) + 1);
    let released = false;
    return () => {
        if (released) return;
        released = true;
        const count = (busy.get(date) ?? 1) - 1;
        if (count <= 0) busy.delete(date);
        else busy.set(date, count);
    };
}

export function isBusy(date: string): boolean {
    return busy.has(date);
}

export interface ExportEnvelope {
    version: 1;
    exportedAt: string;
    days: Record<string, DayEntry>;
}

/** Download all days as a JSON envelope, in the same format the browser extension uses. */
export function exportAll(days: Record<string, DayEntry>): void {
    const envelope: ExportEnvelope = {
        version: 1,
        exportedAt: new Date().toISOString(),
        days,
    };
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `today-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function isDayEntry(value: unknown): value is DayEntry {
    if (typeof value !== 'object' || value === null) return false;
    const entry = value as Partial<DayEntry>;
    return (
        typeof entry.date === 'string' &&
        Array.isArray(entry.checkItems) &&
        typeof entry.agenda === 'object' &&
        entry.agenda !== null
    );
}

/**
 * Import days from an export file. Days that already exist locally are left
 * alone; new ones are stored dirty so they reach the account on the next push.
 */
export async function importDays(file: File, owner: number | null): Promise<{ imported: DayEntry[]; skipped: number }> {
    const text = await file.text();
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error('Invalid file');
    }

    if (
        typeof parsed !== 'object' ||
        parsed === null ||
        (parsed as ExportEnvelope).version !== 1 ||
        typeof (parsed as ExportEnvelope).days !== 'object'
    ) {
        throw new Error('Unrecognised format');
    }

    const { days } = parsed as ExportEnvelope;
    const imported: DayEntry[] = [];
    let skipped = 0;

    for (const [date, entry] of Object.entries(days)) {
        if (!isDayEntry(entry) || entry.date !== date) {
            skipped++;
            continue;
        }
        if (await db.days.get(date)) {
            skipped++;
            continue;
        }
        await saveDay(entry, true, { owner, version: null });
        imported.push(entry);
    }

    return { imported, skipped };
}
