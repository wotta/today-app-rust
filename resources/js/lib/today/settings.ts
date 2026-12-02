import { useCallback, useState } from 'react';

const SLOT_MINUTES_KEY = 'today:agendaSlotMinutes';

/** Agenda drop granularity in minutes. 60 = on-the-hour only (the default). */
export type AgendaSlotMinutes = 60 | 30 | 15;

/**
 * How finely the agenda lets you drop an item within an hour: 60 (on the hour),
 * 30 (e.g. 14:30), or 15 (e.g. 14:15). Opt-in — defaults to 60 so the agenda
 * stays on-the-hour unless the user picks finer placement.
 */
export function getAgendaSlotMinutes(): AgendaSlotMinutes {
    try {
        const value = Number(localStorage.getItem(SLOT_MINUTES_KEY));
        return value === 30 || value === 15 ? value : 60;
    } catch {
        return 60;
    }
}

export function setAgendaSlotMinutes(minutes: AgendaSlotMinutes): void {
    try {
        localStorage.setItem(SLOT_MINUTES_KEY, String(minutes));
    } catch {
        /* storage unavailable */
    }
}

export function useAgendaSlotMinutes(): [AgendaSlotMinutes, (minutes: AgendaSlotMinutes) => void] {
    const [minutes, setMinutes] = useState<AgendaSlotMinutes>(() =>
        typeof window === 'undefined' ? 60 : getAgendaSlotMinutes(),
    );
    const update = useCallback((next: AgendaSlotMinutes) => {
        setAgendaSlotMinutes(next);
        setMinutes(next);
    }, []);
    return [minutes, update];
}
