import { Head, Link, usePage } from '@inertiajs/react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';

import { AccountMenu } from '@/components/today/AccountMenu';
import { Agenda } from '@/components/today/Agenda';
import { Checklist } from '@/components/today/Checklist';
import { DateHeader } from '@/components/today/DateHeader';
import { ImportExport } from '@/components/today/ImportExport';
import { SettingsMenu } from '@/components/today/SettingsMenu';
import { SyncStatus } from '@/components/today/SyncStatus';
import { ThemeToggle } from '@/components/today/ThemeToggle';
import { todayKey } from '@/lib/today/date';
import { noteHash, usePlannerDate, useRoute } from '@/lib/today/route';
import { useAgendaSlotMinutes } from '@/lib/today/settings';
import { useTheme } from '@/lib/today/theme';
import { useAccountSync } from '@/lib/today/useAccountSync';
import { useDateShortcuts } from '@/lib/today/useDateShortcuts';
import { useDay } from '@/lib/today/useDay';
import { useReminders } from '@/lib/today/useReminders';
import { AGENDA_END_HOUR, AGENDA_START_HOUR, type SharedProps } from '@/types/today';

// The note page pulls in CodeMirror (much of the bundle's weight); load it on
// demand so opening the planner only parses the planner view.
const NotePage = lazy(() => import('@/components/today/NotePage').then((m) => ({ default: m.NotePage })));

/** The "now" agenda hour for today, mapping 0–2am into the 24–26 range; null if out of range. */
function currentAgendaHour(date: string): number | null {
    if (date !== todayKey()) return null;
    const h = new Date().getHours();
    const mapped = h <= AGENDA_END_HOUR - 24 ? h + 24 : h;
    return mapped >= AGENDA_START_HOUR && mapped <= AGENDA_END_HOUR ? mapped : null;
}

const PUSHED_NOTICE_MS = 5000;

export default function Today() {
    const { auth, status } = usePage<SharedProps>().props;
    const user = auth.user;
    const userId = user?.id ?? null;

    const route = useRoute();
    const [date, setDate] = usePlannerDate(route, todayKey);
    const { entry, update } = useDay(date, userId);
    const { pushed } = useAccountSync(userId);
    const { theme, setTheme } = useTheme();
    const [slotMinutes, setSlotMinutes] = useAgendaSlotMinutes();
    const reminders = useReminders();
    useDateShortcuts(setDate);

    // Tell the user once when days made in this browser were carried onto the account.
    const [notice, setNotice] = useState<string | null>(null);
    useEffect(() => {
        if (!pushed) return;
        setNotice(`Moved ${pushed} day${pushed !== 1 ? 's' : ''} from this browser to your account`);
    }, [pushed]);
    useEffect(() => {
        if (typeof status === 'string') setNotice(status);
    }, [status]);
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(null), PUSHED_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    const [toolsOpen, setToolsOpen] = useState(false);

    // Restore the planner's scroll position when coming back from a note page.
    const plannerScroll = useRef(0);
    const prevView = useRef(route.view);
    useEffect(() => {
        if (prevView.current === route.view) return;
        if (route.view === 'note') {
            plannerScroll.current = window.scrollY;
            window.scrollTo(0, 0);
        } else {
            window.scrollTo(0, plannerScroll.current);
        }
        prevView.current = route.view;
    }, [route.view]);

    if (route.view === 'note') {
        return (
            <div key={`note-${route.date}-${route.hour ?? 'day'}`} className="page-turn min-h-full">
                <Head title="Notes" />
                <Suspense fallback={null}>
                    <NotePage date={route.date} hour={route.hour} userId={userId} />
                </Suspense>
                <ThemeToggle theme={theme} setTheme={setTheme} />
            </div>
        );
    }

    return (
        <div key="planner" className="page-turn flex min-h-full flex-col items-center px-3 pt-6 pb-24 sm:px-4 sm:pt-10">
            {user && !user.verified && (
                <p className="mb-3 w-full max-w-xl rounded-lg bg-sky px-3 py-2 text-[13px] text-ink">
                    Confirm <span className="font-semibold">{user.email}</span> so you can reset your password if you
                    forget it.{' '}
                    <Link href="/verify-email" className="font-semibold text-brand hover:underline">
                        Resend the link
                    </Link>
                </p>
            )}
            <main className="relative w-full max-w-xl rounded-sm border border-stone-200 bg-paper px-4 pt-6 pb-16 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] sm:px-8 sm:pt-8 sm:pb-20 dark:border-stone-700 dark:bg-stone-900 dark:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_12px_32px_-12px_rgba(0,0,0,0.6)]">
                <button
                    type="button"
                    aria-label={`Open notes for ${date}`}
                    title="Open the day's notes page"
                    onClick={() => {
                        window.location.hash = noteHash(date);
                    }}
                    className={
                        'absolute top-2.5 right-2.5 rounded-full px-2 py-1 text-[13px] transition-colors ' +
                        ((entry.note ?? '').trim() !== ''
                            ? 'text-brand hover:text-brand/80'
                            : 'text-stone-300 hover:text-ink dark:text-stone-600 dark:hover:text-stone-300')
                    }
                >
                    ✎
                </button>
                <DateHeader date={date} onDateChange={setDate} />
                <Checklist items={entry.checkItems} update={update} />
                <div className="mt-8">
                    <Agenda
                        date={date}
                        agenda={entry.agenda}
                        checkItems={entry.checkItems}
                        slotNotes={entry.slotNotes}
                        update={update}
                        currentHour={currentAgendaHour(date)}
                        slotMinutes={slotMinutes}
                    />
                </div>
            </main>

            <div className="fixed bottom-4 left-4 z-10 flex max-w-[calc(100vw-7rem)] flex-wrap items-center gap-2">
                <SyncStatus signedIn={userId !== null} compact={!toolsOpen} />
                <button
                    type="button"
                    aria-expanded={toolsOpen}
                    aria-label={toolsOpen ? 'Hide tools' : 'Show tools'}
                    onClick={() => setToolsOpen((open) => !open)}
                    className="rounded-full border border-stone-200 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-stone-500 shadow-sm backdrop-blur sm:hidden dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-400"
                >
                    {toolsOpen ? '✕' : '⋯'}
                </button>
                <div className={(toolsOpen ? 'flex' : 'hidden') + ' flex-wrap items-center gap-2 sm:flex'}>
                    <AccountMenu user={user} />
                    <ImportExport userId={userId} />
                    <SettingsMenu
                        slotMinutes={slotMinutes}
                        onSlotMinutesChange={setSlotMinutes}
                        reminders={reminders}
                    />
                </div>
                {notice !== null && (
                    <span role="status" className="w-full text-[11px] font-semibold text-brand sm:w-auto">
                        {notice}
                    </span>
                )}
            </div>
            <ThemeToggle theme={theme} setTheme={setTheme} />
        </div>
    );
}
