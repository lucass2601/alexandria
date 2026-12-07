import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type { NotePath, NoteTreeEntry, NoteTreeTarget } from '../../../shared/api';
import { folderOf, isInEntry, withoutNoteExtension } from '../../../shared/note-tree-names';
import type { EntryKind } from './entry-name-notices';

/** A new entry the reader is naming in the tree. */
export interface NewEntry {
  kind: EntryKind;
  /** The folder it goes into; `''` is the note folder itself. */
  folder: NotePath;
}

/** An entry of the tree the reader is renaming. */
export interface RenamedEntry {
  kind: EntryKind;
  path: NotePath;
}

/** A note or subfolder the reader drags to another folder of the tree. */
export type MovedEntry = Exclude<NoteTreeTarget, { kind: 'noteFolder' }>;

/** How the reader names an entry in the tree: a new one, or one they rename. */
export interface Naming {
  /** Why the name cannot be given, told while the reader types; `undefined` if it can. */
  noticeFor: (name: string) => string | undefined;
  /** Why the library module refused the name the reader confirmed last. */
  refusal: string | undefined;
  /** The reader confirmed the name. Resolves `false` if it was refused and the field stays. */
  onConfirm: (name: string) => Promise<boolean>;
  onCancel: () => void;
}

interface Props {
  entries: NoteTreeEntry[];
  /** The note open in the editor. */
  openNote: NotePath | undefined;
  /** Whether the open note has input not saved yet; it shows a dot then, like a tab in VS Code. */
  openNoteUnsaved: boolean;
  /** The entry the reader clicked last; the note folder itself if none is selected. */
  selected: NoteTreeTarget;
  collapsedFolders: ReadonlySet<NotePath>;
  /** The entry being named, while the reader types its name. */
  newEntry: NewEntry | undefined;
  /** The entry being renamed, while the reader types its new name. */
  renamedEntry: RenamedEntry | undefined;
  /** How the new or renamed entry is named. */
  naming: Naming;
  /** The reader clicked an entry, or the free area of the tree (the note folder itself). */
  onClick: (target: NoteTreeTarget) => void;
  /** The reader right-clicked an entry, or the free area of the tree. */
  onRightClick: (target: NoteTreeTarget) => void;
  /** The reader asked for a new entry with the buttons below the tree. */
  onNewEntry: (kind: EntryKind) => void;
  /** The reader pressed F2 to rename the selected entry. */
  onRenameSelected: () => void;
  /** The reader pressed Entf (macOS: also Cmd+Backspace) to delete the selected entry. */
  onDeleteSelected: () => void;
  /** The reader dropped an entry they dragged into a folder of the tree; `''`: to the top. */
  onMove: (entry: MovedEntry, folder: NotePath) => void;
  /** The reader held a dragged entry over a collapsed folder for a moment: it opens. */
  onOpenFolder: (folder: NotePath) => void;
  /** A notice about what the reader did in the tree, e.g. why an entry was not moved. */
  notice: string | undefined;
}

/** How long a dragged entry hovers over a collapsed folder before it opens. */
const folderOpeningMilliseconds = 500;

/**
 * Marks a drag as one of an entry of the tree. Files dragged in from the file explorer of the
 * system do not have it, and the editor does not take it as text.
 */
const entryDragType = 'application/x-alexandria-note-tree-entry';

const noteFolder: NoteTreeTarget = { kind: 'noteFolder' };

/**
 * The note tree of a book, like the file explorer of VS Code: its subfolders, which open and
 * close, and its notes. The entry clicked last is selected; new notes and subfolders are named,
 * and entries renamed, right in the tree, and entries move into other folders by dragging.
 */
export function NoteTree(props: Props) {
  const { entries, onClick, onRightClick, onNewEntry, onRenameSelected, onDeleteSelected } = props;
  const dragAndDrop = useDragAndDrop(props);

  function clickOnFreeArea(event: MouseEvent) {
    if (event.target === event.currentTarget) onClick(noteFolder);
  }

  return (
    <nav
      className={dragAndDrop.dropFolder === '' ? 'note-tree drop-target' : 'note-tree'}
      aria-label="Notizen"
      onClick={clickOnFreeArea}
      // The free area and the top of the tree stand for the note folder itself.
      {...dragAndDrop.dropZone('')}
      onDragLeave={dragAndDrop.leaveTree}
      onContextMenu={(event) => {
        // The field for a name keeps the menu for editing text.
        if (event.target instanceof HTMLInputElement) return;
        // Entries handle their own right-click; anything else stands for the free area.
        event.preventDefault();
        onRightClick(noteFolder);
      }}
      onKeyDown={(event) => {
        // Shortcuts of the file explorer act on the selected entry while the tree has the focus;
        // in the field for a name, the keys edit the name.
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === 'F2') {
          event.preventDefault();
          onRenameSelected();
        } else if (isDeleteShortcut(event)) {
          event.preventDefault();
          onDeleteSelected();
        }
      }}
    >
      <NoteTreeList {...props} folder="" entries={entries} dragAndDrop={dragAndDrop} />
      {/* Always there, so that screen readers announce each notice. */}
      <p className="note-tree-notice" role="status">
        {props.notice}
      </p>
      <div className="note-tree-actions" onClick={clickOnFreeArea}>
        <button
          className="small"
          onClick={() => {
            onNewEntry('note');
          }}
        >
          <span aria-hidden="true">+ </span>Neue Notiz
        </button>
        <button
          className="small"
          onClick={() => {
            onNewEntry('folder');
          }}
        >
          <span aria-hidden="true">+ </span>Neuer Ordner
        </button>
      </div>
    </nav>
  );
}

/**
 * Entf; on macOS, whose keyboards mostly lack it, also Cmd+Backspace as in the Finder. Modifiers
 * belong to other shortcuts.
 */
function isDeleteShortcut(event: KeyboardEvent): boolean {
  const modifiers = [event.altKey, event.ctrlKey, event.metaKey, event.shiftKey];
  if (event.key === 'Delete') return modifiers.every((pressed) => !pressed);
  return event.key === 'Backspace' && event.metaKey && !event.altKey && !event.ctrlKey;
}

/** Dragging entries of the tree and dropping them into its folders. */
interface DragAndDrop {
  /** The folder a dragged entry would go into if the reader dropped it now. */
  dropFolder: NotePath | undefined;
  /** What makes an entry draggable. */
  draggable: (entry: MovedEntry) => {
    draggable: true;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** What takes a dragged entry into the folder when dropped on an element. */
  dropZone: (folder: NotePath) => {
    onDragOver: (event: DragEvent) => void;
    onDrop: (event: DragEvent) => void;
  };
  /** The pointer left an element of the tree; whether it left the tree, the event tells. */
  leaveTree: (event: DragEvent) => void;
}

/**
 * Moving entries by dragging them, as in VS Code: over a folder or an entry in it, the folder is
 * the target and is highlighted; over the free area, the note folder itself. A collapsed folder
 * opens when the entry hovers over it for a moment. Only entries of this tree are taken, never
 * files from outside, and only where they can go: not into the folder they lie in, and a folder not
 * into itself or one of its subfolders.
 */
function useDragAndDrop({ collapsedFolders, onMove, onOpenFolder }: Props): DragAndDrop {
  const [dragged, setDragged] = useState<MovedEntry>();
  const [dropFolder, setDropFolder] = useState<NotePath>();

  useEffect(() => {
    if (dropFolder === undefined || !collapsedFolders.has(dropFolder)) return;
    const opening = setTimeout(() => {
      onOpenFolder(dropFolder);
    }, folderOpeningMilliseconds);
    return () => {
      clearTimeout(opening);
    };
  }, [dropFolder, collapsedFolders, onOpenFolder]);

  function canGoInto(folder: NotePath): boolean {
    return (
      dragged !== undefined && folder !== folderOf(dragged.path) && !isInEntry(folder, dragged.path)
    );
  }

  function endDrag() {
    setDragged(undefined);
    setDropFolder(undefined);
  }

  return {
    dropFolder,
    draggable: (entry) => ({
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.setData(entryDragType, entry.path);
        event.dataTransfer.effectAllowed = 'move';
        setDragged(entry);
      },
      onDragEnd: endDrag,
    }),
    dropZone: (folder) => ({
      onDragOver: (event) => {
        // The innermost folder under the pointer is the target.
        event.stopPropagation();
        if (!canGoInto(folder)) {
          // Not prevented: the drop is refused, and the pointer shows it.
          setDropFolder(undefined);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropFolder(folder);
      },
      onDrop: (event) => {
        event.stopPropagation();
        event.preventDefault();
        const entry = dragged;
        endDrag();
        if (entry !== undefined && canGoInto(folder)) onMove(entry, folder);
      },
    }),
    leaveTree: (event) => {
      const { relatedTarget, currentTarget } = event;
      // Leaving one element of the tree for another is no leaving.
      if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return;
      setDropFolder(undefined);
    },
  };
}

function NoteTreeList(props: Props & { folder: NotePath; dragAndDrop: DragAndDrop }) {
  const {
    entries,
    folder,
    openNote,
    selected,
    collapsedFolders,
    newEntry,
    renamedEntry,
    naming,
    dragAndDrop,
  } = props;
  const namingHere = newEntry?.folder === folder;
  if (entries.length === 0 && !namingHere) return null;

  function entryEvents(target: NoteTreeTarget) {
    return {
      onClick: () => {
        props.onClick(target);
      },
      onContextMenu: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        props.onRightClick(target);
      },
    };
  }

  function isRenamed(entry: NoteTreeEntry): boolean {
    return renamedEntry?.kind === entry.kind && renamedEntry.path === entry.path;
  }

  return (
    <ul>
      {namingHere && (
        <li className="entry-naming">
          <EntryNameField
            label={newEntry.kind === 'note' ? 'Name der neuen Notiz' : 'Name des neuen Ordners'}
            initialName=""
            naming={naming}
          />
        </li>
      )}
      {entries.map((entry) => {
        const isSelected =
          selected.kind !== 'noteFolder' &&
          selected.kind === entry.kind &&
          selected.path === entry.path;
        const shownName = entry.kind === 'note' ? withoutNoteExtension(entry.name) : entry.name;
        if (isRenamed(entry)) {
          return (
            <li key={entry.path} className="entry-naming">
              <EntryNameField
                label={`Neuer Name für ‚${shownName}‘`}
                initialName={shownName}
                naming={naming}
              />
              {entry.kind === 'folder' && !collapsedFolders.has(entry.path) && (
                <NoteTreeList {...props} folder={entry.path} entries={entry.entries} />
              )}
            </li>
          );
        }
        return entry.kind === 'folder' ? (
          <li
            key={entry.path}
            className={dragAndDrop.dropFolder === entry.path ? 'drop-target' : undefined}
            {...dragAndDrop.dropZone(entry.path)}
          >
            <button
              className={isSelected ? 'folder selected' : 'folder'}
              aria-expanded={!collapsedFolders.has(entry.path)}
              {...entryEvents({ kind: 'folder', path: entry.path })}
              {...dragAndDrop.draggable({ kind: 'folder', path: entry.path })}
            >
              <span className="folder-marker" aria-hidden="true">
                {collapsedFolders.has(entry.path) ? '▸' : '▾'}
              </span>
              {shownName}
            </button>
            {!collapsedFolders.has(entry.path) && (
              <NoteTreeList {...props} folder={entry.path} entries={entry.entries} />
            )}
          </li>
        ) : (
          <li key={entry.path} {...dragAndDrop.dropZone(folder)}>
            <button
              className={isSelected ? 'note selected' : 'note'}
              aria-current={entry.path === openNote ? 'true' : undefined}
              {...entryEvents({ kind: 'note', path: entry.path })}
              {...dragAndDrop.draggable({ kind: 'note', path: entry.path })}
            >
              {shownName}
              {entry.path === openNote && props.openNoteUnsaved && (
                // Aria-hidden: the editor head tells the same in words.
                <span className="unsaved-dot" aria-hidden="true">
                  ●
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface EntryNameFieldProps {
  label: string;
  initialName: string;
  naming: Naming;
}

/**
 * The field in the tree where the reader names a new note or subfolder, or renames one, as in
 * VS Code: Enter and a click elsewhere confirm, Escape cancels. A name that cannot be given is
 * told while the reader types; it is never confirmed, and a click elsewhere then cancels.
 */
function EntryNameField({ label, initialName, naming }: EntryNameFieldProps) {
  const { noticeFor, refusal, onConfirm, onCancel } = naming;
  const [name, setName] = useState(initialName);
  // Whether to tell an empty name: not before the reader typed or confirmed anything.
  const [touched, setTouched] = useState(false);
  // The name confirmed last; the refusal of the library module is about that one.
  const [confirmed, setConfirmed] = useState<string>();
  // Confirming or canceling is under way: the field goes, and must not confirm a second time.
  const settling = useRef(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // The reader replaces the name as a whole, or edits it: as in the file explorer.
    field.current?.select();
  }, []);

  const notice =
    (touched ? noticeFor(name) : undefined) ?? (name === confirmed ? refusal : undefined);

  function confirm() {
    if (settling.current) return;
    setTouched(true);
    if (noticeFor(name) !== undefined) return;
    settling.current = true;
    setConfirmed(name);
    onConfirm(name).then(
      (done) => {
        if (!done) settling.current = false;
      },
      () => {
        settling.current = false;
      },
    );
  }

  function cancel() {
    if (settling.current) return;
    settling.current = true;
    onCancel();
  }

  return (
    <>
      <input
        ref={field}
        aria-label={label}
        aria-invalid={notice !== undefined}
        // The reader asked for the field just now and types right away.
        autoFocus
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setTouched(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') confirm();
          if (event.key === 'Escape') {
            // Escape cancels the name only; a drawer around the tree stays.
            event.preventDefault();
            cancel();
          }
        }}
        onBlur={() => {
          // A click elsewhere confirms a name that can be given, and cancels anything else.
          if (name.trim() === '' || noticeFor(name) !== undefined) cancel();
          else confirm();
        }}
      />
      {notice !== undefined && (
        <p className="entry-naming-notice" role="alert">
          {notice}
        </p>
      )}
    </>
  );
}
