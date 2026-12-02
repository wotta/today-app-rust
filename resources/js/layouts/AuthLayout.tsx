import { Head, Link } from '@inertiajs/react';
import type { ReactNode } from 'react';

interface Props {
    title: string;
    lead: string;
    children: ReactNode;
}

/** The notebook-page card the sign-in and registration forms sit on. */
export function AuthLayout({ title, lead, children }: Props) {
    return (
        <div className="flex min-h-full items-center justify-center px-4 py-10">
            <Head title={title} />
            <main className="w-full max-w-sm rounded-sm border border-stone-200 bg-paper px-8 py-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] dark:border-stone-700 dark:bg-stone-900 dark:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_12px_32px_-12px_rgba(0,0,0,0.6)]">
                <Link
                    href="/"
                    className="text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase hover:text-brand dark:text-stone-500"
                >
                    ← Today
                </Link>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink dark:text-stone-100">{title}</h1>
                <p className="mt-1 text-[15px] text-stone-500 dark:text-stone-400">{lead}</p>
                <div className="mt-3 border-b-2 border-stone-300 dark:border-stone-700" />
                {children}
            </main>
        </div>
    );
}

export const FIELD =
    'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-[15px] text-ink outline-none transition-colors focus:border-brand dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100';
export const LABEL = 'block text-[13px] font-semibold text-ink dark:text-stone-200';
export const ERROR = 'mt-1 text-[13px] font-semibold text-brand';
export const SUBMIT =
    'mt-6 w-full rounded-lg bg-brand px-4 py-2 text-[15px] font-bold text-white transition-colors hover:bg-brand/90 disabled:opacity-60 dark:text-stone-950';
export const STATUS = 'mt-4 rounded-lg bg-sky px-3 py-2 text-[13px] font-semibold text-ink';
