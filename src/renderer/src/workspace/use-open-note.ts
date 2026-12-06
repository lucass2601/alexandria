import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteFolderChange, NotePath, NoteSaving, NoteVersion } from '../../../shared/api';

/** How long after the reader's last input the note is saved. */
const savingDelayMilliseconds = 1000;

/** What the editor shows. */
export type EditorContent =
  /** A note as it is in its file. `version` is the file's. */
  | { status: 'saved'; path: NotePath; content: string; version: NoteVersion }
  /** A note with input not saved yet; saved about a second after the last input. */
  | { status: 'unsaved'; path: NotePath; content: string; version: NoteVersion }
  /**
   * The note was changed outside Alexandria while the reader had unsaved input. Nothing is saved
   * until the reader chooses a version. `fileContent` and `version` are the file's.
   */
  | {
      status: 'conflict';
      path: NotePath;
      content: string;
      version: NoteVersion;
      fileContent: string;
    }
  /**
   * The note was deleted or moved outside Alexandria while the reader had unsaved input. The
   * input stays visible until another note opens, but it is never saved: Alexandria does not
   * create the note again.
   */
  | { status: 'removed'; content: string };

/** What the editor can do with the open note. */
export interface OpenNoteControls {
  /** What the editor shows; `undefined` while no note is open. */
  content: EditorContent | undefined;
  /** Saves the open note first, then opens another one and remembers it as the last open note. */
  open: (path: NotePath) => Promise<void>;
  /** The reader changed the content; it is saved about a second after the last change. */
  edit: (content: string) => void;
  /** Resolves a conflict: the editor shows the note as it is in the file. */
  loadFileVersion: () => void;
  /** Resolves a conflict: the reader's own version overwrites the file. */
  keepOwnVersion: () => void;
}

/**
 * The note open in the editor of a book. The reader never has to save: what they type is saved
 * about a second after the last input, and at once when they open another note, leave the
 * reading view or close the app. A change made outside Alexandria shows at once, and is never
 * overwritten silently.
 */
export function useOpenNote(bookId: string, onFailure: (error: unknown) => void): OpenNoteControls {
  const [shown, setShown] = useState<EditorContent>();
  // The same as `shown`, but kept outside of React state, so that saving on leaving or closing
  // sees the latest input.
  const current = useRef<EditorContent>(undefined);
  const savingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // One save after the other, so that an older content never overwrites a newer one.
  const saving = useRef(Promise.resolve());

  const show = useCallback((next: EditorContent | undefined) => {
    current.current = next;
    setShown(next);
  }, []);

  const saveNow = useCallback((): Promise<void> => {
    clearTimeout(savingTimer.current);
    saving.current = saving.current
      .then(async () => {
        const toSave = current.current;
        if (toSave?.status !== 'unsaved') return;
        const { path, content, version } = toSave;
        const result = await window.alexandria.saveNote(bookId, path, content, version);
        show(afterSaving(current.current, path, content, result));
      })
      .catch((error: unknown) => {
        // The note stays unsaved: tried again with the next input, or when leaving.
        onFailure(error);
      });
    return saving.current;
  }, [bookId, onFailure, show]);

  const open = useCallback(
    async (path: NotePath) => {
      await saveNow();
      try {
        const opening = await window.alexandria.openNote(bookId, path);
        show(
          opening.status === 'opened'
            ? { status: 'saved', path, content: opening.content, version: opening.version }
            : undefined,
        );
      } catch (error) {
        onFailure(error);
      }
    },
    [bookId, saveNow, onFailure, show],
  );

  const edit = useCallback(
    (content: string) => {
      const now = current.current;
      if (now?.status !== 'saved' && now?.status !== 'unsaved') return;
      show({ ...now, status: 'unsaved', content });
      clearTimeout(savingTimer.current);
      savingTimer.current = setTimeout(() => void saveNow(), savingDelayMilliseconds);
    },
    [saveNow, show],
  );

  const loadFileVersion = useCallback(() => {
    const now = current.current;
    if (now?.status !== 'conflict') return;
    show({ status: 'saved', path: now.path, content: now.fileContent, version: now.version });
  }, [show]);

  const keepOwnVersion = useCallback(() => {
    const now = current.current;
    if (now?.status !== 'conflict') return;
    // Saved naming the file's version: overwrites exactly the change the reader has seen.
    show({ status: 'unsaved', path: now.path, content: now.content, version: now.version });
    void saveNow();
  }, [saveNow, show]);

  useEffect(
    () =>
      window.alexandria.onNoteFolderChange((change) => {
        if (change.bookId !== bookId) return;
        const now = current.current;
        const next = afterOutsideChange(now, change);
        if (next !== now) show(next);
      }),
    [bookId, show],
  );

  // Nothing the reader typed gets lost: saved at once when the app closes or the view goes.
  useEffect(() => {
    const unregister = window.alexandria.beforeClose(saveNow);
    return () => {
      unregister();
      void saveNow();
    };
  }, [saveNow]);

  return { content: shown, open, edit, loadFileVersion, keepOwnVersion };
}

/** What the editor shows after saving `savedContent` of the note at `path`. */
function afterSaving(
  now: EditorContent | undefined,
  path: NotePath,
  savedContent: string,
  saving: NoteSaving,
): EditorContent | undefined {
  // Another note opened, or the note went, while saving.
  if (now === undefined || now.status === 'removed' || now.path !== path) return now;
  switch (saving.status) {
    case 'saved':
      // In conflict, the change outside came after this save and stays to be decided.
      if (now.status !== 'unsaved') return now;
      return {
        ...now,
        status: now.content === savedContent ? 'saved' : 'unsaved',
        version: saving.version,
      };
    case 'conflict':
      return { ...now, status: 'conflict', version: saving.version, fileContent: saving.content };
    case 'notFound':
      return leftOver(now);
  }
}

/** What the editor shows after a change in the note folder made outside Alexandria. */
function afterOutsideChange(
  now: EditorContent | undefined,
  change: NoteFolderChange,
): EditorContent | undefined {
  if (change.kind === 'noteTreeChanged') return now;
  if (now === undefined || now.status === 'removed' || now.path !== change.note) return now;
  if (change.kind === 'noteRemovedOutside') return leftOver(now);
  const { content: fileContent, version } = change;
  switch (now.status) {
    case 'saved':
      return { ...now, content: fileContent, version };
    case 'unsaved':
    case 'conflict':
      return { ...now, status: 'conflict', version, fileContent };
  }
}

/** What stays in the editor when the open note went: the reader's unsaved input, if any. */
function leftOver(now: Exclude<EditorContent, { status: 'removed' }>): EditorContent | undefined {
  return now.status === 'saved' ? undefined : { status: 'removed', content: now.content };
}
