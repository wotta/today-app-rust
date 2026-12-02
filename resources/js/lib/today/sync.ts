import { useSyncExternalStore } from 'react';

import type { DayEntry } from '@/types/today';

/** A day as the server returns it, with the moment it was last written (null when it doesn't exist). */
export interface DaySnapshot {
    entry: DayEntry;
    updatedAt: string | null;
}

/** The session cookie no longer identifies a user: the page should refresh its account state. */
export class SessionExpired extends Error {
    constructor() {
        super('Session expired');
        this.name = 'SessionExpired';
    }
}

/** The `web` middleware group sets this cookie on every response; sending it back passes CSRF checks. */
function xsrfToken(): string | null {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : null;
}

async function request(path: string, init: RequestInit = {}, accept: number[] = []): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('X-Requested-With', 'XMLHttpRequest');
    const token = xsrfToken();
    if (token) headers.set('X-XSRF-TOKEN', token);

    const res = await fetch(path, { ...init, headers, credentials: 'same-origin' });
    if (res.status === 401 || res.status === 419) throw new SessionExpired();
    if (!res.ok && !accept.includes(res.status))
        throw new Error(`${init.method ?? 'GET'} ${path} failed: ${res.status}`);
    return res;
}

export async function fetchDay(date: string): Promise<DaySnapshot> {
    const res = await request(`/days/${date}`);
    return (await res.json()) as DaySnapshot;
}

export interface DaysPage {
    /** The days written since the asked-for moment (all days without one), keyed by date. */
    days: Record<string, DaySnapshot>;
    /** Every date the account holds; only present when asked `since` a moment. */
    dates?: string[];
}

/** The account's days, or only those written at or after `since` (an `updatedAt` the server gave). */
export async function fetchDays(since?: string | null): Promise<DaysPage> {
    const query = since ? `?since=${encodeURIComponent(since)}` : '';
    const res = await request(`/days${query}`);
    return (await res.json()) as DaysPage;
}

/** Every stored day of the signed-in account, keyed by date. */
export async function fetchAllDays(): Promise<Record<string, DaySnapshot>> {
    return (await fetchDays()).days;
}

export type PutResult = { ok: true; snapshot: DaySnapshot } | { ok: false; current: DaySnapshot };

/**
 * Replace a day on the server. An empty day removes it. With `ifMatch` (the `updatedAt` this
 * browser last saw, or null for "no row"), a day another device changed in between is not
 * overwritten: the result carries the current day to merge instead.
 */
export async function putDay(
    entry: DayEntry,
    options: { ifMatch?: string | null; keepalive?: boolean } = {},
): Promise<PutResult> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.ifMatch !== undefined) headers['If-Match'] = options.ifMatch ?? 'null';

    const res = await request(
        `/days/${entry.date}`,
        { method: 'PUT', headers, body: JSON.stringify(entry), keepalive: options.keepalive },
        [409],
    );
    const body = (await res.json()) as DaySnapshot;
    return res.status === 409 ? { ok: false, current: body } : { ok: true, snapshot: body };
}

/** Save several days in one request, as an import does. */
export async function putDays(entries: DayEntry[]): Promise<Record<string, DaySnapshot>> {
    const res = await request('/days', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: entries }),
    });
    return ((await res.json()) as { days: Record<string, DaySnapshot> }).days;
}

/** Upload an image for a task description; resolves to the URL the markdown keeps. */
export async function uploadFile(file: File): Promise<string> {
    const body = new FormData();
    body.append('file', file);
    const res = await request('/uploads', { method: 'POST', body }, [422]);
    if (res.status === 422) {
        const { errors } = (await res.json()) as { errors?: Record<string, string[]> };
        throw new Error(errors?.file?.[0] ?? 'Only images up to 5 MB can be uploaded.');
    }
    return ((await res.json()) as { url: string }).url;
}

export interface RemoteChange {
    /** The day that changed, or null when one was deleted and the feed can't tell which. */
    date: string | null;
    updatedAt: string | null;
}

/**
 * Listen to the account's change feed (server-sent events). Each change another device makes
 * arrives as one event. The browser reconnects on its own after a dropped connection.
 */
export function subscribeChanges(onChange: (change: RemoteChange) => void, onOpen: () => void): () => void {
    if (typeof EventSource === 'undefined') return () => {};

    const source = new EventSource('/days/events', { withCredentials: true });
    source.addEventListener('open', onOpen);
    source.addEventListener('update', (event) => {
        const data = (event as MessageEvent<string>).data;
        if (data === '</stream>') return;
        try {
            onChange(JSON.parse(data) as RemoteChange);
        } catch {
            /* ignore malformed events */
        }
    });
    return () => source.close();
}

// --- Same-browser tabs: one tab's saved day shows up in the others at once ---

const CHANNEL = 'today:day-changed';

export function announceLocalChange(date: string): void {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ date });
    channel.close();
}

export function subscribeLocalChanges(onChange: (date: string) => void): () => void {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<{ date?: unknown }>) => {
        if (typeof event.data?.date === 'string') onChange(event.data.date);
    };
    return () => channel.close();
}

// --- Connectivity and save failures, shared by every component that shows sync state ---

export interface SyncState {
    /** Whether the account was reachable the last time we talked to it; null before the first attempt. */
    online: boolean | null;
    /** Why the last save didn't reach the account, until one does. */
    error: string | null;
}

let state: SyncState = { online: null, error: null };
const listeners = new Set<() => void>();

function setState(next: Partial<SyncState>): void {
    const merged = { ...state, ...next };
    if (merged.online === state.online && merged.error === state.error) return;
    state = merged;
    for (const listener of listeners) listener();
}

export function markOnline(value: boolean): void {
    setState(value ? { online: true } : { online: false });
}

export function markSaveFailed(message: string): void {
    setState({ error: message });
}

export function markSaved(): void {
    setState({ online: true, error: null });
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useSyncState(): SyncState {
    return useSyncExternalStore(
        subscribe,
        () => state,
        () => state,
    );
}

/** Whether the account was reachable the last time we talked to it; null before the first attempt. */
export function useOnline(): boolean | null {
    return useSyncState().online;
}

/** Test seam: forget connectivity state between tests. */
export function __resetSyncState(): void {
    state = { online: null, error: null };
}
