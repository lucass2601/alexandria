import { useEffect, useState } from 'react';
import type {
  BookAddition,
  BookRemovalMode,
  BookSummary,
  DialogCanceled,
  OpenedBook,
} from '../../../shared/api';
import { BookMenu } from './BookMenu';
import { RemoveBookDialog } from './RemoveBookDialog';
import { ReplaceBookDialog } from './ReplaceBookDialog';

interface Props {
  libraryPath: string;
  /** A book was opened for reading. */
  onBookOpened: (book: BookSummary, opened: OpenedBook) => void;
  /** The reader asked for the archive view. */
  onShowArchive: () => void;
  onFailure: (error: unknown) => void;
}

/** What the library view shows of the library. */
interface Shelf {
  books: BookSummary[];
  /** How many archive entries there are. */
  archiveSize: number;
}

/** What the reader is told about a file Alexandria cannot show. */
const unsupportedFormatNotice = 'Format nicht unterstützt – Alexandria liest nur EPUB';
const copyProtectedNotice = 'Dieses Buch ist kopiergeschützt (DRM) und kann nicht geöffnet werden';

async function loadShelf(): Promise<Shelf> {
  const [books, archive] = await Promise.all([
    window.alexandria.listBooks(),
    window.alexandria.listArchive(),
  ]);
  return { books, archiveSize: archive.length };
}

/**
 * The library view: the list of books, most recently opened first, "add book" with its messages
 * and the question whether a file replaces a book's file, a menu at each book to remove it, and
 * a link to the archive while it is not empty. Books not on this machine are greyed out; choosing
 * one asks for its file and then opens it.
 */
export function LibraryView({ libraryPath, onBookOpened, onShowArchive, onFailure }: Props) {
  // `undefined` while the list is still loading.
  const [shelf, setShelf] = useState<Shelf>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  // The book the reader asked to remove, while they decide what happens to its notes.
  const [removing, setRemoving] = useState<BookSummary>();
  // A file of a book in the library, other than this machine's copy, while the reader decides
  // whether it replaces that copy.
  const [replacing, setReplacing] = useState<{ book: BookSummary; filePath: string }>();

  useEffect(() => {
    let current = true;
    loadShelf().then(
      (loaded) => {
        if (current) setShelf(loaded);
      },
      (error: unknown) => {
        if (current) onFailure(error);
      },
    );
    return () => {
      current = false;
    };
  }, [onFailure]);

  /** Adds a book file, or replaces a book's file with it, and tells the reader what happened. */
  async function addBookFile(addition: () => Promise<BookAddition | DialogCanceled>) {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await addition();
      switch (result.status) {
        case 'added':
          setShelf(await loadShelf());
          break;
        case 'restoredFromArchive':
          setShelf(await loadShelf());
          setNotice('Notizen aus dem Archiv wiederhergestellt');
          break;
        case 'replaced':
          setShelf(await loadShelf());
          setNotice(`Die Datei von „${result.book.title}“ wurde ersetzt`);
          break;
        case 'alreadyExists':
          setNotice('Dieses Buch existiert bereits');
          break;
        case 'sameBookIdOtherFile':
          setReplacing({ book: result.book, filePath: result.filePath });
          break;
        case 'unsupportedFormat':
          setNotice(unsupportedFormatNotice);
          break;
        case 'copyProtected':
          setNotice(copyProtectedNotice);
          break;
        case 'canceled':
          break;
      }
    } catch (error) {
      onFailure(error);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Asks for the file of a book that is not on this machine and, if it belongs to the book, opens
   * the book where the reader left off.
   */
  async function supplyMissingBookFile(book: BookSummary) {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await window.alexandria.chooseMissingBookFile(book.bookId);
      switch (result.status) {
        case 'supplied':
        case 'alreadyOnThisMachine':
          await openBook(result.book);
          return;
        case 'otherBook':
          setNotice(`Diese Datei gehört zu einem anderen Buch, nicht zu „${book.title}“`);
          break;
        case 'unsupportedFormat':
          setNotice(unsupportedFormatNotice);
          break;
        case 'copyProtected':
          setNotice(copyProtectedNotice);
          break;
        case 'canceled':
          break;
      }
    } catch (error) {
      onFailure(error);
    }
    setBusy(false);
  }

  async function removeBook(book: BookSummary, mode: BookRemovalMode) {
    setRemoving(undefined);
    setBusy(true);
    setNotice(undefined);
    try {
      await window.alexandria.removeBook(book.bookId, mode);
      setShelf(await loadShelf());
    } catch (error) {
      onFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function openBook(book: BookSummary) {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await window.alexandria.openBook(book.bookId);
      switch (result.status) {
        case 'opened':
          onBookOpened(book, result);
          return;
        case 'notOnThisMachine':
          setNotice('Dieses Buch ist auf diesem Rechner nicht vorhanden');
          break;
      }
    } catch (error) {
      onFailure(error);
    }
    setBusy(false);
  }

  return (
    <main className="library">
      <header className="library-header">
        <div>
          <h1>Bibliothek</h1>
          <p className="mute small" title={libraryPath}>
            {libraryPath}
          </p>
        </div>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => void addBookFile(() => window.alexandria.chooseBookToAdd())}
        >
          Buch hinzufügen
        </button>
      </header>
      {notice !== undefined && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}
      {shelf?.books.length === 0 && <p className="empty">Noch keine Bücher in der Bibliothek.</p>}
      {shelf !== undefined && shelf.books.length > 0 && (
        <ul className="book-list" aria-label="Bücher">
          {shelf.books.map((book) => (
            <li key={book.bookId} className="book-row">
              <button
                className={book.availableOnThisMachine ? 'book' : 'book missing'}
                disabled={busy}
                onClick={() =>
                  void (book.availableOnThisMachine ? openBook(book) : supplyMissingBookFile(book))
                }
              >
                <span className="book-title">{book.title}</span>
                {book.author !== '' && <span className="book-author mute">{book.author}</span>}
                {!book.availableOnThisMachine && (
                  <span className="book-missing-hint small">
                    Auf diesem Rechner nicht vorhanden – Datei auswählen
                  </span>
                )}
                <span className="book-progress mute small">
                  {Math.round(book.readingProgressPercent)} %
                </span>
              </button>
              <BookMenu
                title={book.title}
                disabled={busy}
                onRemove={() => {
                  setRemoving(book);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {shelf !== undefined && shelf.archiveSize > 0 && (
        <button className="archive-link mute small" disabled={busy} onClick={onShowArchive}>
          Archiv ({shelf.archiveSize})
        </button>
      )}
      {removing !== undefined && (
        <RemoveBookDialog
          title={removing.title}
          onRemove={(mode) => void removeBook(removing, mode)}
          onCancel={() => {
            setRemoving(undefined);
          }}
        />
      )}
      {replacing !== undefined && (
        <ReplaceBookDialog
          title={replacing.book.title}
          onReplace={() => {
            setReplacing(undefined);
            void addBookFile(() => window.alexandria.replaceBook(replacing.filePath));
          }}
          onCancel={() => {
            setReplacing(undefined);
          }}
        />
      )}
    </main>
  );
}
