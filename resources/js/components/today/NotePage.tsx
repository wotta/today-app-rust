import { useEffect, useState } from 'react';

import { formatLongDate, hourLabel } from '@/lib/today/date';
import { withNote } from '@/lib/today/notes';
import { closeNote } from '@/lib/today/route';
import { isEditable } from '@/lib/today/useDateShortcuts';
import { useDay } from '@/lib/today/useDay';
import type { CheckItem } from '@/types/today';

import { MarkdownEditor } from './MarkdownEditor';
import { RuledSheet } from './RuledSheet';

interface Props {
    date: string;
    /** Agenda hour for a per-slot note; absent for the day note. */
    hour?: number;
    userId: number | null;
}

/**
 * Full-screen note page — the "notes pages" of the same notebook the planner
 * is a page of. The editor styles markdown source live as you type (marks stay
 * visible). A collapsible right rail shows read-only context: the slot's
 * agenda line and pinned todos, or day-level context.
 */
const SAVED_FLASH_MS = 2000;

export function NotePage({ date, hour, userId }: Props) {
    const { entry, update, lastSaved } = useDay(date, userId);
    const [railOpen, setRailOpen] = useState(false);

    // Flash the save indicator when a (debounced) save completes, then fade out.
    const [showSaved, setShowSaved] = useState(false);
    useEffect(() => {
        if (!lastSaved) return;
        setShowSaved(true);
        const timer = setTimeout(() => setShowSaved(false), SAVED_FLASH_MS);
        return () => clearTimeout(timer);
    }, [lastSaved]);

    // Esc leaves the page — but only once the editor (or any field) is no longer
    // focused, so the first Esc still just blurs the editor.
    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key !== 'Escape' || isEditable(e.target)) return;
            closeNote(date);
        }
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [date]);

    const value = hour === undefined ? (entry.note ?? '') : (entry.slotNotes?.[hour] ?? '');
    const setValue = (text: string) => update((prev) => withNote(prev, hour, text));

    const pinned = hour === undefined ? [] : entry.checkItems.filter((it) => it.slot === hour);

    return (
        <div className="flex min-h-full justify-center px-4 pt-10 pb-18">
            <main className="flex w-full max-w-2xl flex-col">
                <div className="mb-3 flex items-baseline gap-3 px-1">
                    <button
                        type="button"
                        onClick={() => closeNote(date)}
                        aria-label="Back to planner"
                        className="text-sm text-stone-400 transition-colors hover:text-ink dark:text-stone-500 dark:hover:text-stone-300"
                    >
                        ←
                    </button>
                    <h1 className="text-base font-bold tracking-tight text-ink dark:text-stone-200">
                        {formatLongDate(date)}
                        {hour !== undefined && (
                            <span className="font-normal text-stone-400 dark:text-stone-500"> · {hourLabel(hour)}</span>
                        )}
                    </h1>
                    <span
                        aria-hidden={!showSaved}
                        className={
                            'ml-auto text-[11px] text-stone-400 transition-opacity duration-500 select-none dark:text-stone-500 ' +
                            (showSaved ? 'opacity-100' : 'opacity-0')
                        }
                        title={lastSaved?.online ? 'Synced with your account' : 'Saved in this browser'}
                    >
                        {lastSaved?.online ? 'saved ✓' : 'saved locally'}
                    </span>
                    <button
                        type="button"
                        onClick={() => setRailOpen((v) => !v)}
                        aria-label={railOpen ? 'Hide context' : 'Show context'}
                        aria-expanded={railOpen}
                        className={
                            'text-[13px] transition-colors ' +
                            (railOpen
                                ? 'text-ink dark:text-stone-300'
                                : 'text-stone-300 hover:text-ink dark:text-stone-600 dark:hover:text-stone-300')
                        }
                    >
                        ⓘ
                    </button>
                </div>

                <div className="flex flex-1 items-stretch gap-3">
                    <RuledSheet className="min-h-[75vh] flex-1 rounded-sm border border-stone-200 text-ink shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] dark:border-stone-700 dark:text-stone-200 dark:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_12px_32px_-12px_rgba(0,0,0,0.6)]">
                        <MarkdownEditor
                            value={value}
                            onChange={setValue}
                            ariaLabel={
                                hour === undefined ? `Notes for ${date}` : `Notes for ${date} at ${hourLabel(hour)}`
                            }
                        />
                    </RuledSheet>

                    {railOpen && (
                        <aside className="page-turn w-52 shrink-0 pt-2 text-[13px]">
                            {hour !== undefined ? (
                                <SlotContext agendaText={entry.agenda[hour] ?? ''} pinned={pinned} />
                            ) : (
                                <DayContext items={entry.checkItems} />
                            )}
                        </aside>
                    )}
                </div>
            </main>
        </div>
    );
}

function SlotContext({ agendaText, pinned }: { agendaText: string; pinned: CheckItem[] }) {
    return (
        <>
            <RailHeading>Agenda</RailHeading>
            <p className="text-ink dark:text-stone-300">
                {agendaText || <span className="text-stone-300 dark:text-stone-600">No entry</span>}
            </p>
            <RailHeading className="mt-4">Pinned</RailHeading>
            <ItemList items={pinned} empty="No pinned tasks" />
        </>
    );
}

function DayContext({ items }: { items: CheckItem[] }) {
    return (
        <>
            <RailHeading>Check</RailHeading>
            <ItemList items={[...items].sort((a, b) => a.order - b.order)} empty="No tasks" />
        </>
    );
}

function ItemList({ items, empty }: { items: CheckItem[]; empty: string }) {
    if (items.length === 0) return <p className="text-stone-300 dark:text-stone-600">{empty}</p>;
    return (
        <ul className="space-y-1">
            {items.map((it) => (
                <li
                    key={it.id}
                    className={
                        it.done ? 'text-stone-400 line-through dark:text-stone-500' : 'text-ink dark:text-stone-300'
                    }
                >
                    {it.done ? '☑' : '☐'} {it.text}
                </li>
            ))}
        </ul>
    );
}

function RailHeading({ children, className = '' }: { children: string; className?: string }) {
    return (
        <h2
            className={
                'mb-1 text-[11px] font-bold tracking-wide text-stone-400 uppercase dark:text-stone-500 ' + className
            }
        >
            {children}
        </h2>
    );
}
