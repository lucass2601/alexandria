import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import type {
  NoteImageCreation,
  NoteImageData,
  NotePath,
  NoteTreeCreation,
  NoteTreeEntry,
  NoteTreeTarget,
} from '../../../shared/api';
import { noteImageUrl } from '../../../shared/note-images';
import { SidePanelToggle } from '../side-panels/SidePanelToggle';
import { useDrawerDismissal, type SidePanelControl } from '../side-panels/use-side-panels';
import {
  folderOf,
  isNoteName,
  movedPath,
  noteExtension,
  noteFileName,
  subfolderName,
} from '../../../shared/note-tree-names';
import { ConflictDialog } from './ConflictDialog';
import {
  invalidNameNotice,
  nameTakenNotice,
  typedNameNotice,
  type EntryKind,
} from './entry-name-notices';
import type { ImageDisplay } from './live-preview';
import { LossWarningDialog } from './LossWarningDialog';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import { imageMarkdownFor, linkTargetOf } from './note-links';
import { entryNameOf, folderAt, noteNameOf } from './note-names';
import {
  NoteTree,
  type MovedEntry,
  type Naming,
  type NewEntry,
  type RenamedEntry,
} from './NoteTree';
import { TrashEntryDialog, type TrashedEntry } from './TrashEntryDialog';
import { useCollapsedFolders } from './use-collapsed-folders';
import { useOpenNote, type EntryFate, type OpenNote } from './use-open-note';

interface Props {
  bookId: string;
  /** The note of this book opened last; it opens again. */
  lastOpenNote: NotePath | undefined;
  /** How the note tree shows: beside the editor, collapsed, or as a drawer over the editor. */
  noteTree: SidePanelControl;
  onFailure: (error: unknown) => void;
  ref?: Ref<WorkspaceHandle>;
}

/** What the reading view can ask of its workspace. */
export interface WorkspaceHandle {
  /**
   * Saves the open note at once before the reading view goes. Resolves `false` if the reader
   * chose to stay because their input would get lost.
   */
  saveBeforeLeaving: () => Promise<boolean>;
}

const noteNotFoundNotice = 'Notiz nicht gefunden';
const imageNotPastedNotice = 'Das Bild konnte nicht eingefügt werden.';

/** How long a brief notice in the editor stays. */
const briefNoticeMilliseconds = 3000;

/**
 * The workspace beside the book text (ADR 0007): the note tree of the book and the editor of the
 * open note. The reader never has to think of saving, and sees changes made in the note
 * folder outside Alexandria at once.
 */
export function Workspace({
  bookId,
  lastOpenNote,
  noteTree: noteTreePanel,
  onFailure,
  ref,
}: Props) {
  const {
    content,
    openingId,
    warning,
    saveBeforeLeaving,
    open,
    saveBeforeChanging,
    changeEntry,
    edit,
    loadFileVersion,
    keepOwnVersion,
  } = useOpenNote(bookId, onFailure);
  const note = content?.status === 'removed' ? undefined : content;
  // The same as `note`, for what the reader started before it changed, e.g. pasting an image.
  const latestNote = useRef(note);
  useEffect(() => {
    latestNote.current = note;
  });
  const [tree, setTree] = useState<NoteTreeEntry[]>([]);
  const openPath = note?.path;
  const collapsedFolders = useCollapsedFolders(bookId, openPath, onFailure);
  const { reveal, removed: forgetFoldersIn } = collapsedFolders;
  // The entry the reader clicked last: the note opening with the book until they click one.
  const [selected, setSelected] = useState<NoteTreeTarget>(() =>
    lastOpenNote === undefined ? noteFolder : { kind: 'note', path: lastOpenNote },
  );
  const [newEntry, setNewEntry] = useState<NewEntry>();
  const [renamedEntry, setRenamedEntry] = useState<RenamedEntry>();
  // Why the library module refused the name the reader confirmed last.
  const [namingRefusal, setNamingRefusal] = useState<string>();
  // The question whether an entry goes to the trash, while the reader has not answered it.
  const [trashQuestion, setTrashQuestion] = useState<TrashQuestion>();
  const editorRef = useRef<NoteEditorHandle>(null);
  const noteTreeRef = useRef<HTMLDivElement>(null);
  const noteTreeToggleRef = useRef<HTMLButtonElement>(null);
  useDrawerDismissal(noteTreePanel, [noteTreeRef, noteTreeToggleRef]);
  // A note just created: the editor takes the focus once it shows it.
  const focusEditorFor = useRef<NotePath>(undefined);
  // Counts the changes in the note folder: images load anew after each, a file may have changed.
  const [noteFolderVersion, setNoteFolderVersion] = useState(0);
  const [editorNotice, showEditorNotice] = useBriefNotice();
  const [treeNotice, showTreeNotice] = useBriefNotice();
  const showImage = useMemo(
    () =>
      openPath === undefined
        ? undefined
        : (destination: string) => imageOfNote(bookId, openPath, destination, noteFolderVersion),
    [bookId, openPath, noteFolderVersion],
  );

  const reloadTree = useCallback(async () => {
    const entries = await window.alexandria.readNoteTree(bookId);
    setTree(entries);
    // An entry removed outside Alexandria can no longer be selected.
    setSelected((target) => (isInTree(entries, target) ? target : noteFolder));
  }, [bookId]);

  // The tree follows the note folder: no need for the reader to refresh anything.
  useEffect(() => {
    const unregister = window.alexandria.onNoteFolderChange((change) => {
      if (change.bookId === bookId && change.kind === 'noteTreeChanged') {
        reloadTree().catch(onFailure);
        setNoteFolderVersion((version) => version + 1);
      }
    });
    window.alexandria.watchNoteFolder(bookId).catch(onFailure);
    return () => {
      unregister();
      window.alexandria.stopWatchingNoteFolder().catch(onFailure);
    };
  }, [bookId, reloadTree, onFailure]);

  useEffect(() => {
    let current = true;
    window.alexandria.readNoteTree(bookId).then(
      (entries) => {
        if (current) setTree(entries);
      },
      (error: unknown) => {
        if (current) onFailure(error);
      },
    );
    if (lastOpenNote !== undefined) void open(lastOpenNote);
    return () => {
      current = false;
    };
  }, [bookId, lastOpenNote, open, onFailure]);

  /** Shows the field for the name of a new entry in the folder the reader acts on. */
  const startNaming = useCallback(
    (kind: EntryKind, target: NoteTreeTarget) => {
      const folder = folderAt(target);
      setRenamedEntry(undefined);
      setNewEntry({ kind, folder });
      setNamingRefusal(undefined);
      // The new entry is named inside its folder, so it must be open.
      reveal(folder);
    },
    [reveal],
  );

  /** Shows the field for the new name of a note or subfolder, in its place in the tree. */
  const startRenaming = useCallback((target: NoteTreeTarget) => {
    if (target.kind === 'noteFolder') return;
    setNewEntry(undefined);
    setRenamedEntry({ kind: target.kind, path: target.path });
    setNamingRefusal(undefined);
  }, []);

  /** Asks the reader whether an entry goes to the trash. Resolves `true` if it does. */
  const askToTrash = useCallback(
    (entry: TrashedEntry) =>
      new Promise<boolean>((resolve) => {
        setTrashQuestion({
          entry,
          answer: (trash) => {
            setTrashQuestion(undefined);
            resolve(trash);
          },
        });
      }),
    [],
  );

  /**
   * Moves a note or subfolder to the system trash after asking the reader. If the open note is in
   * it, it is saved first, and the reader is warned before the question if their input would get
   * lost; once it is gone, the editor shows no note.
   */
  const deleteEntry = useCallback(
    async (target: NoteTreeTarget) => {
      if (target.kind === 'noteFolder') return;
      const { path } = target;
      try {
        if (!(await saveBeforeChanging(path, 'deleteEntry'))) return;
        let entry: TrashedEntry;
        if (target.kind === 'note') {
          entry = { kind: 'note', name: noteNameOf(path) };
        } else {
          const fileCount = await window.alexandria.countFilesInNoteTreeFolder(bookId, path);
          // Gone outside Alexandria in the meantime: the tree follows.
          if (fileCount === undefined) {
            await reloadTree();
            return;
          }
          entry = { kind: 'folder', name: entryNameOf(path), fileCount };
        }
        if (!(await askToTrash(entry))) return;
        const trashing = await changeEntry(
          path,
          () => window.alexandria.trashNoteTreeEntry(bookId, path),
          (trashed): EntryFate => (trashed.status === 'trashed' ? gone : unchanged),
        );
        if (trashing.status === 'trashed') forgetFoldersIn(path);
        await reloadTree();
      } catch (error) {
        onFailure(error);
      }
    },
    [bookId, saveBeforeChanging, changeEntry, askToTrash, forgetFoldersIn, reloadTree, onFailure],
  );

  // What the reader chose in the menu of the tree, which the main process shows.
  useEffect(
    () =>
      window.alexandria.onNoteTreeMenuChoice((choice) => {
        if (choice.bookId !== bookId) return;
        switch (choice.command) {
          case 'newNote':
            startNaming('note', choice.target);
            return;
          case 'newFolder':
            startNaming('folder', choice.target);
            return;
          case 'rename':
            startRenaming(choice.target);
            return;
          case 'delete':
            void deleteEntry(choice.target);
        }
      }),
    [bookId, startNaming, startRenaming, deleteEntry],
  );

  useImperativeHandle(
    ref,
    () => ({ saveBeforeLeaving: () => saveBeforeLeaving('leaveReadingView') }),
    [saveBeforeLeaving],
  );

  useEffect(() => {
    if (note === undefined || note.path !== focusEditorFor.current) return;
    focusEditorFor.current = undefined;
    editorRef.current?.focus();
  }, [note]);

  function openNote(path: NotePath) {
    setSelected({ kind: 'note', path });
    void open(path);
  }

  /**
   * Opens a link of the open note: a web page or mail address outside Alexandria, another note of
   * the note folder in the editor, as if the reader clicked it in the tree. Links leading out of
   * the note folder or to other kinds of files open nothing.
   */
  function openLink(destination: string) {
    if (openPath === undefined) return;
    const target = linkTargetOf(openPath, destination);
    switch (target.kind) {
      case 'url':
        // Only `http`, `https` and `mailto` open; the main process ignores anything else.
        window.alexandria.openExternalLink(target.url).catch(onFailure);
        return;
      case 'outsideNoteFolder':
        return;
      case 'inNoteFolder':
        if (!isNoteName(target.path)) return;
        if (hasNote(tree, target.path)) openNote(target.path);
        else showEditorNotice(noteNotFoundNotice);
    }
  }

  /**
   * Creates an image the reader pasted as a file in the folder of the open note, and gives the
   * Markdown that embeds it. Nothing is created in a conflict; if creating fails, the reader is
   * told, and the note stays as it was.
   */
  async function pasteImage(image: NoteImageData): Promise<string | undefined> {
    const pastedInto = latestNote.current;
    if (pastedInto === undefined || pastedInto.status === 'conflict') return undefined;
    const creation = await imageCreation(() =>
      window.alexandria.createNoteImage(bookId, folderOf(pastedInto.path), image),
    );
    if (creation.status !== 'created') {
      showEditorNotice(imageNotPastedNotice);
      return undefined;
    }
    return isStillOpenToEdit(pastedInto.path)
      ? imageMarkdownFor(entryNameOf(creation.path))
      : undefined;
  }

  /**
   * Takes the files the reader dropped on the editor into the folder of the open note, one after
   * the other in the order the system gives them, and gives the Markdown that embeds each, in that
   * order. Files that are no images are refused, and the reader is told, as when taking an image
   * fails; the others go in all the same. Nothing is taken in a conflict.
   */
  async function dropFiles(files: readonly File[]): Promise<string[]> {
    const droppedInto = latestNote.current;
    if (droppedInto === undefined || droppedInto.status === 'conflict') return [];
    const embedded: string[] = [];
    const refused: string[] = [];
    let failed = false;
    for (const file of files) {
      const path = window.alexandria.pathOfFile(file);
      const creation: NoteImageCreation =
        path === ''
          ? { status: 'writeFailed' } // Lies nowhere on this machine, so there is nothing to copy.
          : await imageCreation(() =>
              window.alexandria.adoptNoteImageFile(bookId, folderOf(droppedInto.path), path),
            );
      switch (creation.status) {
        case 'created':
          embedded.push(imageMarkdownFor(entryNameOf(creation.path)));
          break;
        case 'notAnImage':
          refused.push(file.name);
          break;
        case 'writeFailed':
          failed = true;
      }
    }
    const notices = [
      ...(refused.length > 0 ? [notAnImageNotice(refused)] : []),
      ...(failed ? [imageNotPastedNotice] : []),
    ];
    if (notices.length > 0) showEditorNotice(notices.join(' '));
    return isStillOpenToEdit(droppedInto.path) ? embedded : [];
  }

  /**
   * Whether the note at `path` is still open and the reader can type in it: no conflict came up,
   * and no other note opened, while an image was being created.
   */
  function isStillOpenToEdit(path: NotePath): boolean {
    const now = latestNote.current;
    return now !== undefined && now.status !== 'conflict' && now.path === path;
  }

  function clickInTree(target: NoteTreeTarget) {
    switch (target.kind) {
      case 'note':
        openNote(target.path);
        // The reader chose the note; as a drawer, the tree would now cover it.
        noteTreePanel.closeDrawer();
        return;
      case 'folder':
        setSelected(target);
        collapsedFolders.toggle(target.path);
        return;
      case 'noteFolder':
        setSelected(target);
    }
  }

  function rightClickInTree(target: NoteTreeTarget) {
    // Like a click, a right-click selects; it never opens a note or folder.
    setSelected(target);
    window.alexandria.showNoteTreeMenu(bookId, target).catch(onFailure);
  }

  function stopNaming() {
    setNewEntry(undefined);
    setRenamedEntry(undefined);
    setNamingRefusal(undefined);
  }

  async function createNamedEntry({ kind, folder }: NewEntry, name: string): Promise<boolean> {
    let creation: NoteTreeCreation;
    try {
      creation =
        kind === 'note'
          ? await window.alexandria.createNote(bookId, folder, name)
          : await window.alexandria.createNoteSubfolder(bookId, folder, name);
      if (creation.status === 'created') await reloadTree();
    } catch (error) {
      onFailure(error);
      return false;
    }
    switch (creation.status) {
      case 'invalidName':
        setNamingRefusal(invalidNameNotice);
        return false;
      case 'nameTaken':
        setNamingRefusal(nameTakenNotice(kind, name));
        return false;
      case 'created':
        stopNaming();
        if (kind === 'folder') {
          setSelected({ kind: 'folder', path: creation.path });
        } else {
          focusEditorFor.current = creation.path;
          openNote(creation.path);
        }
        return true;
    }
  }

  /**
   * Renames an entry of the tree. The open note follows, also in a renamed folder; it is saved
   * first, and the reader is asked if their input would get lost.
   */
  async function renameEntry(entry: RenamedEntry, name: string): Promise<boolean> {
    // Nothing to do, and no reason to save the open note first.
    if (keepsItsName(entry, name)) {
      stopNaming();
      return true;
    }
    const { kind, path } = entry;
    try {
      if (!(await saveBeforeChanging(path, 'renameEntry'))) {
        // „Abbrechen“ in the warning: the entry keeps its name.
        stopNaming();
        return true;
      }
      const renaming = await changeEntry(
        path,
        async () => {
          const renamed = await window.alexandria.renameNoteTreeEntry(bookId, path, name);
          if (renamed.status === 'renamed') {
            // Before the open note follows: then its folder stays as the reader left it.
            collapsedFolders.moved(path, renamed.path);
            setSelected((target) =>
              target.kind === 'noteFolder'
                ? target
                : { ...target, path: movedPath(target.path, path, renamed.path) },
            );
          }
          return renamed;
        },
        (renamed): EntryFate =>
          renamed.status === 'renamed' ? { kind: 'movedTo', path: renamed.path } : unchanged,
      );
      switch (renaming.status) {
        case 'invalidName':
          setNamingRefusal(invalidNameNotice);
          return false;
        case 'nameTaken':
          setNamingRefusal(nameTakenNotice(kind, name));
          return false;
        case 'renamed':
          stopNaming();
          await reloadTree();
          return true;
        // Gone outside Alexandria in the meantime, and the tree is about to follow.
        case 'notFound':
          stopNaming();
          return true;
      }
    } catch (error) {
      onFailure(error);
      return false;
    }
  }

  /**
   * Moves an entry of the tree into another folder, as the reader dragged it there. The open note
   * follows, also in a moved folder; it is saved first, and the reader is asked if their input
   * would get lost. A name taken in the folder is told, and nothing moves.
   */
  async function moveEntry(entry: MovedEntry, folder: NotePath) {
    const { kind, path } = entry;
    // Where it lies already: nothing to do, and no reason to save the open note first.
    if (folderOf(path) === folder) return;
    try {
      // „Abbrechen“ in the warning: the entry stays where it is.
      if (!(await saveBeforeChanging(path, 'moveEntry'))) return;
      const moving = await changeEntry(
        path,
        async () => {
          const moved = await window.alexandria.moveNoteTreeEntry(bookId, path, folder);
          if (moved.status === 'moved') {
            // Before the open note follows: then its folder stays as the reader left it.
            collapsedFolders.moved(path, moved.path);
            setSelected({ kind, path: moved.path });
          }
          return moved;
        },
        (moved): EntryFate =>
          moved.status === 'moved' ? { kind: 'movedTo', path: moved.path } : unchanged,
      );
      switch (moving.status) {
        case 'moved':
          // The moved entry shows where it went.
          reveal(folder);
          await reloadTree();
          return;
        case 'nameTaken':
          showTreeNotice(nameTakenNotice(kind, entryNameOf(path)));
          return;
        // The tree does not let a folder go there; and one gone outside Alexandria in the
        // meantime is about to leave the tree.
        case 'intoItself':
        case 'notFound':
          await reloadTree();
      }
    } catch (error) {
      onFailure(error);
    }
  }

  const naming: Naming = {
    noticeFor: (name) => {
      if (newEntry !== undefined) {
        return typedNameNotice(newEntry.kind, name, entriesIn(tree, newEntry.folder));
      }
      if (renamedEntry !== undefined) {
        const { kind, path } = renamedEntry;
        return typedNameNotice(kind, name, entriesIn(tree, folderOf(path)), path);
      }
      return undefined;
    },
    refusal: namingRefusal,
    onConfirm: (name) => {
      if (newEntry !== undefined) return createNamedEntry(newEntry, name);
      if (renamedEntry !== undefined) return renameEntry(renamedEntry, name);
      return Promise.resolve(true);
    },
    onCancel: stopNaming,
  };

  return (
    <section className="workspace" aria-label="Arbeitsbereich" data-note-tree={noteTreePanel.shown}>
      <div className="workspace-head">
        <SidePanelToggle
          ref={noteTreeToggleRef}
          label="Notizbaum ein-/ausblenden"
          panel={noteTreePanel}
        />
        {note !== undefined && (
          <>
            <p className="note-name small mute">{note.path}</p>
            <SaveStatus status={note.status} />
          </>
        )}
      </div>
      <div className="note-tree-panel" ref={noteTreeRef}>
        <NoteTree
          // Until this machine's collapsed folders are known, the tree would show them open.
          entries={collapsedFolders.loaded ? tree : []}
          openNote={note?.path}
          openNoteUnsaved={note?.status === 'unsaved' || note?.status === 'saveFailed'}
          selected={selected}
          collapsedFolders={collapsedFolders.collapsed}
          newEntry={newEntry}
          renamedEntry={renamedEntry}
          naming={naming}
          onClick={clickInTree}
          onRightClick={rightClickInTree}
          onNewEntry={(kind) => {
            startNaming(kind, selected);
          }}
          onRenameSelected={() => {
            startRenaming(selected);
          }}
          onDeleteSelected={() => {
            void deleteEntry(selected);
          }}
          onMove={(entry, folder) => {
            void moveEntry(entry, folder);
          }}
          onOpenFolder={reveal}
          notice={treeNotice}
        />
      </div>
      <div className="note-editor">
        {note === undefined ? (
          <>
            <p className="no-note">Noch keine Notiz – lege links eine an</p>
            {content?.status === 'removed' && (
              // The note went outside Alexandria; the reader can still copy what they typed.
              <NoteEditor content={content.content} readOnly />
            )}
          </>
        ) : (
          <>
            <NoteEditor
              // A renamed note keeps its editor, with its undo history; another note gets its own.
              key={openingId}
              ref={editorRef}
              content={note.content}
              showImage={showImage}
              onChange={edit}
              onOpenLink={openLink}
              onPasteImage={pasteImage}
              onDropFiles={dropFiles}
            />
            {note.status === 'conflict' && (
              <ConflictDialog
                noteName={noteNameOf(note.path)}
                onLoadFileVersion={loadFileVersion}
                onKeepOwnVersion={keepOwnVersion}
              />
            )}
          </>
        )}
        {/* Always there, so that screen readers announce each notice. */}
        <p className="editor-notice small" role="status">
          {editorNotice}
        </p>
      </div>
      {trashQuestion !== undefined && (
        <TrashEntryDialog
          entry={trashQuestion.entry}
          onTrash={() => {
            trashQuestion.answer(true);
          }}
          onCancel={() => {
            trashQuestion.answer(false);
          }}
        />
      )}
      {warning !== undefined && <LossWarningDialog warning={warning} />}
    </section>
  );
}

/**
 * Whether the reader's input is on disk, beside the name of the open note. Never empty: the reader
 * always knows.
 */
function SaveStatus({ status }: { status: OpenNote['status'] }) {
  const { symbol, text } = saveStatusShown[status];
  return (
    <p className={`save-status small ${status}`} role="status" aria-label="Speicherstand">
      {symbol} {text}
    </p>
  );
}

const saveStatusShown: Record<OpenNote['status'], { symbol: ReactNode; text: string }> = {
  saved: { symbol: <span aria-hidden="true">✓</span>, text: 'Gespeichert' },
  unsaved: {
    symbol: (
      <span className="unsaved-dot" aria-hidden="true">
        ●
      </span>
    ),
    text: 'Ungespeichert',
  },
  saveFailed: { symbol: <span aria-hidden="true">⚠</span>, text: 'Nicht gespeichert' },
  conflict: { symbol: <span aria-hidden="true">⚠</span>, text: 'Konflikt' },
};

/**
 * How the note shows an image it embeds: from its note folder only, never from the web (ADR 0001).
 * Images of the web stay Markdown; paths leading out of the note folder are never loaded.
 */
function imageOfNote(
  bookId: string,
  note: NotePath,
  destination: string,
  version: number,
): ImageDisplay {
  const target = linkTargetOf(note, destination);
  switch (target.kind) {
    case 'inNoteFolder':
      return { kind: 'load', url: noteImageUrl(bookId, target.path, version) };
    case 'outsideNoteFolder':
      return { kind: 'notFound' };
    case 'url':
      return { kind: 'source' };
  }
}

/** Creates an image file in the note folder; a failed call counts as failed writing. */
async function imageCreation(create: () => Promise<NoteImageCreation>): Promise<NoteImageCreation> {
  try {
    return await create();
  } catch (error) {
    console.error('Creating an image in the note folder failed:', error);
    return { status: 'writeFailed' };
  }
}

/** That files the reader dropped on the editor are no images, and did not go in. */
function notAnImageNotice(names: readonly string[]): string {
  return names.length === 1
    ? `‚${names[0] ?? ''}‘ ist kein Bild und wurde nicht eingefügt.`
    : `${String(names.length)} Dateien sind keine Bilder und wurden nicht eingefügt.`;
}

/** A notice that shows for a moment, e.g. that the note of a link is not found. */
function useBriefNotice(): [string | undefined, (notice: string) => void] {
  const [notice, setNotice] = useState<string>();
  const hiding = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(hiding.current);
    },
    [],
  );
  const show = useCallback((shown: string) => {
    setNotice(shown);
    clearTimeout(hiding.current);
    hiding.current = setTimeout(() => {
      setNotice(undefined);
    }, briefNoticeMilliseconds);
  }, []);
  return [notice, show];
}

const noteFolder: NoteTreeTarget = { kind: 'noteFolder' };

const gone: EntryFate = { kind: 'gone' };
const unchanged: EntryFate = { kind: 'unchanged' };

/** The question whether an entry of the tree goes to the trash, and how the reader answers it. */
interface TrashQuestion {
  entry: TrashedEntry;
  answer: (trash: boolean) => void;
}

/** Whether the reader typed the name the entry has, so that renaming changes nothing. */
function keepsItsName({ kind, path }: RenamedEntry, typed: string): boolean {
  const name = entryNameOf(path);
  const naming =
    kind === 'note' ? noteFileName(typed, name.slice(-noteExtension.length)) : subfolderName(typed);
  return naming.status === 'valid' && naming.name === name;
}

/** The entries of a folder of the tree; those at the top for the note folder itself (`''`). */
function entriesIn(entries: NoteTreeEntry[], folder: NotePath): NoteTreeEntry[] {
  if (folder === '') return entries;
  for (const entry of entries) {
    if (entry.kind !== 'folder') continue;
    if (entry.path === folder) return entry.entries;
    if (folder.startsWith(`${entry.path}/`)) return entriesIn(entry.entries, folder);
  }
  return [];
}

/** Whether the tree has the entry; the note folder itself it always has. */
function isInTree(entries: NoteTreeEntry[], target: NoteTreeTarget): boolean {
  switch (target.kind) {
    case 'folder':
      return hasFolder(entries, target.path);
    case 'note':
      return hasNote(entries, target.path);
    case 'noteFolder':
      return true;
  }
}

/**
 * Whether the tree has the note. Its path must match exactly, also in upper and lower case, so that
 * a link opens the same note on every system the library is synced to.
 */
function hasNote(entries: NoteTreeEntry[], note: NotePath): boolean {
  return entries.some((entry) =>
    entry.kind === 'note' ? entry.path === note : hasNote(entry.entries, note),
  );
}

/** Whether the tree has the folder; the note folder itself (`''`) it always has. */
function hasFolder(entries: NoteTreeEntry[], folder: NotePath): boolean {
  return (
    folder === '' ||
    entries.some(
      (entry) =>
        entry.kind === 'folder' && (entry.path === folder || hasFolder(entry.entries, folder)),
    )
  );
}
