import '@blocknote/core/fonts/inter.css';
import '@blocknote/mantine/style.css';

import { BlockNoteView } from '@blocknote/mantine';
import { usePage } from '@inertiajs/react';
import { useCreateBlockNote } from '@blocknote/react';
import { useEffect, useRef, useState } from 'react';

import { clearDescriptionDraft, getDescriptionDraft, setDescriptionDraft } from '@/lib/today/drafts';
import { uploadFile } from '@/lib/today/sync';
import type { SharedProps } from '@/types/today';

/**
 * Jira-style rich description: a read view that renders the stored markdown as
 * formatted content, which turns into an editable BlockNote editor when focused.
 * Edits are committed only on an explicit Save (button or ⌘/Ctrl+Enter); Cancel
 * discards them.
 *
 * Uncommitted edits are parked as a per-item draft in localStorage, so they
 * survive closing the dialog or the whole page. When a draft exists the field
 * opens straight into edit mode with an "Unsaved draft" badge.
 *
 * The whole module — BlockNote and its ProseMirror deps — is lazy-loaded from
 * {@link ./CheckItemDialog}, so the planner view never pays for it.
 */

interface Props {
    /** Stored markdown. */
    value: string;
    /** Called with the new markdown when an edit is saved. */
    onChange: (markdown: string) => void;
    ariaLabel: string;
    /** Stable id (the check item id) used to key the draft in storage. */
    draftId: string;
}

/** How long to wait after the last keystroke before parking the draft. */
const DRAFT_DEBOUNCE_MS = 400;

export default function RichDescription(props: Props) {
    // A saved draft decides whether we open in edit mode, so it's fixed at creation time.
    const [initialDraft] = useState<string | null>(() => {
        const draft = getDescriptionDraft(props.draftId);
        return draft != null && draft.trimEnd() !== props.value.trimEnd() ? draft : null;
    });

    return <DescriptionEditor {...props} initialDraft={initialDraft} />;
}

/** Track the app's dark mode (the `dark` class on <html>) so BlockNote's chrome matches. */
function useIsDark(): boolean {
    const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const root = document.documentElement;
        const obs = new MutationObserver(() => setDark(root.classList.contains('dark')));
        obs.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, []);
    return dark;
}

function DescriptionEditor({
    value,
    onChange,
    ariaLabel,
    draftId,
    initialDraft,
}: Props & { initialDraft: string | null }) {
    // Images can be dropped or pasted into a description once signed in; guests have nowhere to put them.
    const signedIn = usePage<SharedProps>().props.auth.user !== null;
    const editor = useCreateBlockNote({ uploadFile: signedIn ? uploadFile : undefined });
    const [editing, setEditing] = useState(initialDraft != null);
    const [hasDraft, setHasDraft] = useState(initialDraft != null);
    const isDark = useIsDark();

    // The latest editor content as markdown, kept in sync on every keystroke so
    // we can park it without reading the (possibly tearing-down) editor view.
    const latestRef = useRef((initialDraft ?? value).trimEnd());

    // BlockNote also fires onChange when the editor flips to read-only (on Save),
    // so draft writes are gated on actually editing.
    const editingRef = useRef(editing);
    editingRef.current = editing;

    // Seed the editor from the draft (if resuming) or the stored value. Seeding
    // touches the ProseMirror view, which must be mounted first; BlockNoteView
    // mounts during its own effects, so seed now if it's up, else on mount.
    useEffect(() => {
        const seed = () => {
            const initial = initialDraft ?? value;
            const blocks = editor.tryParseMarkdownToBlocks(initial);
            if (blocks.length) editor.replaceBlocks(editor.document, blocks);
            if (editingRef.current) editor.focus();
        };
        if (editor.domElement) {
            seed();
            return;
        }
        return editor.onMount(seed);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- seed on (re)mount
    }, [editor]);

    useEffect(() => {
        if (editing && editor.domElement) editor.focus();
    }, [editing, editor]);

    const draftTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const writeDraft = (markdown: string) => {
        if (markdown === value.trimEnd()) {
            setHasDraft(false);
            clearDescriptionDraft(draftId);
        } else {
            setHasDraft(true);
            setDescriptionDraft(draftId, markdown);
        }
    };

    // Flush the pending draft on unmount so the last keystrokes survive closing the dialog.
    const flushRef = useRef<() => void>(() => {});
    flushRef.current = () => {
        clearTimeout(draftTimer.current);
        if (editing && latestRef.current !== value.trimEnd()) {
            setDescriptionDraft(draftId, latestRef.current);
        }
    };
    useEffect(() => () => flushRef.current(), []);

    const save = () => {
        clearTimeout(draftTimer.current);
        const markdown = latestRef.current;
        if (markdown !== value.trimEnd()) onChange(markdown);
        clearDescriptionDraft(draftId);
        setHasDraft(false);
        setEditing(false);
    };

    const cancel = () => {
        clearTimeout(draftTimer.current);
        if (editor.domElement) {
            const blocks = editor.tryParseMarkdownToBlocks(value);
            editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
        }
        latestRef.current = value.trimEnd();
        clearDescriptionDraft(draftId);
        setHasDraft(false);
        setEditing(false);
    };

    const empty = !editing && value.trim() === '';

    return (
        <div
            aria-label={ariaLabel}
            tabIndex={editing ? -1 : 0}
            onFocus={() => {
                if (!editing) setEditing(true);
            }}
            onClick={() => {
                if (!editing) setEditing(true);
            }}
            onKeyDown={(e) => {
                if (editing && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    save();
                }
            }}
            className={
                'today-rich-description mt-4 min-h-[12rem] w-full rounded-lg border text-[15px] leading-relaxed outline-none ' +
                (editing
                    ? 'border-brand/40 dark:border-brand/40'
                    : 'cursor-text border-stone-200 dark:border-stone-700') +
                ' bg-lilac/70 text-ink dark:bg-stone-900/40 dark:text-stone-200'
            }
        >
            {empty ? (
                <p className="px-3 py-3 text-stone-400 dark:text-stone-500">Add a description…</p>
            ) : (
                <BlockNoteView
                    editor={editor}
                    editable={editing}
                    theme={isDark ? 'dark' : 'light'}
                    onChange={() => {
                        if (!editingRef.current) return;
                        const markdown = editor.blocksToMarkdownLossy().trimEnd();
                        latestRef.current = markdown;
                        clearTimeout(draftTimer.current);
                        draftTimer.current = setTimeout(() => writeDraft(markdown), DRAFT_DEBOUNCE_MS);
                    }}
                />
            )}

            {editing && (
                <div className="flex items-center gap-2 border-t border-stone-200 px-3 py-2 dark:border-stone-700">
                    <button
                        type="button"
                        onClick={save}
                        className="rounded-md bg-brand px-3 py-1 text-[13px] font-bold text-white transition-colors hover:bg-brand/90 dark:text-stone-950"
                    >
                        Save
                    </button>
                    <button
                        type="button"
                        onClick={cancel}
                        className="rounded-md px-3 py-1 text-[13px] font-semibold text-stone-500 transition-colors hover:text-ink dark:text-stone-400 dark:hover:text-stone-100"
                    >
                        Cancel
                    </button>
                    {hasDraft ? (
                        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-semibold text-brand select-none">
                            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                            Unsaved draft
                        </span>
                    ) : (
                        <span className="ml-auto text-[11px] text-stone-400 select-none dark:text-stone-500">
                            ⌘/Ctrl+Enter to save
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
