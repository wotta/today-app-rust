import { type ChangeEvent, useEffect, useRef, useState } from 'react';

import { allDays, exportAll, importDays, saveDay } from '@/lib/today/db';
import { fetchAllDays, putDays } from '@/lib/today/sync';
import type { DayEntry } from '@/types/today';

type Status = { ok: boolean; message: string } | null;

interface Props {
    /** The signed-in account, or null for a guest. */
    userId: number | null;
}

const PILL =
    'flex items-center rounded-full border border-stone-200 bg-white/80 p-1.5 text-stone-400 shadow-sm backdrop-blur transition-colors hover:text-ink dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-500 dark:hover:text-stone-100';

export function ImportExport({ userId }: Props) {
    const signedIn = userId !== null;
    const fileRef = useRef<HTMLInputElement>(null);
    const [status, setStatus] = useState<Status>(null);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
        () => () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        },
        [],
    );

    const flash = (ok: boolean, message: string) => {
        if (timerRef.current) clearTimeout(timerRef.current);
        setStatus({ ok, message });
        timerRef.current = setTimeout(() => setStatus(null), 3000);
    };

    const handleExport = async () => {
        try {
            // Prefer the account (source of truth); the local cache only holds days this browser has seen.
            let days: Record<string, DayEntry> | undefined;
            if (signedIn) {
                try {
                    const remote = await fetchAllDays();
                    days = Object.fromEntries(Object.entries(remote).map(([date, snap]) => [date, snap.entry]));
                } catch {
                    days = undefined;
                }
            }
            const fromAccount = days !== undefined;
            exportAll(days ?? (await allDays()));
            flash(true, fromAccount ? 'Exported' : 'Exported (this browser)');
        } catch {
            flash(false, 'Export failed');
        }
    };

    const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        // Reset so the same file can be re-imported after a fix.
        e.target.value = '';
        try {
            const { imported, skipped } = await importDays(file, userId);
            if (signedIn && imported.length > 0) {
                try {
                    const saved = await putDays(imported);
                    for (const entry of imported) {
                        await saveDay(entry, false, { version: saved[entry.date]?.updatedAt ?? null, owner: userId });
                    }
                } catch {
                    // The days stay dirty in this browser and are pushed on the next sync.
                }
            }
            const count = imported.length;
            flash(
                true,
                count === 0
                    ? `Nothing new — ${skipped} day${skipped !== 1 ? 's' : ''} already exist`
                    : `Imported ${count} day${count !== 1 ? 's' : ''}${skipped ? `, skipped ${skipped}` : ''}`,
            );
        } catch (err) {
            flash(false, err instanceof Error ? err.message : 'Import failed');
        }
    };

    return (
        <div className="flex items-center gap-1.5">
            <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFileChange} />

            <button type="button" title="Export all days to JSON" onClick={handleExport} className={PILL}>
                <ExportIcon />
            </button>

            <button
                type="button"
                title="Import days from JSON"
                onClick={() => fileRef.current?.click()}
                className={PILL}
            >
                <ImportIcon />
            </button>

            {status && (
                <span
                    className={`text-[11px] font-semibold ${status.ok ? 'text-brand' : 'text-ink dark:text-stone-200'}`}
                >
                    {status.message}
                </span>
            )}
        </div>
    );
}

function ExportIcon() {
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
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
    );
}

function ImportIcon() {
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
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
    );
}
