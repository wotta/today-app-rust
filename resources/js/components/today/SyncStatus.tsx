import { useSyncState } from '@/lib/today/sync';

interface Props {
    /** Whether a signed-in account is the destination for saves. */
    signedIn: boolean;
    /** Show only the dot (narrow screens); the label stays available as a tooltip. */
    compact?: boolean;
}

type State = 'local' | 'syncing' | 'synced' | 'offline' | 'failed';

/** Where edits end up: this browser only, the account, or waiting to reach it (and why). */
export function SyncStatus({ signedIn, compact = false }: Props) {
    const { online, error } = useSyncState();
    const state: State = !signedIn
        ? 'local'
        : error !== null
          ? 'failed'
          : online === null
            ? 'syncing'
            : online
              ? 'synced'
              : 'offline';

    const text: Record<State, string> = {
        local: 'Saved in this browser',
        syncing: 'Syncing…',
        synced: 'Synced',
        offline: 'Offline',
        failed: 'Not synced',
    };
    const title: Record<State, string> = {
        local: 'Your days stay in this browser. Sign in to keep them on your account and see them on other devices.',
        syncing: 'Checking your account…',
        synced: 'Connected to your account — changes reach your other devices.',
        offline: 'Your account is unreachable — edits are saved here and sync when it is back.',
        failed: `Saved in this browser, not yet on your account: ${error ?? ''} Retrying automatically.`,
    };
    const dot: Record<State, string> = {
        local: 'border border-stone-400 dark:border-stone-500',
        syncing: 'border border-brand',
        synced: 'bg-brand',
        offline: 'bg-ink dark:bg-stone-300',
        failed: 'bg-ink ring-2 ring-brand dark:bg-stone-300',
    };

    return (
        <div
            role="status"
            aria-label={text[state]}
            className="flex items-center gap-1.5 rounded-full border border-stone-200 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-stone-500 shadow-sm backdrop-blur dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-400"
            title={title[state]}
        >
            <span className={'h-2 w-2 shrink-0 rounded-full ' + dot[state]} />
            <span className={compact ? 'sr-only sm:not-sr-only' : ''}>{text[state]}</span>
        </div>
    );
}
