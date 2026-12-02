import { Form, Head, Link, router, usePage } from '@inertiajs/react';
import { type ReactNode, useState } from 'react';

import { ERROR, FIELD, LABEL, STATUS } from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/today';

interface ApiToken {
    id: number;
    name: string;
    last_used_at: string | null;
    created_at: string;
}

interface Props {
    tokens: ApiToken[];
    mcpUrl: string;
}

const BUTTON =
    'rounded-lg bg-brand px-4 py-2 text-[13px] font-bold text-white transition-colors hover:bg-brand/90 disabled:opacity-60 dark:text-stone-950';
const QUIET_BUTTON =
    'rounded-lg border border-stone-300 px-4 py-2 text-[13px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand disabled:opacity-60 dark:border-stone-600 dark:text-stone-200';

export default function Edit({ tokens, mcpUrl }: Props) {
    const page = usePage<SharedProps>();
    const { auth, status } = page.props;
    const user = auth.user!;
    const newToken = typeof page.flash?.token === 'string' ? page.flash.token : null;

    return (
        <div className="flex min-h-full justify-center px-3 py-8 sm:px-4 sm:py-10">
            <Head title="Account" />
            <main className="w-full max-w-xl">
                <Link
                    href="/"
                    className="text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase hover:text-brand dark:text-stone-500"
                >
                    ← Today
                </Link>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink dark:text-stone-100">Account</h1>
                {typeof status === 'string' && (
                    <p role="status" className={STATUS}>
                        {status}
                    </p>
                )}

                <Section title="Profile" tint="bg-blush">
                    <Form action="/profile" method="put" options={{ preserveScroll: true }}>
                        {({ errors, processing }) => (
                            <>
                                <label className={LABEL}>
                                    Name
                                    <input
                                        name="name"
                                        defaultValue={user.name}
                                        required
                                        autoComplete="name"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.name && <p className={ERROR}>{errors.name}</p>}
                                <label className={LABEL + ' mt-4'}>
                                    Email
                                    <input
                                        name="email"
                                        type="email"
                                        defaultValue={user.email}
                                        required
                                        autoComplete="email"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.email && <p className={ERROR}>{errors.email}</p>}
                                <p className="mt-1 text-[12px] text-stone-500 dark:text-stone-400">
                                    {user.verified ? 'Confirmed.' : 'Not confirmed yet.'} A new address needs confirming
                                    again.
                                </p>
                                <button type="submit" disabled={processing} className={BUTTON + ' mt-4'}>
                                    Save profile
                                </button>
                            </>
                        )}
                    </Form>
                </Section>

                <Section title="Password" tint="bg-cream">
                    <Form action="/profile/password" method="put" resetOnSuccess options={{ preserveScroll: true }}>
                        {({ errors, processing }) => (
                            <>
                                <label className={LABEL}>
                                    Current password
                                    <input
                                        name="current_password"
                                        type="password"
                                        required
                                        autoComplete="current-password"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.current_password && <p className={ERROR}>{errors.current_password}</p>}
                                <label className={LABEL + ' mt-4'}>
                                    New password
                                    <input
                                        name="password"
                                        type="password"
                                        required
                                        minLength={8}
                                        autoComplete="new-password"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.password && <p className={ERROR}>{errors.password}</p>}
                                <label className={LABEL + ' mt-4'}>
                                    Confirm new password
                                    <input
                                        name="password_confirmation"
                                        type="password"
                                        required
                                        autoComplete="new-password"
                                        className={FIELD}
                                    />
                                </label>
                                <p className="mt-1 text-[12px] text-stone-500 dark:text-stone-400">
                                    Your other devices are signed out; this one stays in.
                                </p>
                                <button type="submit" disabled={processing} className={BUTTON + ' mt-4'}>
                                    Change password
                                </button>
                            </>
                        )}
                    </Form>
                </Section>

                <Section title="Connect an AI tool" tint="bg-sky">
                    <p className="text-[13px] text-ink dark:text-stone-300">
                        Let Claude Code, Cursor or another MCP client read and edit your planner. Make a token per tool;
                        revoke it here when you stop using it.
                    </p>
                    {newToken && <TokenReveal token={newToken} mcpUrl={mcpUrl} />}
                    <Form
                        action="/api-tokens"
                        method="post"
                        resetOnSuccess
                        options={{ preserveScroll: true }}
                        className="mt-4"
                    >
                        {({ errors, processing }) => (
                            <div className="flex flex-wrap items-end gap-2">
                                <label className={LABEL + ' min-w-48 flex-1'}>
                                    Token name
                                    <input
                                        name="name"
                                        required
                                        placeholder="Claude Code on my laptop"
                                        className={FIELD}
                                    />
                                </label>
                                <button type="submit" disabled={processing} className={BUTTON}>
                                    Make token
                                </button>
                                {errors.name && <p className={ERROR + ' w-full'}>{errors.name}</p>}
                            </div>
                        )}
                    </Form>
                    {tokens.length > 0 && (
                        <ul className="mt-4 divide-y divide-stone-200 border-y border-stone-200 dark:divide-stone-700 dark:border-stone-700">
                            {tokens.map((token) => (
                                <li key={token.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                                    <span>
                                        <span className="font-semibold text-ink dark:text-stone-100">{token.name}</span>
                                        <span className="block text-[12px] text-stone-500 dark:text-stone-400">
                                            {token.last_used_at
                                                ? `Last used ${new Date(token.last_used_at).toLocaleString()}`
                                                : 'Never used'}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            router.delete(`/api-tokens/${token.id}`, { preserveScroll: true })
                                        }
                                        className="font-semibold text-stone-500 hover:text-brand dark:text-stone-400"
                                    >
                                        Revoke
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Section>

                <Section title="Devices" tint="bg-lilac">
                    <Form action="/profile/sessions" method="delete" resetOnSuccess options={{ preserveScroll: true }}>
                        {({ errors, processing }) => (
                            <>
                                <p className="text-[13px] text-ink dark:text-stone-300">
                                    Sign out every other browser that is logged in to this account.
                                </p>
                                <label className={LABEL + ' mt-3'}>
                                    Password
                                    <input
                                        name="password"
                                        type="password"
                                        required
                                        autoComplete="current-password"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.password && <p className={ERROR}>{errors.password}</p>}
                                <button type="submit" disabled={processing} className={QUIET_BUTTON + ' mt-4'}>
                                    Sign out other devices
                                </button>
                            </>
                        )}
                    </Form>
                </Section>

                <Section title="Delete account" tint="bg-blush">
                    <Form
                        action="/profile"
                        method="delete"
                        onBefore={() =>
                            window.confirm('Delete your account and every day on it? This cannot be undone.')
                        }
                    >
                        {({ errors, processing }) => (
                            <>
                                <p className="text-[13px] text-ink dark:text-stone-300">
                                    Removes the account and its days from the server. This browser keeps its own copy;
                                    export first if you want a file.
                                </p>
                                <label className={LABEL + ' mt-3'}>
                                    Password
                                    <input
                                        name="password"
                                        type="password"
                                        required
                                        autoComplete="current-password"
                                        className={FIELD}
                                    />
                                </label>
                                {errors.password && <p className={ERROR}>{errors.password}</p>}
                                <button type="submit" disabled={processing} className={QUIET_BUTTON + ' mt-4'}>
                                    Delete my account
                                </button>
                            </>
                        )}
                    </Form>
                </Section>
            </main>
        </div>
    );
}

function Section({ title, tint, children }: { title: string; tint: string; children: ReactNode }) {
    return (
        <section className="mt-6 overflow-hidden rounded-lg border border-stone-200 bg-paper dark:border-stone-700 dark:bg-stone-900">
            <h2 className={tint + ' px-5 py-2 text-[13px] font-bold text-ink dark:bg-stone-800 dark:text-stone-100'}>
                {title}
            </h2>
            <div className="px-5 py-4">{children}</div>
        </section>
    );
}

/** The new token, shown once, with ready-to-paste setup for common MCP clients. */
function TokenReveal({ token, mcpUrl }: { token: string; mcpUrl: string }) {
    const claudeCode = `claude mcp add --transport http today ${mcpUrl} --header "Authorization: Bearer ${token}"`;
    const json = JSON.stringify(
        { mcpServers: { today: { url: mcpUrl, headers: { Authorization: `Bearer ${token}` } } } },
        null,
        2,
    );

    return (
        <div className="mt-4 rounded-lg border border-brand/40 bg-white p-3 dark:bg-stone-950">
            <p className="text-[13px] font-semibold text-ink dark:text-stone-100">
                Copy this token now — it is not shown again.
            </p>
            <CopyBlock label="Token" text={token} />
            <CopyBlock label="Claude Code (terminal)" text={claudeCode} />
            <CopyBlock label="Cursor and other clients (mcp.json)" text={json} />
        </div>
    );
}

function CopyBlock({ label, text }: { label: string; text: string }) {
    const [copied, setCopied] = useState(false);

    return (
        <div className="mt-3">
            <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-stone-500 dark:text-stone-400">{label}</span>
                <button
                    type="button"
                    onClick={() => {
                        void navigator.clipboard?.writeText(text);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                    }}
                    className="text-[12px] font-semibold text-brand hover:underline"
                >
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre className="mt-1 overflow-x-auto rounded bg-lilac px-2 py-1.5 text-[12px] whitespace-pre-wrap break-all text-ink dark:bg-stone-800 dark:text-stone-200">
                {text}
            </pre>
        </div>
    );
}
