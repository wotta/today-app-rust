import { Form, Link } from '@inertiajs/react';

import { AuthLayout, ERROR, FIELD, LABEL, SUBMIT } from '@/layouts/AuthLayout';

export default function Register() {
    return (
        <AuthLayout title="Create an account" lead="The days already in this browser come along.">
            <Form action="/register" method="post" className="mt-5">
                {({ errors, processing }) => (
                    <>
                        <label className={LABEL}>
                            Name
                            <input name="name" type="text" autoComplete="name" required autoFocus className={FIELD} />
                        </label>
                        {errors.name && <p className={ERROR}>{errors.name}</p>}

                        <label className={LABEL + ' mt-4'}>
                            Email
                            <input name="email" type="email" autoComplete="email" required className={FIELD} />
                        </label>
                        {errors.email && <p className={ERROR}>{errors.email}</p>}

                        <label className={LABEL + ' mt-4'}>
                            Password
                            <input
                                name="password"
                                type="password"
                                autoComplete="new-password"
                                required
                                minLength={8}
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
                            {processing ? 'Creating…' : 'Create account'}
                        </button>
                    </>
                )}
            </Form>

            <p className="mt-5 text-[13px] text-stone-500 dark:text-stone-400">
                Already have one?{' '}
                <Link href="/login" className="font-semibold text-brand hover:underline">
                    Log in
                </Link>
            </p>
        </AuthLayout>
    );
}
