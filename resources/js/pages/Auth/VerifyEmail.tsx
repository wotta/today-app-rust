import { Form, usePage } from '@inertiajs/react';

import { AuthLayout, STATUS, SUBMIT } from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/today';

interface Props {
    email: string;
}

export default function VerifyEmail({ email }: Props) {
    const { status } = usePage<SharedProps>().props;

    return (
        <AuthLayout
            title="Confirm your email"
            lead={`We sent a link to ${email}. Your days sync either way; a confirmed address lets you reset your password.`}
        >
            {typeof status === 'string' && (
                <p role="status" className={STATUS}>
                    {status}
                </p>
            )}

            <Form action="/verify-email" method="post" className="mt-2">
                {({ processing }) => (
                    <button type="submit" disabled={processing} className={SUBMIT}>
                        {processing ? 'Sending…' : 'Send the link again'}
                    </button>
                )}
            </Form>
        </AuthLayout>
    );
}
