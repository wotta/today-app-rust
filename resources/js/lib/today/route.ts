import { useCallback, useEffect, useState } from 'react';

import { AGENDA_END_HOUR, AGENDA_START_HOUR } from '@/types/today';

/**
 * Hash-based routing inside the planner page:
 *   #/  or  #/<date>       planner, on today or on that date
 *   #/note/<date>          per-day note page
 *   #/note/<date>/<hour>   per-slot note page
 * Anything else falls back to the planner on today.
 */
export type Route = { view: 'planner'; date?: string } | { view: 'note'; date: string; hour?: number };

const NOTE_RE = /^\/note\/(\d{4}-\d{2}-\d{2})(?:\/(\d{1,2}))?$/;
const PLANNER_RE = /^\/(\d{4}-\d{2}-\d{2})$/;

export function parseRoute(hash: string): Route {
    const path = hash.replace(/^#/, '');
    const note = path.match(NOTE_RE);
    if (note) {
        const hour = note[2] === undefined ? undefined : Number(note[2]);
        if (hour === undefined || (hour >= AGENDA_START_HOUR && hour <= AGENDA_END_HOUR)) {
            return { view: 'note', date: note[1], hour };
        }
    }
    const planner = path.match(PLANNER_RE);
    if (planner) return { view: 'planner', date: planner[1] };
    return { view: 'planner' };
}

/** Hash for a day note, or a slot note when an hour is given. */
export function noteHash(date: string, hour?: number): string {
    return hour === undefined ? `#/note/${date}` : `#/note/${date}/${hour}`;
}

/** Hash for the planner on a date. */
export function plannerHash(date: string): string {
    return `#/${date}`;
}

/** True once this session has navigated planner → note, so back is safe. */
let navigatedWithinApp = false;

/** The current route, kept in sync with the location hash. */
export function useRoute(): Route {
    const [route, setRoute] = useState<Route>(() =>
        typeof window === 'undefined' ? { view: 'planner' } : parseRoute(window.location.hash),
    );
    useEffect(() => {
        const onHashChange = () => {
            const next = parseRoute(window.location.hash);
            setRoute((prev) => {
                if (prev.view === 'planner' && next.view === 'note') navigatedWithinApp = true;
                return next;
            });
        };
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);
    return route;
}

/**
 * The planner's shown date, mirrored into the hash so a reload or a shared link lands on it.
 * Stepping through days replaces the history entry instead of piling one up per day.
 */
export function usePlannerDate(
    route: Route,
    today: () => string,
): [string, (next: string | ((prev: string) => string)) => void] {
    const [date, setDateState] = useState<string>(() => route.date ?? today());

    useEffect(() => {
        if (route.view === 'planner' && route.date && route.date !== date) setDateState(route.date);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the hash, not our own writes
    }, [route]);

    const setDate = useCallback(
        (next: string | ((prev: string) => string)) => {
            setDateState((prev) => {
                const value = typeof next === 'function' ? next(prev) : next;
                if (parseRoute(window.location.hash).view === 'planner') {
                    const hash = value === today() ? '' : plannerHash(value);
                    const url = `${window.location.pathname}${window.location.search}${hash || ''}`;
                    window.history.replaceState(window.history.state, '', url);
                }
                return value;
            });
        },
        [today],
    );

    return [date, setDate];
}

/**
 * Leave a note page. history.back() (which restores planner state) is only
 * safe when the planner itself navigated here — on a direct open the previous
 * history entry isn't ours, so go to the planner on the note's date instead.
 */
export function closeNote(date?: string): void {
    if (navigatedWithinApp) {
        window.history.back();
    } else {
        window.location.hash = date ? plannerHash(date) : '';
    }
}
