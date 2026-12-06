import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotePath, NoteTreeCreation, NoteTreeEntry } from '../../../shared/api';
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
 * Markdown source. The reader never has to think of saving.
 */
export function Workspace({ bookId, lastOpenNote, onFailure }: Props) {
  const { note, open, edit } = useOpenNote(bookId, onFailure);
  const [tree, setTree] = useState<NoteTreeEntry[]>([]);
  const [collapsedFolders, setCollapsedFolders] = useState<ReadonlySet<NotePath>>(new Set());
  const [selectedFolder, setSelectedFolder] = useState(() => folderOf(lastOpenNote ?? ''));
  const [newEntry, setNewEntry] = useState<NewEntryKind>();
  const [newEntryNotice, setNewEntryNotice] = useState<string>();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  // A note just created: the editor takes the focus once it shows it.
  const focusEditorFor = useRef<NotePath>(undefined);

  const reloadTree = useCallback(async () => {
    setTree(await window.alexandria.readNoteTree(bookId));
  }, [bookId]);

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
          <p className="no-note">Noch keine Notiz – lege links eine an</p>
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
              {note.saved ? 'gespeichert' : ''}
            </p>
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
