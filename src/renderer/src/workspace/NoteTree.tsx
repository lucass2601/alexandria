import { useState, type MouseEvent } from 'react';
import type { NotePath, NoteTreeEntry, NoteTreeTarget } from '../../../shared/api';
import { withoutNoteExtension } from './note-names';

/** The kind of entry the reader is naming in the tree. */
export type NewEntryKind = 'note' | 'folder';

/** A new entry the reader is naming in the tree. */
export interface NewEntry {
  kind: NewEntryKind;
  /** The folder it goes into; `''` is the note folder itself. */
  folder: NotePath;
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
  /** Why the typed name was rejected. */
  newEntryNotice: string | undefined;
  /** The reader clicked an entry, or the free area of the tree (the note folder itself). */
  onClick: (target: NoteTreeTarget) => void;
  /** The reader right-clicked an entry, or the free area of the tree. */
  onRightClick: (target: NoteTreeTarget) => void;
  /** The reader asked for a new entry with the buttons below the tree. */
  onNewEntry: (kind: NewEntryKind) => void;
  onNewEntryNamed: (name: string) => void;
  onNewEntryCanceled: () => void;
}

const noteFolder: NoteTreeTarget = { kind: 'noteFolder' };

/**
 * The note tree of a book, like the file explorer of VS Code: its subfolders, which open and
 * close, and its notes. The entry clicked last is selected; new notes and subfolders are named
 * right in the tree.
 */
export function NoteTree(props: Props) {
  const { entries, onClick, onRightClick, onNewEntry } = props;

  function clickOnFreeArea(event: MouseEvent) {
    if (event.target === event.currentTarget) onClick(noteFolder);
  }

  return (
    <nav
      className="note-tree"
      aria-label="Notizen"
      onClick={clickOnFreeArea}
      onContextMenu={(event) => {
        // The field for a new name keeps the menu for editing text.
        if (event.target instanceof HTMLInputElement) return;
        // Entries handle their own right-click; anything else stands for the free area.
        event.preventDefault();
        onRightClick(noteFolder);
      }}
    >
      <NoteTreeList {...props} folder="" entries={entries} />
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

function NoteTreeList(props: Props & { folder: NotePath }) {
  const { entries, folder, openNote, selected, collapsedFolders, newEntry } = props;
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

  return (
    <ul>
      {namingHere && (
        <NewEntryName
          kind={newEntry.kind}
          notice={props.newEntryNotice}
          onNamed={props.onNewEntryNamed}
          onCanceled={props.onNewEntryCanceled}
        />
      )}
      {entries.map((entry) => {
        const isSelected =
          selected.kind !== 'noteFolder' &&
          selected.kind === entry.kind &&
          selected.path === entry.path;
        return entry.kind === 'folder' ? (
          <li key={entry.path}>
            <button
              className={isSelected ? 'folder selected' : 'folder'}
              aria-expanded={!collapsedFolders.has(entry.path)}
              {...entryEvents({ kind: 'folder', path: entry.path })}
            >
              <span className="folder-marker" aria-hidden="true">
                {collapsedFolders.has(entry.path) ? '▸' : '▾'}
              </span>
              {entry.name}
            </button>
            {!collapsedFolders.has(entry.path) && (
              <NoteTreeList {...props} folder={entry.path} entries={entry.entries} />
            )}
          </li>
        ) : (
          <li key={entry.path}>
            <button
              className={isSelected ? 'note selected' : 'note'}
              aria-current={entry.path === openNote ? 'true' : undefined}
              {...entryEvents({ kind: 'note', path: entry.path })}
            >
              {withoutNoteExtension(entry.name)}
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

interface NewEntryNameProps {
  kind: NewEntryKind;
  notice: string | undefined;
  onNamed: (name: string) => void;
  onCanceled: () => void;
}

/** The field in the tree where the reader types the name of a new note or subfolder. */
function NewEntryName({ kind, notice, onNamed, onCanceled }: NewEntryNameProps) {
  const [name, setName] = useState('');
  return (
    <li className="new-entry">
      <input
        aria-label={kind === 'note' ? 'Name der neuen Notiz' : 'Name des neuen Ordners'}
        // The reader asked for the field just now and types right away.
        autoFocus
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onNamed(name);
          if (event.key === 'Escape') onCanceled();
        }}
        onBlur={onCanceled}
      />
      {notice !== undefined && (
        <p className="new-entry-notice" role="alert">
          {notice}
        </p>
      )}
    </li>
  );
}
