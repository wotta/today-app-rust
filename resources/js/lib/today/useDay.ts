import { router } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { DayEntry } from '@/types/today';

import { emptyDay, getStoredDay, markBusy, saveDay, toEntry } from './db';
import { mergeDays } from './merge';
import {
    SessionExpired,
    announceLocalChange,
    fetchDay,
    markOnline,
    markSaveFailed,
    markSaved,
    putDay,
    subscribeChanges,
    subscribeLocalChanges,
    useOnline,
} from './sync';

const SAVE_DEBOUNCE_MS = 300;
/** The change feed does the real work; this poll only covers a feed that silently died. */
const FALLBACK_POLL_MS = 60_000;
/** Attempts at saving one edit when other devices keep changing the day in between. */
const MAX_CONFLICT_RETRIES = 3;

export interface UseDay {
    entry: DayEntry;
    loading: boolean;
    /** Whether the signed-in account is reachable: null while the first request is in flight, false for guests. */
    online: boolean | null;
    /** Apply an immutable update to the current day; triggers a debounced save. */
    update: (mutate: (prev: DayEntry) => DayEntry) => void;
    /** Set each time a (debounced) save completes; `online` is whether it reached the account. */
    lastSaved: { at: number; online: boolean } | null;
}

/** Forget the browser's account state: the session behind our cookie is gone. */
function refreshAccount(): void {
    router.reload({ only: ['auth'] });
}

function describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/**
 * Owns the DayEntry for a date. The browser's IndexedDB copy is written first, so a guest (or an
 * offline user) never loses anything; a local write that fails is logged and the save still goes
 * to the account. When signed in, the account is the source of truth: reads prefer it, writes go
 * through to it with `If-Match`, and a day another device changed in between is merged rather
 * than overwritten. A change feed (with a slow poll behind it) brings other devices' edits in,
 * and other tabs of this browser hear about every save at once.
 *
 * Remote data is never applied while an edit is queued or a save is in flight, so nothing the
 * user just typed can be replaced by an older copy.
 */
export function useDay(date: string, userId: number | null): UseDay {
    const [entry, setEntry] = useState<DayEntry>(() => emptyDay(date));
    const [loading, setLoading] = useState(true);
    const [lastSaved, setLastSaved] = useState<UseDay['lastSaved']>(null);
    const online = useOnline();

    const dateRef = useRef(date);
    dateRef.current = date;
    const userRef = useRef(userId);
    userRef.current = userId;

    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pending = useRef<DayEntry | null>(null);
    /** Saves started and not yet finished. */
    const inFlight = useRef(0);
    /** The `updatedAt` the account last reported for the shown day (undefined: not known yet). */
    const version = useRef<string | null | undefined>(undefined);
    /** The day as the account last had it, the common starting point for merging a conflict. */
    const base = useRef<DayEntry | null>(null);
    /** Saves run one after another so a slow write can never overwrite a newer one. */
    const chain = useRef<Promise<void>>(Promise.resolve());
    /** Releases the shown day's busy mark, held while edits are queued or saving. */
    const release = useRef<(() => void) | null>(null);

    const isQuiet = () => pending.current === null && inFlight.current === 0;

    /** Show a copy of the day that came from elsewhere, unless the user is mid-edit. */
    const applyRemote = useCallback((snapshot: { entry: DayEntry; updatedAt: string | null }) => {
        if (!isQuiet() || snapshot.entry.date !== dateRef.current) return;
        version.current = snapshot.updatedAt;
        base.current = snapshot.entry;
        setEntry(snapshot.entry);
        void saveDay(snapshot.entry, false, { version: snapshot.updatedAt }).catch((error: unknown) =>
            console.error('today: could not cache the day in this browser', error),
        );
    }, []);

    const persist = useCallback((next: DayEntry) => {
        inFlight.current += 1;
        const holdBusy = markBusy(next.date);

        const run = async () => {
            const owner = userRef.current;
            try {
                await saveDay(next, true, { owner });
            } catch (error) {
                console.error('today: could not save the day in this browser', error);
            }
            announceLocalChange(next.date);

            if (owner === null) {
                setLastSaved({ at: Date.now(), online: false });
                return;
            }

            let reached = false;
            let toSave = next;
            try {
                const isShown = () => dateRef.current === next.date;
                for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt++) {
                    const ifMatch = isShown() ? version.current : (await getStoredDay(next.date))?.version;
                    const result = await putDay(toSave, ifMatch === undefined ? {} : { ifMatch });

                    if (result.ok) {
                        if (isShown()) {
                            version.current = result.snapshot.updatedAt;
                            base.current = toSave;
                        }
                        await saveDay(toSave, false, { version: result.snapshot.updatedAt, owner }).catch(
                            (error: unknown) => console.error('today: could not cache the day in this browser', error),
                        );
                        reached = true;
                        break;
                    }

                    // Another device saved this day since we last saw it: fold its edits into ours.
                    toSave = mergeDays(isShown() ? base.current : null, toSave, result.current.entry);
                    if (isShown()) {
                        version.current = result.current.updatedAt;
                        base.current = result.current.entry;
                        if (pending.current === null) setEntry(toSave);
                    }
                }
                if (reached) markSaved();
                else markSaveFailed('This day keeps changing on another device; your edit is kept here.');
            } catch (error) {
                console.error('today: could not reach the account', error);
                markOnline(false);
                markSaveFailed(describe(error));
                if (error instanceof SessionExpired) refreshAccount();
            }
            setLastSaved({ at: Date.now(), online: reached });
        };

        const done = () => {
            inFlight.current -= 1;
            holdBusy();
        };
        chain.current = chain.current.then(run, run).then(done, done);
    }, []);

    const flush = useCallback(() => {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
        if (pending.current) {
            const next = pending.current;
            pending.current = null;
            persist(next);
        }
        release.current?.();
        release.current = null;
    }, [persist]);

    // Load when the date or account changes; flush the outgoing day first.
    useEffect(() => {
        let active = true;
        flush();
        setLoading(true);
        version.current = undefined;
        base.current = null;

        void (async () => {
            const stored = await getStoredDay(date).catch(() => undefined);
            if (!active) return;
            const cached = stored ? toEntry(stored) : emptyDay(date);
            setEntry(cached);
            if (stored?.version !== undefined) version.current = stored.version;

            if (userId === null) {
                setLoading(false);
                return;
            }

            // Local edits the account hasn't seen yet are pushed (and merged if it moved on).
            if (stored?.dirty) {
                persist(cached);
                setLoading(false);
                return;
            }

            try {
                const snapshot = await fetchDay(date);
                if (!active) return;
                applyRemote(snapshot);
                markOnline(true);
            } catch (error) {
                if (!active) return;
                markOnline(false);
                if (error instanceof SessionExpired) refreshAccount();
            } finally {
                if (active) setLoading(false);
            }
        })();

        return () => {
            active = false;
        };
    }, [date, userId, flush, persist, applyRemote]);

    // Bring in edits other devices make while this page is open.
    useEffect(() => {
        if (userId === null) return;
        let stopped = false;

        const refresh = async () => {
            if (stopped || document.visibilityState === 'hidden' || !isQuiet()) return;
            const target = dateRef.current;
            try {
                const snapshot = await fetchDay(target);
                if (stopped || target !== dateRef.current) return;
                if (snapshot.updatedAt !== version.current) applyRemote(snapshot);
                markOnline(true);
            } catch (error) {
                if (stopped) return;
                markOnline(false);
                if (error instanceof SessionExpired) refreshAccount();
            }
        };

        const unsubscribe = subscribeChanges(
            (change) => {
                if (change.date === null || change.date === dateRef.current) {
                    if (change.updatedAt === null || change.updatedAt !== version.current) void refresh();
                }
            },
            () => markOnline(true),
        );

        const interval = setInterval(() => void refresh(), FALLBACK_POLL_MS);
        const onVisible = () => {
            if (document.visibilityState === 'visible') void refresh();
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('online', onVisible);
        window.addEventListener('focus', onVisible);
        return () => {
            stopped = true;
            unsubscribe();
            clearInterval(interval);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('online', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, [userId, applyRemote]);

    // Another tab of this browser saved a day: show its copy if it's the one on screen.
    useEffect(
        () =>
            subscribeLocalChanges((changed) => {
                if (changed !== dateRef.current || !isQuiet()) return;
                void getStoredDay(changed).then((stored) => {
                    if (!stored || changed !== dateRef.current || !isQuiet()) return;
                    if (stored.version !== undefined) version.current = stored.version;
                    setEntry(toEntry(stored));
                });
            }),
        [],
    );

    // Best-effort save before the tab closes. The day stays dirty here until the next load
    // confirms it, so a lost keepalive request is pushed again then (If-Match makes that safe).
    useEffect(() => {
        const onBeforeUnload = () => {
            if (!pending.current) return;
            const next = pending.current;
            void saveDay(next, true, { owner: userRef.current }).catch(() => {});
            if (userRef.current !== null) {
                const ifMatch = version.current;
                void putDay(next, { keepalive: true, ...(ifMatch === undefined ? {} : { ifMatch }) }).catch(() => {});
            }
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => {
            flush();
            window.removeEventListener('beforeunload', onBeforeUnload);
        };
    }, [flush]);

    const update = useCallback(
        (mutate: (prev: DayEntry) => DayEntry) => {
            setEntry((prev) => {
                const next = mutate(prev);
                pending.current = next;
                if (!release.current) release.current = markBusy(next.date);
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => {
                    timer.current = null;
                    if (pending.current) {
                        const toSave = pending.current;
                        pending.current = null;
                        persist(toSave);
                    }
                    release.current?.();
                    release.current = null;
                }, SAVE_DEBOUNCE_MS);
                return next;
            });
        },
        [persist],
    );

    return { entry, loading, online: userId === null ? false : online, update, lastSaved };
}
