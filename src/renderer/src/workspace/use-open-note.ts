import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteFolderChange, NotePath, NoteSaving, NoteVersion } from '../../../shared/api';
import { isInEntry, movedPath } from '../../../shared/note-tree-names';
import { noteNameOf } from './note-names';

/** How long after the reader's last input the note is saved. */
const savingDelayMilliseconds = 1000;
/** How long after a failed save Alexandria tries again by itself. */
const retryDelayMilliseconds = 5000;

/** What the editor shows. */
export type EditorContent =
  /** A note as it is in its file. `version` is the file's. */
  | { status: 'saved'; path: NotePath; content: string; version: NoteVersion }
  /** A note with input not saved yet; saved about a second after the last input. */
  | { status: 'unsaved'; path: NotePath; content: string; version: NoteVersion }
  /**
   * A note with input not saved yet whose last save failed, e.g. because its folder is
   * read-only. Tried again about 5 seconds later, about a second after the next input, and at
   * once when the reader asks to save.
   */
  | { status: 'saveFailed'; path: NotePath; content: string; version: NoteVersion }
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
  | { status: 'removed'; path: NotePath; content: string };

/** A note open in the editor, with how far the reader's input is saved. */
export type OpenNote = Exclude<EditorContent, { status: 'removed' }>;

/** A note open in the editor whose input is still to be saved. */
type PendingInput = Extract<EditorContent, { status: 'unsaved' | 'saveFailed' }>;

/**
 * What the reader is about to do that leaves the open note behind, or takes it away from where it
 * is: renaming or deleting it or a folder it lies in. Moving will join them.
 */
export type LeavingAction =
  'closeApp' | 'leaveReadingView' | 'openOtherNote' | 'renameEntry' | 'deleteEntry';

/** What became of an entry of the note tree the reader renamed, moved or deleted. */
export type EntryFate =
  /** It is at `path` now; the same path if it did not move. */
  | { kind: 'movedTo'; path: NotePath }
  /** It went to the trash. */
  | { kind: 'gone' }
  /** It stayed where it was, e.g. because the name was refused. */
  | { kind: 'unchanged' };

/**
 * A warning that the reader's input in the open note would get lost if they went on: saving it
 * failed, a conflict is open, or the note was removed outside Alexandria with input in it.
 */
export interface LossWarning {
  /** The note as the note tree names it. */
  noteName: string;
  /** What the reader is about to do. */
  action: LeavingAction;
  /** „Abbrechen“: everything stays as it was, the input stays in the editor. */
  cancel: () => void;
  /** „Trotzdem …“: the reader goes on and gives up the input. A conflict's file stays untouched. */
  goOnAnyway: () => void;
}

/** What the editor can do with the open note. */
export interface OpenNoteControls {
  /** What the editor shows; `undefined` while no note is open. */
  content: EditorContent | undefined;
  /**
   * Changes whenever another note opens, but not when the open note is renamed or moved: the
   * editor starts anew, with its own undo history, only for another note.
   */
  openingId: number;
  /** The warning the reader has to answer; `undefined` while there is none. */
  warning: LossWarning | undefined;
  /**
   * Saves the open note at once before the reader leaves it. Resolves `true` if they may go on:
   * nothing gets lost, or they chose „Trotzdem …“ in the warning. `false`: they chose
   * „Abbrechen“. `onAsking` is called just before the warning shows.
   */
  saveBeforeLeaving: (action: LeavingAction, onAsking?: () => void) => Promise<boolean>;
  /**
   * Saves the open note first, then opens another one and remembers it as the last open note. If
   * the input of the open note would get lost, asks the reader first. Resolves `false` if they
   * chose to stay.
   */
  open: (path: NotePath) => Promise<boolean>;
  /**
   * Before the reader renames, moves or deletes an entry of the note tree: if the open note is the
   * entry or lies in it, saves it at once and asks the reader like {@link saveBeforeLeaving} if
   * their input would get lost. Resolves `false` if they chose „Abbrechen“.
   */
  saveBeforeChanging: (entry: NotePath, action: LeavingAction) => Promise<boolean>;
  /**
   * Renames, moves or deletes an entry of the note tree with `change`, after
   * {@link saveBeforeChanging}. No save runs meanwhile. If the open note is the entry or lies in
   * it, it follows the entry to its new path, or closes once the entry is gone (the editor shows
   * no note then), as `fateOf` tells.
   */
  changeEntry: <T>(
    entry: NotePath,
    change: () => Promise<T>,
    fateOf: (changed: T) => EntryFate,
  ) => Promise<T>;
  /** The reader changed the content; it is saved about a second after the last change. */
  edit: (content: string) => void;
  /** Resolves a conflict: the editor shows the note as it is in the file. */
  loadFileVersion: () => void;
  /** Resolves a conflict: the reader's own version overwrites the file. */
  keepOwnVersion: () => void;
}

/**
 * The note open in the editor of a book. The reader never has to save: what they type is saved
 * about a second after the last input, and at once when they ask for it („Speichern“, Strg/Cmd+S),
 * open another note, leave the reading view or close the app. A failed save is tried again until
 * it works. A change made outside Alexandria shows at once, and is never overwritten silently.
 */
export function useOpenNote(bookId: string, onFailure: (error: unknown) => void): OpenNoteControls {
  const [shown, setShown] = useState<EditorContent>();
  const [openingId, setOpeningId] = useState(0);
  // The same as `shown`, but kept outside of React state, so that saving on leaving or closing
  // sees the latest input.
  const current = useRef<EditorContent>(undefined);
  // The next save: about a second after the last input, or the next try after a failed save.
  const savingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // One save after the other, so that an older content never overwrites a newer one.
  const saving = useRef(Promise.resolve());
  // The editor went: no more tries by itself.
  const gone = useRef(false);
  const [warning, setWarning] = useState<LossWarning>();
  // Answers the warning shown: `true` to go on anyway.
  const answerWarning = useRef<(goOn: boolean) => void>(undefined);

  const show = useCallback((next: EditorContent | undefined) => {
    current.current = next;
    setShown(next);
  }, []);

  const saveLater = useCallback((save: () => void, delayMilliseconds: number) => {
    clearTimeout(savingTimer.current);
    if (!gone.current) savingTimer.current = setTimeout(save, delayMilliseconds);
  }, []);

  const saveNow = useCallback((): Promise<void> => {
    function trySaving(): Promise<void> {
      clearTimeout(savingTimer.current);
      saving.current = saving.current.then(async () => {
        const toSave = current.current;
        if (!hasPendingInput(toSave)) return;
        const { path, content, version } = toSave;
        let result: NoteSaving;
        try {
          result = await window.alexandria.saveNote(bookId, path, content, version);
        } catch (error) {
          // The editor head tells the reader; the details are for whoever looks into it.
          console.error('Saving the note failed:', error);
          show(afterFailedSaving(current.current, path));
          saveLater(() => void trySaving(), retryDelayMilliseconds);
          return;
        }
        show(afterSaving(current.current, path, content, result));
      });
      return saving.current;
    }
    return trySaving();
  }, [bookId, show, saveLater]);

  const saveBeforeLeaving = useCallback(
    async (action: LeavingAction, onAsking?: () => void): Promise<boolean> => {
      await saveNow();
      const now = current.current;
      if (!wouldLoseInput(now)) return true;
      onAsking?.();
      // Only the newest action is asked for: an older warning still open counts as „Abbrechen“.
      answerWarning.current?.(false);
      return new Promise((resolve) => {
        function answer(goOn: boolean) {
          if (answerWarning.current !== answer) return;
          answerWarning.current = undefined;
          setWarning(undefined);
          resolve(goOn);
        }
        answerWarning.current = answer;
        setWarning({
          noteName: noteNameOf(now.path),
          action,
          cancel: () => {
            answer(false);
          },
          goOnAnyway: () => {
            answer(true);
          },
        });
      });
    },
    [saveNow],
  );

  const open = useCallback(
    async (path: NotePath): Promise<boolean> => {
      if (!(await saveBeforeLeaving('openOtherNote'))) return false;
      try {
        const opening = await window.alexandria.openNote(bookId, path);
        if (current.current?.path !== path) setOpeningId((id) => id + 1);
        show(
          opening.status === 'opened'
            ? { status: 'saved', path, content: opening.content, version: opening.version }
            : undefined,
        );
      } catch (error) {
        onFailure(error);
      }
      return true;
    },
    [bookId, saveBeforeLeaving, onFailure, show],
  );

  const saveBeforeChanging = useCallback(
    async (entry: NotePath, action: LeavingAction): Promise<boolean> =>
      !isIn(current.current, entry) || saveBeforeLeaving(action),
    [saveBeforeLeaving],
  );

  const changeEntry = useCallback(
    async <T>(
      entry: NotePath,
      change: () => Promise<T>,
      fateOf: (changed: T) => EntryFate,
    ): Promise<T> => {
      // In the queue of saves: a save of the old path would find the note gone.
      const changing = saving.current.then(async () => {
        const changed = await change();
        const fate = fateOf(changed);
        const now = current.current;
        if (now !== undefined && isIn(now, entry)) {
          if (fate.kind === 'movedTo') {
            show({ ...now, path: movedPath(now.path, entry, fate.path) });
          } else if (fate.kind === 'gone') {
            // The reader agreed to give up anything not saved: no try is left to make.
            clearTimeout(savingTimer.current);
            show(undefined);
          }
        }
        return changed;
      });
      saving.current = changing.then(
        () => undefined,
        () => undefined,
      );
      return changing;
    },
    [show],
  );

  const edit = useCallback(
    (content: string) => {
      const now = current.current;
      if (now?.status !== 'saved' && !hasPendingInput(now)) return;
      // After a failed save, the input is no more saved than before until a try works.
      show({ ...now, status: now.status === 'saveFailed' ? 'saveFailed' : 'unsaved', content });
      saveLater(() => void saveNow(), savingDelayMilliseconds);
    },
    [saveNow, saveLater, show],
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

  // „Speichern“ in the menu, or Strg/Cmd+S. On macOS the menu takes the shortcut before the
  // window sees it; elsewhere the window sees it first. Saving twice finds nothing left the second
  // time.
  useEffect(() => {
    function save() {
      void saveNow();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!isSaveShortcut(event)) return;
      event.preventDefault();
      save();
    }
    window.addEventListener('keydown', onKeyDown);
    const unregister = window.alexandria.onSaveRequested(save);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
    };
  }, [saveNow]);

  // Nothing the reader typed gets lost: saved at once when the app closes, and the reader is asked
  // if it would get lost anyway.
  useEffect(
    () =>
      window.alexandria.askBeforeClose(async (askingReader) =>
        (await saveBeforeLeaving('closeApp', askingReader)) ? 'close' : 'cancel',
      ),
    [saveBeforeLeaving],
  );

  // Saved at once when the editor goes, e.g. with the reading view.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      answerWarning.current?.(false);
      void saveNow();
    };
  }, [saveNow]);

  return {
    content: shown,
    openingId,
    warning,
    saveBeforeLeaving,
    open,
    saveBeforeChanging,
    changeEntry,
    edit,
    loadFileVersion,
    keepOwnVersion,
  };
}

/** Strg+S, or Cmd+S on macOS: the shortcut of „Speichern“ in the menu. */
function isSaveShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 's'
  );
}

/** Whether the editor shows the note at `entry` or one in the folder at `entry`. */
function isIn(content: EditorContent | undefined, entry: NotePath): boolean {
  return content !== undefined && isInEntry(content.path, entry);
}

function hasPendingInput(content: EditorContent | undefined): content is PendingInput {
  return content?.status === 'unsaved' || content?.status === 'saveFailed';
}

/**
 * Whether the reader's input would get lost if they left the note now, after it was saved at
 * once: saving failed, a conflict is open, or the note went outside Alexandria with input in it.
 */
function wouldLoseInput(
  content: EditorContent | undefined,
): content is Extract<EditorContent, { status: 'saveFailed' | 'conflict' | 'removed' }> {
  return (
    content?.status === 'saveFailed' ||
    content?.status === 'conflict' ||
    content?.status === 'removed'
  );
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
      if (!hasPendingInput(now)) return now;
      return {
        ...now,
        // Input typed while saving waits for its own save.
        status: now.content === savedContent ? 'saved' : 'unsaved',
        version: saving.version,
      };
    case 'conflict':
      return { ...now, status: 'conflict', version: saving.version, fileContent: saving.content };
    case 'notFound':
      return leftOver(now);
  }
}

/** What the editor shows after saving the note at `path` failed. */
function afterFailedSaving(
  now: EditorContent | undefined,
  path: NotePath,
): EditorContent | undefined {
  // Another note opened, the note went, or a conflict came up while saving.
  if (!hasPendingInput(now) || now.path !== path) return now;
  return { ...now, status: 'saveFailed' };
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
    case 'saveFailed':
    case 'conflict':
      return { ...now, status: 'conflict', version, fileContent };
  }
}

/** What stays in the editor when the open note went: the reader's unsaved input, if any. */
function leftOver(now: OpenNote): EditorContent | undefined {
  return now.status === 'saved'
    ? undefined
    : { status: 'removed', path: now.path, content: now.content };
}
