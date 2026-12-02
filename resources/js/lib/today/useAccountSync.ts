import { router } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import { cleanDates, deleteDays, dirtyDays, getStoredDay, isBusy, saveDay, toEntry } from './db';
import { mergeDays } from './merge';
import { SessionExpired, fetchDays, markOnline, markSaveFailed, markSaved, putDay } from './sync';

const SYNCED_USER_KEY = 'today:syncedUserId';
const SINCE_KEY = 'today:syncedSince';
/** How often to retry edits that couldn't reach the account. */
const RETRY_DIRTY_MS = 60_000;

export interface AccountSync {
    /** Days this browser pushed to the account during the last merge, for a one-time notice. */
    pushed: number | null;
}

/**
 * Merge this browser's days with the signed-in account, once per sign-in and again whenever the
 * connection comes back:
 *
 * 1. Days edited here and not yet on the account are pushed with `If-Match`, merged first when
 *    the account moved on. A guest's days (no owner) go to whoever signs in, so registering
 *    carries them along. Unsaved edits another account made in this browser are dropped.
 * 2. Days the account changed since the last merge are pulled into the local cache, and days it
 *    no longer has are dropped, so other devices' edits show up here.
 *
 * A day an open planner is editing right now is left alone; that planner saves it itself.
 */
export function useAccountSync(userId: number | null): AccountSync {
    const [pushed, setPushed] = useState<number | null>(null);

    useEffect(() => {
        if (userId === null) return;
        let active = true;
        let running = false;

        const sync = async (first: boolean) => {
            if (running) return;
            running = true;
            try {
                if (first) await switchAccount(userId);
                const count = await pushDirty(userId);
                await pullChanges(userId);
                if (!active) return;
                markSaved();
                if (first) setPushed(count);
            } catch (error) {
                if (!active) return;
                console.error('today: account sync failed', error);
                markOnline(false);
                if (!(error instanceof SessionExpired))
                    markSaveFailed(error instanceof Error ? error.message : String(error));
                if (error instanceof SessionExpired) router.reload({ only: ['auth'] });
            } finally {
                running = false;
            }
        };

        void sync(true);

        const retry = () => void sync(false);
        const interval = setInterval(() => {
            void dirtyDays().then((days) => {
                if (days.some((day) => !isBusy(day.date))) retry();
            });
        }, RETRY_DIRTY_MS);
        window.addEventListener('online', retry);

        return () => {
            active = false;
            clearInterval(interval);
            window.removeEventListener('online', retry);
        };
    }, [userId]);

    return { pushed };
}

/** A different account than last time on this browser: forget the previous account's days. */
async function switchAccount(userId: number): Promise<void> {
    const previous = readNumber(SYNCED_USER_KEY);
    if (previous === null || previous === userId) {
        writeValue(SYNCED_USER_KEY, String(userId));
        return;
    }

    const theirs = (await dirtyDays()).filter((day) => day.owner != null && day.owner !== userId);
    if (theirs.length > 0) {
        console.warn(`today: dropping ${theirs.length} unsynced day(s) of the previous account in this browser`);
    }
    await deleteDays([...(await cleanDates()), ...theirs.map((day) => day.date)]);
    writeValue(SYNCED_USER_KEY, String(userId));
    removeValue(SINCE_KEY);
}

async function pushDirty(userId: number): Promise<number> {
    let count = 0;
    for (const stored of await dirtyDays()) {
        if (isBusy(stored.date)) continue;
        if (stored.owner != null && stored.owner !== userId) continue;

        let entry = toEntry(stored);
        let ifMatch = stored.version;
        for (let attempt = 0; attempt < 3; attempt++) {
            const result = await putDay(entry, ifMatch === undefined ? {} : { ifMatch });
            if (result.ok) {
                await saveDay(entry, false, { version: result.snapshot.updatedAt, owner: userId });
                count++;
                break;
            }
            entry = mergeDays(null, entry, result.current.entry);
            ifMatch = result.current.updatedAt;
        }
    }
    return count;
}

async function pullChanges(userId: number): Promise<void> {
    const since = readValue(SINCE_KEY);
    const page = await fetchDays(since);

    let latest = since;
    for (const snapshot of Object.values(page.days)) {
        const date = snapshot.entry.date;
        if (snapshot.updatedAt && (!latest || Date.parse(snapshot.updatedAt) > Date.parse(latest))) {
            latest = snapshot.updatedAt;
        }
        if (isBusy(date)) continue;
        const local = await getStoredDay(date);
        if (local?.dirty) continue;
        await saveDay(snapshot.entry, false, { version: snapshot.updatedAt, owner: userId });
    }

    const remoteDates = new Set(page.dates ?? Object.keys(page.days));
    const gone = (await cleanDates()).filter((date) => !remoteDates.has(date) && !isBusy(date));
    await deleteDays(gone);

    if (latest) writeValue(SINCE_KEY, latest);
}

function readValue(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function readNumber(key: string): number | null {
    const value = readValue(key);
    return value === null ? null : Number(value);
}

function writeValue(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* storage unavailable */
    }
}

function removeValue(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        /* storage unavailable */
    }
}
