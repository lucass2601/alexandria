import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotePath } from '../../../shared/api';

/** How long after the reader's last input the note is saved. */
const savingDelayMilliseconds = 1000;

/** The note open in the editor. */
export interface OpenNote {
  path: NotePath;
  content: string;
  /** Whether the content shown is the content in the note's file. */
  saved: boolean;
}

/** What the editor can do with the open note. */
export interface OpenNoteControls {
  /** The open note; `undefined` while none is open. */
  note: OpenNote | undefined;
  /** Saves the open note first, then opens another one and remembers it as the last open note. */
  open: (path: NotePath) => Promise<void>;
  /** The reader changed the content; it is saved about a second after the last change. */
  edit: (content: string) => void;
}

/**
 * The note open in the editor of a book. The reader never has to save: what they type is saved
 * about a second after the last input, and at once when they open another note, leave the
 * reading view or close the app.
 */
export function useOpenNote(bookId: string, onFailure: (error: unknown) => void): OpenNoteControls {
  const [note, setNote] = useState<OpenNote>();
  const openPath = useRef<NotePath>(undefined);
  // What the reader typed and is not saved yet. Kept outside of React state, so that saving on
  // leaving or closing sees the latest input.
  const unsaved = useRef<{ path: NotePath; content: string }>(undefined);
  const savingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // One save after the other, so that an older content never overwrites a newer one.
  const saving = useRef(Promise.resolve());

  const saveNow = useCallback((): Promise<void> => {
    clearTimeout(savingTimer.current);
    const toSave = unsaved.current;
    if (toSave === undefined) return saving.current;
    unsaved.current = undefined;
    saving.current = saving.current
      .then(async () => {
        const result = await window.alexandria.saveNote(bookId, toSave.path, toSave.content);
        if (result.status !== 'saved') return;
        setNote((shown) =>
          shown?.path === toSave.path && shown.content === toSave.content
            ? { ...shown, saved: true }
            : shown,
        );
      })
      .catch((error: unknown) => {
        // Tried again with the next input, or when leaving.
        unsaved.current ??= toSave;
        onFailure(error);
      });
    return saving.current;
  }, [bookId, onFailure]);

  const open = useCallback(
    async (path: NotePath) => {
      await saveNow();
      try {
        const opening = await window.alexandria.openNote(bookId, path);
        const opened = opening.status === 'opened';
        openPath.current = opened ? path : undefined;
        setNote(opened ? { path, content: opening.content, saved: true } : undefined);
      } catch (error) {
        onFailure(error);
      }
    },
    [bookId, saveNow, onFailure],
  );

  const edit = useCallback(
    (content: string) => {
      const path = openPath.current;
      if (path === undefined) return;
      unsaved.current = { path, content };
      setNote((shown) => shown && { ...shown, content, saved: false });
      clearTimeout(savingTimer.current);
      savingTimer.current = setTimeout(() => void saveNow(), savingDelayMilliseconds);
    },
    [saveNow],
  );

  // Nothing the reader typed gets lost: saved at once when the app closes or the view goes.
  useEffect(() => {
    const unregister = window.alexandria.beforeClose(saveNow);
    return () => {
      unregister();
      void saveNow();
    };
  }, [saveNow]);

  return { note, open, edit };
}
