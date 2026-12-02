import { useCallback, useEffect, useState } from 'react';

import { getDay } from './db';
import { hourLabel } from './date';
import { itemsDueForSlot, reminderKey, upcomingSlot } from './reminders';

const ENABLED_KEY = 'today:remindersEnabled';
const NOTIFIED_KEY = 'today:notifiedSlots';
const CHECK_INTERVAL_MS = 30_000;

export type ReminderPermission = NotificationPermission | 'unsupported';

function notificationsSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
}

function readEnabled(): boolean {
    try {
        return localStorage.getItem(ENABLED_KEY) === '1';
    } catch {
        return false;
    }
}

function writeEnabled(enabled: boolean): void {
    try {
        localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0');
    } catch {
        /* storage unavailable */
    }
}

function alreadyNotified(key: string): boolean {
    try {
        return (JSON.parse(sessionStorage.getItem(NOTIFIED_KEY) ?? '[]') as string[]).includes(key);
    } catch {
        return false;
    }
}

function markNotified(key: string): void {
    try {
        const keys = (JSON.parse(sessionStorage.getItem(NOTIFIED_KEY) ?? '[]') as string[]).slice(-7);
        keys.push(key);
        sessionStorage.setItem(NOTIFIED_KEY, JSON.stringify(keys));
    } catch {
        /* storage unavailable */
    }
}

/**
 * Notify ~10 minutes before an agenda slot with unfinished pinned tasks, while a planner tab is
 * open. Off by default: turning it on asks the browser for notification permission. Reads the
 * day from this browser's copy, which the planner keeps current for guests and accounts alike.
 */
export function useReminders(): {
    enabled: boolean;
    permission: ReminderPermission;
    setEnabled: (enabled: boolean) => Promise<void>;
} {
    const [enabled, setEnabledState] = useState(() => (typeof window === 'undefined' ? false : readEnabled()));
    const [permission, setPermission] = useState<ReminderPermission>(() =>
        notificationsSupported() ? Notification.permission : 'unsupported',
    );

    const setEnabled = useCallback(async (next: boolean) => {
        if (next && notificationsSupported() && Notification.permission === 'default') {
            setPermission(await Notification.requestPermission());
        }
        writeEnabled(next);
        setEnabledState(next);
    }, []);

    useEffect(() => {
        if (!enabled || permission !== 'granted') return;

        const check = async () => {
            const upcoming = upcomingSlot(new Date());
            if (!upcoming) return;
            const key = reminderKey(upcoming);
            if (alreadyNotified(key)) return;

            const items = itemsDueForSlot(await getDay(upcoming.dateKey), upcoming.slot);
            // No items yet: leave the key unmarked so one pinned later in the window still notifies.
            if (items.length === 0) return;

            markNotified(key);
            const notification = new Notification(`In ${upcoming.minutesUntil} min — ${hourLabel(upcoming.slot)}`, {
                body: items.map((item) => item.text).join('\n'),
                tag: `today-slot-${key}`,
                icon: '/favicon.ico',
            });
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
        };

        void check();
        const interval = setInterval(() => void check(), CHECK_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [enabled, permission]);

    return { enabled, permission, setEnabled };
}
