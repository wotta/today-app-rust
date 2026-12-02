import { Form, Link } from '@inertiajs/react';

import { AuthLayout, ERROR, FIELD, LABEL, SUBMIT } from '@/layouts/AuthLayout';

interface Props {
    token: string;
    email: string;
    /** False when the link has expired or was already used. */
    valid: boolean;
}

export default function ResetPassword({ token, email, valid }: Props) {
    if (!valid) {
        return (
            <AuthLayout title="This link has expired" lead="Reset links work once, for 60 minutes.">
                <Link href="/forgot-password" className={SUBMIT + ' block text-center'}>
                    Send a new link
                </Link>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout
            title="Choose a new password"
            lead="You'll be signed in on this device; other devices are signed out."
        >
            <Form action="/reset-password" method="post" className="mt-5">
                {({ errors, processing }) => (
                    <>
                        <input type="hidden" name="token" value={token} />

                        <label className={LABEL}>
                            Email
                            <input
                                name="email"
                                type="email"
                                autoComplete="username"
                                readOnly
                                value={email}
                                className={FIELD + ' bg-lilac/60 dark:bg-stone-800'}
                            />
                        </label>
                        {errors.email && <p className={ERROR}>{errors.email}</p>}

                        <label className={LABEL + ' mt-4'}>
                            New password
                            <input
                                name="password"
                                type="password"
                                autoComplete="new-password"
                                required
                                minLength={8}
                                autoFocus
                                className={FIELD}
                            />
                        </label>
                        {errors.password && <p className={ERROR}>{errors.password}</p>}

                        <label className={LABEL + ' mt-4'}>
                            Confirm password
                            <input
                                name="password_confirmation"
                                type="password"
                                autoComplete="new-password"
                                required
                                className={FIELD}
                            />
                        </label>

                        <button type="submit" disabled={processing} className={SUBMIT}>
                            {processing ? 'Saving…' : 'Save password'}
                        </button>
                    </>
                )}
            </Form>
        </AuthLayout>
    );
}
