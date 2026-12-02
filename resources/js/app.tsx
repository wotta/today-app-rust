import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';

import { applyTheme, getInitialTheme } from '@/lib/today/theme';

// Apply the saved/system theme before first paint to avoid a flash.
if (typeof document !== 'undefined') {
    applyTheme(getInitialTheme());
}

void createInertiaApp({
    serverHead: true,
    title: (title) => (!title || title === 'Today' ? 'Today' : `${title} · Today`),
    progress: {
        color: '#E11486',
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
