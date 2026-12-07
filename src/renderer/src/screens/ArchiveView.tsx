import { useEffect, useState } from 'react';
import type { ArchiveEntrySummary } from '../../../shared/api';
import { DeleteArchiveEntryDialog } from './DeleteArchiveEntryDialog';

interface Props {
  onBackToLibrary: () => void;
  onFailure: (error: unknown) => void;
}

const archivingDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' });

/**
 * The archive view: the archive entries with title, author and date of archiving, archived last
 * first. Each can be restored into the library or, after a question, deleted for good.
 */
export function ArchiveView({ onBackToLibrary, onFailure }: Props) {
  // `undefined` while the list is still loading.
  const [entries, setEntries] = useState<ArchiveEntrySummary[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  // The entry the reader asked to delete for good, while they confirm it.
  const [deleting, setDeleting] = useState<ArchiveEntrySummary>();

  useEffect(() => {
    let current = true;
    window.alexandria.listArchive().then(
      (listed) => {
        if (current) setEntries(listed);
      },
      (error: unknown) => {
        if (current) onFailure(error);
      },
    );
    return () => {
      current = false;
    };
  }, [onFailure]);

  /** Runs a change of the archive, then shows the archive as it is now. */
  async function change(action: () => Promise<string | undefined>) {
    setBusy(true);
    setNotice(undefined);
    try {
      setNotice(await action());
      setEntries(await window.alexandria.listArchive());
    } catch (error) {
      onFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function restore(entry: ArchiveEntrySummary): Promise<string | undefined> {
    const result = await window.alexandria.restoreArchiveEntry(entry.entryId);
    switch (result.status) {
      case 'restored':
        return `„${result.book.title}“ steht wieder in der Bibliothek`;
      case 'bookInLibrary':
        return `„${result.book.title}“ steht bereits in der Bibliothek`;
      case 'notFound':
        return 'Dieser Eintrag ist nicht mehr im Archiv';
    }
  }

  async function deleteForGood(entry: ArchiveEntrySummary): Promise<undefined> {
    await window.alexandria.deleteArchiveEntry(entry.entryId);
    return undefined;
  }

  return (
    <main className="library">
      <header className="library-header">
        <div>
          <button className="back-to-library" onClick={onBackToLibrary}>
            ‹ Bibliothek
          </button>
          <h1>Archiv</h1>
        </div>
      </header>
      {notice !== undefined && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}
      {entries?.length === 0 && <p className="empty">Das Archiv ist leer.</p>}
      {entries !== undefined && entries.length > 0 && (
        <ul className="book-list" aria-label="Archiv-Einträge">
          {entries.map((entry) => (
            <li key={entry.entryId} className="book-row archive-entry">
              <div className="book">
                <span className="book-title">{entry.title}</span>
                {entry.author !== '' && <span className="book-author mute">{entry.author}</span>}
                <span className="book-progress mute small">
                  archiviert am {archivingDate.format(new Date(entry.archivedAt))}
                </span>
              </div>
              <button
                className="btn"
                disabled={busy}
                onClick={() => void change(() => restore(entry))}
              >
                Wiederherstellen
              </button>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  setDeleting(entry);
                }}
              >
                Endgültig löschen
              </button>
            </li>
          ))}
        </ul>
      )}
      {deleting !== undefined && (
        <DeleteArchiveEntryDialog
          title={deleting.title}
          onDelete={() => {
            setDeleting(undefined);
            void change(() => deleteForGood(deleting));
          }}
          onCancel={() => {
            setDeleting(undefined);
          }}
        />
      )}
    </main>
  );
}
