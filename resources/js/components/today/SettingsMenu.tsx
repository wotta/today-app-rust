import { useEffect, useRef, useState } from 'react';

import type { AgendaSlotMinutes } from '@/lib/today/settings';
import type { ReminderPermission } from '@/lib/today/useReminders';

interface Props {
    slotMinutes: AgendaSlotMinutes;
    onSlotMinutesChange: (minutes: AgendaSlotMinutes) => void;
    reminders: {
        enabled: boolean;
        permission: ReminderPermission;
        setEnabled: (enabled: boolean) => Promise<void>;
    };
}

const OPTIONS: Array<{ value: AgendaSlotMinutes; label: string; hint: string }> = [
    { value: 60, label: 'On the hour', hint: 'Drop tasks on 14:00, 15:00, …' },
    { value: 30, label: 'Half hours', hint: 'Also 14:30' },
    { value: 15, label: 'Quarter hours', hint: 'Also 14:15, 14:30, 14:45' },
];

/** The planner preferences that lived on the extension's options page. Kept per browser. */
export function SettingsMenu({ slotMinutes, onSlotMinutesChange, reminders }: Props) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const reminderHint =
        reminders.permission === 'unsupported'
            ? 'This browser has no notifications.'
            : reminders.permission === 'denied'
              ? 'Notifications are blocked for this site in the browser settings.'
              : '10 minutes before a slot with open pinned tasks, while this tab is open.';

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label="Planner settings"
                title="Planner settings"
                onClick={() => setOpen((v) => !v)}
                className="flex items-center rounded-full border border-stone-200 bg-white/80 p-1.5 text-stone-400 shadow-sm backdrop-blur transition-colors hover:text-ink dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-500 dark:hover:text-stone-100"
            >
                <GearIcon />
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Planner settings"
                    className="absolute bottom-full left-0 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-3 text-ink shadow-xl dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                >
                    <p className="mb-2 text-xs font-bold tracking-wider text-stone-400 uppercase dark:text-stone-500">
                        Agenda granularity
                    </p>
                    <div className="flex flex-col gap-1">
                        {OPTIONS.map((option) => (
                            <label
                                key={option.value}
                                className={
                                    'flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 transition-colors ' +
                                    (slotMinutes === option.value
                                        ? 'bg-blush dark:bg-brand/15'
                                        : 'hover:bg-stone-50 dark:hover:bg-stone-700/50')
                                }
                            >
                                <input
                                    type="radio"
                                    name="agenda-slot-minutes"
                                    value={option.value}
                                    checked={slotMinutes === option.value}
                                    onChange={() => onSlotMinutesChange(option.value)}
                                    className="mt-0.5 accent-brand"
                                />
                                <span>
                                    <span className="block text-[13px] font-semibold">{option.label}</span>
                                    <span className="block text-[11px] text-stone-400 dark:text-stone-500">
                                        {option.hint}
                                    </span>
                                </span>
                            </label>
                        ))}
                    </div>

                    <p className="mt-3 mb-2 text-xs font-bold tracking-wider text-stone-400 uppercase dark:text-stone-500">
                        Reminders
                    </p>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5">
                        <input
                            type="checkbox"
                            name="reminders-enabled"
                            checked={reminders.enabled && reminders.permission === 'granted'}
                            disabled={reminders.permission === 'unsupported' || reminders.permission === 'denied'}
                            onChange={(e) => void reminders.setEnabled(e.target.checked)}
                            className="mt-0.5 accent-brand"
                        />
                        <span>
                            <span className="block text-[13px] font-semibold">Notify before pinned tasks</span>
                            <span className="block text-[11px] text-stone-400 dark:text-stone-500">{reminderHint}</span>
                        </span>
                    </label>
                </div>
            )}
        </div>
    );
}

function GearIcon() {
    return (
        <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
    );
}
