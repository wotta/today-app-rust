import type { DragEvent } from 'react';
import { useState } from 'react';

import { hourLabel, isLateNight } from '@/lib/today/date';
import { noteHash } from '@/lib/today/route';
import { AGENDA_END_HOUR, AGENDA_START_HOUR, type CheckItem, type DayEntry, ITEM_DRAG_MIME } from '@/types/today';

import { CheckItemDialog } from './CheckItemDialog';

interface Props {
    date: string;
    agenda: Record<number, string>;
    checkItems: CheckItem[];
    /** Hour -> markdown note, to mark hours that have one. */
    slotNotes?: Record<number, string>;
    update: (mutate: (prev: DayEntry) => DayEntry) => void;
    /** Hour to subtly mark as "now", or null when not viewing today. */
    currentHour: number | null;
    /** Drop granularity in minutes: 60 (on the hour), 30, or 15. Default 60. */
    slotMinutes?: number;
}

const HOURS = Array.from({ length: AGENDA_END_HOUR - AGENDA_START_HOUR + 1 }, (_, i) => AGENDA_START_HOUR + i);

export function Agenda({ date, agenda, checkItems, slotNotes, update, currentHour, slotMinutes = 60 }: Props) {
    // How many drop bands each hour splits into: 1 (on the hour), 2, or 4.
    const divisions = Math.max(1, Math.round(60 / slotMinutes));
    // The agenda slot currently hovered during a drag, for a drop-target highlight.
    const [dropSlot, setDropSlot] = useState<number | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);
    const openItem = checkItems.find((it) => it.id === openId) ?? null;

    const setHour = (hour: number, text: string) =>
        update((prev) => ({ ...prev, agenda: { ...prev.agenda, [hour]: text } }));

    /** Pin a checklist item to a slot (or move it between slots). */
    const pin = (id: string, slot: number) =>
        update((prev) => ({
            ...prev,
            checkItems: prev.checkItems.map((it) => (it.id === id ? { ...it, slot } : it)),
        }));

    /**
     * Resolve which slot a drag is over within an hour row. The row splits into
     * `divisions` equal vertical bands; the band under the pointer maps to
     * `hour + band / divisions` (e.g. the 3rd of 4 bands -> hour + 0.5 = 14:30).
     */
    const slotFromEvent = (hour: number, e: DragEvent<HTMLElement>): number => {
        if (divisions <= 1) return hour;
        const rect = e.currentTarget.getBoundingClientRect();
        const frac = (e.clientY - rect.top) / rect.height;
        const band = Math.min(divisions - 1, Math.max(0, Math.floor(frac * divisions)));
        return hour + band / divisions;
    };

    const unpin = (id: string) =>
        update((prev) => ({
            ...prev,
            checkItems: prev.checkItems.map((it) => (it.id === id ? { ...it, slot: undefined } : it)),
        }));

    const toggle = (id: string) =>
        update((prev) => ({
            ...prev,
            checkItems: prev.checkItems.map((it) => (it.id === id ? { ...it, done: !it.done } : it)),
        }));

    const patch = (id: string, p: { text?: string; description?: string; done?: boolean }) =>
        update((prev) => ({
            ...prev,
            checkItems: prev.checkItems.map((it) => (it.id === id ? { ...it, ...p } : it)),
        }));

    // Group pinned items by their exact slot (14 or 14.5) so each row can render its chips.
    const pinnedBySlot = new Map<number, CheckItem[]>();
    for (const item of checkItems) {
        if (item.slot === undefined) continue;
        const list = pinnedBySlot.get(item.slot) ?? [];
        list.push(item);
        pinnedBySlot.set(item.slot, list);
    }

    return (
        <section>
            <h2 className="mb-2 text-base font-bold tracking-tight text-ink dark:text-stone-200">Agenda</h2>
            <ul>
                {HOURS.map((hour) => {
                    const even = hour % 2 === 0;
                    const isNow = hour === currentHour;
                    const hasNote = (slotNotes?.[hour] ?? '').trim() !== '';
                    // Chips for the on-the-hour band. When granularity is on-the-hour,
                    // fold in any sub-hour items so they never silently disappear.
                    const hourChips =
                        divisions <= 1
                            ? checkItems.filter((it) => it.slot !== undefined && it.slot >= hour && it.slot < hour + 1)
                            : (pinnedBySlot.get(hour) ?? []);
                    const subBands = Array.from({ length: divisions - 1 }, (_, i) => {
                        const band = i + 1;
                        return {
                            slot: hour + band / divisions,
                            minutes: Math.round((band / divisions) * 60),
                        };
                    });
                    const zoneBg = (slot: number) =>
                        divisions > 1 && dropSlot === slot ? 'bg-blush dark:bg-brand/15 ' : '';
                    return (
                        <li
                            key={hour}
                            onDragOver={(e) => {
                                if (!e.dataTransfer.types.includes(ITEM_DRAG_MIME)) return;
                                e.preventDefault();
                                const slot = slotFromEvent(hour, e);
                                if (dropSlot !== slot) setDropSlot(slot);
                            }}
                            onDragLeave={() => setDropSlot((s) => (s !== null && s >= hour && s < hour + 1 ? null : s))}
                            onDrop={(e) => {
                                const id = e.dataTransfer.getData(ITEM_DRAG_MIME);
                                const slot = slotFromEvent(hour, e);
                                setDropSlot(null);
                                if (!id) return;
                                e.preventDefault();
                                pin(id, slot);
                            }}
                            className={
                                'group flex items-stretch ' +
                                (even
                                    ? 'border-t border-stone-300 dark:border-stone-700 '
                                    : 'border-t border-stone-200/60 dark:border-stone-700/40 ') +
                                (divisions <= 1 && dropSlot === hour
                                    ? 'bg-blush dark:bg-brand/15 '
                                    : isNow
                                      ? 'bg-cream/80 dark:bg-brand/10'
                                      : '')
                            }
                        >
                            <span
                                className={
                                    'w-14 shrink-0 border-r border-stone-300 py-1 pr-3 text-right text-[11px] tabular-nums select-none dark:border-stone-700 ' +
                                    (even
                                        ? isLateNight(hour)
                                            ? 'text-stone-300 dark:text-stone-600'
                                            : 'text-stone-400 dark:text-stone-500'
                                        : 'text-transparent') +
                                    (isNow ? ' font-bold !text-brand' : '')
                                }
                            >
                                {even ? hourLabel(hour) : ''}
                            </span>
                            <div className="flex min-h-[34px] min-w-0 flex-1 flex-col justify-center py-1">
                                <div className={'rounded-sm ' + zoneBg(hour)}>
                                    <div className="flex items-center">
                                        <input
                                            name={`agenda-${hour}`}
                                            autoComplete="off"
                                            value={agenda[hour] ?? ''}
                                            onChange={(e) => setHour(hour, e.target.value)}
                                            className="flex-1 bg-transparent px-3 text-[15px] text-ink outline-none dark:text-stone-200"
                                            aria-label={`Agenda at ${hourLabel(hour)}`}
                                        />
                                        <button
                                            type="button"
                                            aria-label={`Open notes for ${hourLabel(hour)}`}
                                            title={hasNote ? 'This hour has notes' : 'Add notes for this hour'}
                                            onClick={() => {
                                                window.location.hash = noteHash(date, hour);
                                            }}
                                            className={
                                                'px-2 text-[13px] transition-opacity ' +
                                                (hasNote
                                                    ? 'text-brand'
                                                    : 'text-stone-300 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 dark:text-stone-600 dark:hover:text-stone-300')
                                            }
                                        >
                                            ✎
                                        </button>
                                    </div>
                                    {hourChips.length > 0 && (
                                        <div className="flex flex-wrap gap-1 px-3 pt-1">
                                            {hourChips.map((item) => (
                                                <Chip
                                                    key={item.id}
                                                    item={item}
                                                    onToggle={() => toggle(item.id)}
                                                    onUnpin={() => unpin(item.id)}
                                                    onView={() => setOpenId(item.id)}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                                {subBands.map(({ slot, minutes }) => {
                                    const chips = pinnedBySlot.get(slot) ?? [];
                                    return (
                                        <div
                                            key={slot}
                                            className={
                                                'mt-1 flex items-center gap-2 rounded-sm border-t border-dashed border-stone-200 px-3 pt-1 dark:border-stone-700/60 ' +
                                                zoneBg(slot)
                                            }
                                        >
                                            <span className="shrink-0 text-[10px] text-stone-300 tabular-nums select-none dark:text-stone-600">
                                                :{minutes.toString().padStart(2, '0')}
                                            </span>
                                            {chips.length > 0 ? (
                                                <div className="flex flex-wrap gap-1">
                                                    {chips.map((item) => (
                                                        <Chip
                                                            key={item.id}
                                                            item={item}
                                                            onToggle={() => toggle(item.id)}
                                                            onUnpin={() => unpin(item.id)}
                                                            onView={() => setOpenId(item.id)}
                                                        />
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="text-[11px] text-stone-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-stone-600">
                                                    drop here for {hourLabel(slot)}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </li>
                    );
                })}
                <li className="border-t border-stone-300 dark:border-stone-700" aria-hidden />
            </ul>
            {openItem && (
                <CheckItemDialog
                    item={openItem}
                    onChange={(p) => patch(openItem.id, p)}
                    onClose={() => setOpenId(null)}
                />
            )}
        </section>
    );
}

function Chip({
    item,
    onToggle,
    onUnpin,
    onView,
}: {
    item: CheckItem;
    onToggle: () => void;
    onUnpin: () => void;
    onView: () => void;
}) {
    return (
        <span
            draggable
            onDragStart={(e) => {
                // Re-pin by dragging the chip onto a different hour.
                e.dataTransfer.setData(ITEM_DRAG_MIME, item.id);
                e.dataTransfer.effectAllowed = 'move';
            }}
            className={
                'group/chip inline-flex max-w-full min-w-0 cursor-grab items-center gap-1.5 rounded-full border border-brand/20 bg-blush py-0.5 pr-1 pl-1.5 text-[13px] dark:border-brand/30 dark:bg-brand/10 ' +
                (item.done ? 'opacity-60' : '')
            }
        >
            <input
                type="checkbox"
                name={`chip-done-${item.id}`}
                checked={item.done}
                onChange={onToggle}
                aria-label={`Toggle "${item.text}"`}
                className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-brand"
            />
            <span
                className={
                    'min-w-0 truncate ' +
                    (item.done ? 'text-brand/60 line-through' : 'font-semibold text-ink dark:text-stone-100')
                }
            >
                {item.text}
            </span>
            <button
                type="button"
                aria-label={`View "${item.text}"`}
                title="View details"
                onClick={onView}
                className="shrink-0 rounded-full px-0.5 text-brand/60 hover:text-brand"
            >
                ⤢
            </button>
            <button
                type="button"
                aria-label={`Unpin "${item.text}"`}
                onClick={onUnpin}
                className="shrink-0 rounded-full px-1 text-brand/60 hover:text-brand"
            >
                ✕
            </button>
        </span>
    );
}
