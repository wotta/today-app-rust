import { Link } from '@inertiajs/react';

import type { AuthUser } from '@/types/today';

interface Props {
    user: AuthUser | null;
}

const PILL =
    'rounded-full border border-stone-200 bg-white/80 px-2.5 py-1 text-[11px] font-semibold shadow-sm backdrop-blur transition-colors dark:border-stone-700 dark:bg-stone-800/80';

/** Log in / register for guests; the account name (to the profile) and log out once signed in. */
export function AccountMenu({ user }: Props) {
    if (!user) {
        return (
            <div className="flex items-center gap-1.5">
                <Link href="/login" className={PILL + ' text-stone-500 hover:text-brand dark:text-stone-400'}>
                    Log in
                </Link>
                <Link
                    href="/register"
                    className={PILL + ' bg-brand! text-white hover:bg-brand/90! dark:text-stone-950'}
                >
                    Register
                </Link>
            </div>
        );
    }

    return (
        <div className={PILL + ' flex items-center gap-2 text-stone-500 dark:text-stone-400'}>
            <Link
                href="/profile"
                className="max-w-40 truncate text-ink hover:text-brand dark:text-stone-200"
                title={`${user.email} — account settings`}
            >
                {user.name}
            </Link>
            <Link href="/logout" method="post" as="button" className="hover:text-brand">
                Log out
            </Link>
        </div>
    );
}
