import { Head, Link } from '@inertiajs/react';

interface Props {
    error: {
        status: number;
        message: string;
    };
}

export default function Error({ error }: Props) {
    return (
        <div className="flex min-h-full items-center justify-center px-6">
            <Head title={`${error.status}`} />
            <main className="flex items-center gap-4 text-ink dark:text-stone-200">
                <span className="border-r border-stone-300 pr-4 text-2xl font-extrabold dark:border-stone-700">
                    {error.status}
                </span>
                <div>
                    <p className="text-[15px]">{error.message}</p>
                    <Link href="/" className="text-[13px] font-semibold text-brand hover:underline">
                        Back to today
                    </Link>
                </div>
            </main>
        </div>
    );
}
