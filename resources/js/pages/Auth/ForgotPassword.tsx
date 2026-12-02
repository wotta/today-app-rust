import { Form, Link, usePage } from '@inertiajs/react';

import { AuthLayout, ERROR, FIELD, LABEL, STATUS, SUBMIT } from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/today';

export default function ForgotPassword() {
    const { status } = usePage<SharedProps>().props;

    return (
        <AuthLayout title="Forgot your password?" lead="We'll email you a link to choose a new one.">
            {typeof status === 'string' && (
                <p role="status" className={STATUS}>
                    {status}
                </p>
            )}

            <Form action="/forgot-password" method="post" className="mt-5">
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

                        <button type="submit" disabled={processing} className={SUBMIT}>
                            {processing ? 'Sending…' : 'Email me a reset link'}
                        </button>
                    </>
                )}
            </Form>

            <p className="mt-5 text-[13px] text-stone-500 dark:text-stone-400">
                Remembered it?{' '}
                <Link href="/login" className="font-semibold text-brand hover:underline">
                    Log in
                </Link>
            </p>
        </AuthLayout>
    );
}
