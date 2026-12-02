/**
 * Per-item, uncommitted description drafts. While a description is being edited
 * the in-progress markdown is parked in localStorage keyed by the check item's
 * id, so it survives closing the dialog or the whole page. It's cleared the
 * moment the edit is committed (Save) or discarded (Cancel).
 */
const PREFIX = 'today:descDraft:';

export function getDescriptionDraft(id: string): string | null {
    try {
        return localStorage.getItem(PREFIX + id);
    } catch {
        return null;
    }
}

export function setDescriptionDraft(id: string, markdown: string): void {
    try {
        localStorage.setItem(PREFIX + id, markdown);
    } catch {
        /* storage unavailable */
    }
}

export function clearDescriptionDraft(id: string): void {
    try {
        localStorage.removeItem(PREFIX + id);
    } catch {
        /* storage unavailable */
    }
}
