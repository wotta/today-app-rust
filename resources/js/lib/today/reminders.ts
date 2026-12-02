/** Slot reminders: which agenda slot is about to start, and which checklist items to mention. */

import { AGENDA_END_HOUR, AGENDA_START_HOUR, type CheckItem, type DayEntry } from '@/types/today';

import { toDateKey } from './date';

/** How long before a slot starts the notification fires. */
export const REMINDER_LEAD_MINUTES = 10;

/**
 * Finest agenda granularity (minutes). Reminders scan this grid so a slot at
 * :15/:30/:45 still fires, whatever display granularity the user picked.
 * Must stay ≤ REMINDER_LEAD_MINUTES so a per-minute check catches every boundary.
 */
const SLOT_STEP_MINUTES = 15;

export interface SlotReminder {
    /** Planner date key the slot belongs to (late-night slots -> previous day). */
    dateKey: string;
    /** Agenda hour (6–26), fractional for quarter hours. */
    slot: number;
    /** Whole minutes until the slot starts (1–REMINDER_LEAD_MINUTES). */
    minutesUntil: number;
}

/**
 * The agenda slot starting within the next REMINDER_LEAD_MINUTES, or null.
 * Boundaries fall on the quarter-hour grid, so a slot pinned to 14:30 fires
 * ~10 min before it. Late-night hours map planner-style: a slot at 0:xx–2:xx
 * is 24–26 on the previous calendar day's page.
 */
export function upcomingSlot(now: Date): SlotReminder | null {
    const boundary = new Date(now);
    boundary.setSeconds(0, 0);
    const step = Math.floor(boundary.getMinutes() / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
    boundary.setMinutes(step + SLOT_STEP_MINUTES);
    const minutesUntil = Math.ceil((boundary.getTime() - now.getTime()) / 60_000);
    if (minutesUntil > REMINDER_LEAD_MINUTES) return null;

    const hour = boundary.getHours();
    const frac = boundary.getMinutes() / 60;
    if (hour >= AGENDA_START_HOUR && hour <= 23) {
        return { dateKey: toDateKey(boundary), slot: hour + frac, minutesUntil };
    }
    const lateSlot = hour + 24;
    if (lateSlot <= AGENDA_END_HOUR) {
        const previousDay = new Date(boundary);
        previousDay.setDate(previousDay.getDate() - 1);
        return { dateKey: toDateKey(previousDay), slot: lateSlot + frac, minutesUntil };
    }
    return null;
}

/** Items worth reminding about: pinned to the slot and not yet done. */
export function itemsDueForSlot(entry: DayEntry, slot: number): CheckItem[] {
    return entry.checkItems.filter((item) => item.slot === slot && !item.done);
}

/** Dedup key so a slot is only notified once even if the check runs again. */
export function reminderKey(reminder: SlotReminder): string {
    return `${reminder.dateKey}:${reminder.slot}`;
}
