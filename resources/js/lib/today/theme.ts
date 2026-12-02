import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'today:theme';

/** The OS-level preference, used as the default until the user picks explicitly. */
export function systemTheme(): Theme {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Stored choice if present, otherwise the system preference. */
export function getInitialTheme(): Theme {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'light' || stored === 'dark') return stored;
    } catch {
        /* storage unavailable */
    }
    return systemTheme();
}

/** Toggle the `dark` class and native color-scheme on <html>. */
export function applyTheme(theme: Theme): void {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
}

export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(() => (typeof window === 'undefined' ? 'light' : getInitialTheme()));

    useEffect(() => {
        applyTheme(theme);
    }, [theme]);

    const setTheme = useCallback((next: Theme) => {
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            /* storage unavailable */
        }
        setThemeState(next);
    }, []);

    return { theme, setTheme };
}
