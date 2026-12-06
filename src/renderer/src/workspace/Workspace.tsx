import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotePath, NoteTreeCreation, NoteTreeEntry } from '../../../shared/api';
import { ConflictDialog } from './ConflictDialog';
import { NoteTree, type NewEntryKind } from './NoteTree';
import { useOpenNote } from './use-open-note';

interface Props {
  bookId: string;
  /** The note of this book opened last; it opens again. */
  lastOpenNote: NotePath | undefined;
  onFailure: (error: unknown) => void;
}

const invalidNameNotice =
  'Dieser Name geht nicht: bitte ohne / \\ : * ? " < > | und Punkt am Anfang.';
const nameTakenNotice = 'Diesen Namen gibt es hier schon.';

/**
 * The workspace beside the book text (ADR 0007): the note tree of the book and an editor for
 * Markdown source. The reader never has to think of saving, and sees changes made in the note
 * folder outside Alexandria at once.
 */
export function Workspace({ bookId, lastOpenNote, onFailure }: Props) {
  const { content, open, edit, loadFileVersion, keepOwnVersion } = useOpenNote(bookId, onFailure);
  const note = content?.status === 'removed' ? undefined : content;
  const [tree, setTree] = useState<NoteTreeEntry[]>([]);
  const [collapsedFolders, setCollapsedFolders] = useState<ReadonlySet<NotePath>>(new Set());
  const [selectedFolder, setSelectedFolder] = useState(() => folderOf(lastOpenNote ?? ''));
  const [newEntry, setNewEntry] = useState<NewEntryKind>();
  const [newEntryNotice, setNewEntryNotice] = useState<string>();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  // A note just created: the editor takes the focus once it shows it.
  const focusEditorFor = useRef<NotePath>(undefined);

  const reloadTree = useCallback(async () => {
    const entries = await window.alexandria.readNoteTree(bookId);
    setTree(entries);
    // New entries cannot go into a folder that was removed outside Alexandria.
    setSelectedFolder((folder) => (hasFolder(entries, folder) ? folder : ''));
  }, [bookId]);

  // The tree follows the note folder: no need for the reader to refresh anything.
  useEffect(() => {
    const unregister = window.alexandria.onNoteFolderChange((change) => {
      if (change.bookId === bookId && change.kind === 'noteTreeChanged') {
        reloadTree().catch(onFailure);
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

  useEffect(() => {
    if (note === undefined || note.path !== focusEditorFor.current) return;
    focusEditorFor.current = undefined;
    editorRef.current?.focus();
  }, [note]);

  function openNote(path: NotePath) {
    setSelectedFolder(folderOf(path));
    void open(path);
  }

  function toggleFolder(folder: NotePath) {
    setSelectedFolder(folder);
    setCollapsedFolders((collapsed) => {
      const changed = new Set(collapsed);
      if (!changed.delete(folder)) changed.add(folder);
      return changed;
    });
  }

  function startNaming(kind: NewEntryKind) {
    setNewEntry(kind);
    setNewEntryNotice(undefined);
    // The new entry is named inside the selected folder, so it must be open.
    setCollapsedFolders((collapsed) => {
      const changed = new Set(collapsed);
      changed.delete(selectedFolder);
      return changed;
    });
  }

  function stopNaming() {
    setNewEntry(undefined);
    setNewEntryNotice(undefined);
  }

  async function createNamedEntry(name: string) {
    if (newEntry === undefined) return;
    const kind = newEntry;
    let creation: NoteTreeCreation;
    try {
      creation =
        kind === 'note'
          ? await window.alexandria.createNote(bookId, selectedFolder, name)
          : await window.alexandria.createNoteSubfolder(bookId, selectedFolder, name);
      if (creation.status === 'created') await reloadTree();
    } catch (error) {
      onFailure(error);
      return;
    }
    switch (creation.status) {
      case 'invalidName':
        setNewEntryNotice(invalidNameNotice);
        return;
      case 'nameTaken':
        setNewEntryNotice(nameTakenNotice);
        return;
      case 'created':
        stopNaming();
        if (kind === 'folder') {
          setSelectedFolder(creation.path);
        } else {
          focusEditorFor.current = creation.path;
          openNote(creation.path);
        }
    }
  }

  return (
    <section className="workspace" aria-label="Arbeitsbereich">
      <NoteTree
        entries={tree}
        openNote={note?.path}
        selectedFolder={selectedFolder}
        collapsedFolders={collapsedFolders}
        newEntry={newEntry}
        newEntryNotice={newEntryNotice}
        onFolderClick={toggleFolder}
        onNoteClick={openNote}
        onBackgroundClick={() => {
          setSelectedFolder('');
        }}
        onNewEntry={startNaming}
        onNewEntryNamed={(name) => void createNamedEntry(name)}
        onNewEntryCanceled={stopNaming}
      />
      <div className="note-editor">
        {note === undefined ? (
          <>
            <p className="no-note">Noch keine Notiz – lege links eine an</p>
            {content?.status === 'removed' && (
              // The note went outside Alexandria; the reader can still copy what they typed.
              <textarea
                className="editor"
                aria-label="Notiz"
                spellCheck={false}
                readOnly
                value={content.content}
              />
            )}
          </>
        ) : (
          <>
            <p className="note-name small mute">{note.path}</p>
            <textarea
              ref={editorRef}
              className="editor"
              aria-label="Notiz"
              spellCheck={false}
              value={note.content}
              onChange={(event) => {
                edit(event.target.value);
              }}
            />
            <p className="save-status small mute" role="status" aria-label="Speicherstand">
              {note.status === 'saved' ? 'gespeichert' : ''}
            </p>
            {note.status === 'conflict' && (
              <ConflictDialog
                noteName={nameOf(note.path)}
                onLoadFileVersion={loadFileVersion}
                onKeepOwnVersion={keepOwnVersion}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** The folder a note or subfolder lies in; `''` for the note folder itself. */
function folderOf(path: NotePath): NotePath {
  const end = path.lastIndexOf('/');
  return end === -1 ? '' : path.slice(0, end);
}

/** The name of a note or subfolder, the last part of its path. */
function nameOf(path: NotePath): string {
  return path.slice(path.lastIndexOf('/') + 1);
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
