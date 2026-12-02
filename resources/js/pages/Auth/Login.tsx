import { Form, Link, usePage } from '@inertiajs/react';

import { AuthLayout, ERROR, FIELD, LABEL, STATUS, SUBMIT } from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/today';

export default function Login() {
    const { status } = usePage<SharedProps>().props;

    return (
        <AuthLayout title="Log in" lead="Pick up your days on any device.">
            {typeof status === 'string' && (
                <p role="status" className={STATUS}>
                    {status}
                </p>
            )}

            <Form action="/login" method="post" className="mt-5">
                {({ errors, processing }) => (
                    <>
                        <label className={LABEL}>
                            Email
                            <input
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                                autoFocus
                                className={FIELD}
                            />
                        </label>
                        {errors.email && <p className={ERROR}>{errors.email}</p>}

                        <label className={LABEL + ' mt-4'}>
                            Password
                            <input
                                name="password"
                                type="password"
                                autoComplete="current-password"
                                required
                                className={FIELD}
                            />
                        </label>
                        {errors.password && <p className={ERROR}>{errors.password}</p>}

                        <label className="mt-4 flex items-center gap-2 text-[13px] text-ink dark:text-stone-200">
                            <input name="remember" type="checkbox" className="accent-brand" />
                            Keep me signed in
                        </label>

                        <button type="submit" disabled={processing} className={SUBMIT}>
                            {processing ? 'Logging in…' : 'Log in'}
                        </button>
                    </>
                )}
            </Form>

            <p className="mt-5 text-[13px] text-stone-500 dark:text-stone-400">
                <Link href="/forgot-password" className="font-semibold text-brand hover:underline">
                    Forgot your password?
                </Link>
            </p>
            <p className="mt-2 text-[13px] text-stone-500 dark:text-stone-400">
                New here?{' '}
                <Link href="/register" className="font-semibold text-brand hover:underline">
                    Create an account
                </Link>
            </p>
        </AuthLayout>
    );
}
