import { useState, type MouseEvent } from 'react';
import type { NotePath, NoteTreeEntry } from '../../../shared/api';

/** The kind of entry the reader is naming in the tree. */
export type NewEntryKind = 'note' | 'folder';

interface Props {
  entries: NoteTreeEntry[];
  /** The note open in the editor. */
  openNote: NotePath | undefined;
  /** Whether the open note has input not saved yet; it shows a dot then, like a tab in VS Code. */
  openNoteUnsaved: boolean;
  /** Where new entries are created; `''` is the note folder itself. */
  selectedFolder: NotePath;
  collapsedFolders: ReadonlySet<NotePath>;
  /** The kind of entry being named, while the reader types its name. */
  newEntry: NewEntryKind | undefined;
  /** Why the typed name was rejected. */
  newEntryNotice: string | undefined;
  onFolderClick: (folder: NotePath) => void;
  onNoteClick: (note: NotePath) => void;
  /** The reader clicked the tree outside of any entry. */
  onBackgroundClick: () => void;
  onNewEntry: (kind: NewEntryKind) => void;
  onNewEntryNamed: (name: string) => void;
  onNewEntryCanceled: () => void;
}

/**
 * The note tree of a book: its subfolders, which open and close, and its notes. New notes and
 * subfolders are named right in the tree, in the selected folder.
 */
export function NoteTree(props: Props) {
  const { entries, onBackgroundClick, onNewEntry } = props;

  function clickOnBackground(event: MouseEvent) {
    if (event.target === event.currentTarget) onBackgroundClick();
  }

  return (
    <nav className="note-tree" aria-label="Notizen" onClick={clickOnBackground}>
      <NoteTreeList {...props} folder="" entries={entries} />
      <div className="note-tree-actions" onClick={clickOnBackground}>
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
  const { entries, folder, openNote, selectedFolder, collapsedFolders, newEntry } = props;
  const namingHere = newEntry !== undefined && selectedFolder === folder;
  if (entries.length === 0 && !namingHere) return null;
  return (
    <ul>
      {namingHere && (
        <NewEntryName
          kind={newEntry}
          notice={props.newEntryNotice}
          onNamed={props.onNewEntryNamed}
          onCanceled={props.onNewEntryCanceled}
        />
      )}
      {entries.map((entry) =>
        entry.kind === 'folder' ? (
          <li key={entry.path}>
            <button
              className={entry.path === selectedFolder ? 'folder selected' : 'folder'}
              aria-expanded={!collapsedFolders.has(entry.path)}
              onClick={() => {
                props.onFolderClick(entry.path);
              }}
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
              className="note"
              aria-current={entry.path === openNote ? 'true' : undefined}
              onClick={() => {
                props.onNoteClick(entry.path);
              }}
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
        ),
      )}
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

function withoutNoteExtension(name: string): string {
  return name.replace(/\.md$/i, '');
}
