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
  onFailure: (error: unknown) => void;
}

/**
 * The library view: the list of books, most recently opened first, "add book" with its messages
 * and the question whether a file replaces a book's file, and a menu at each book to remove it.
 */
export function LibraryView({ libraryPath, onBookOpened, onFailure }: Props) {
  // `undefined` while the list is still loading.
  const [books, setBooks] = useState<BookSummary[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  // The book the reader asked to remove, while they decide what happens to its notes.
  const [removing, setRemoving] = useState<BookSummary>();
  // A file of a book in the library, other than this machine's copy, while the reader decides
  // whether it replaces that copy.
  const [replacing, setReplacing] = useState<{ book: BookSummary; filePath: string }>();

  useEffect(() => {
    let current = true;
    window.alexandria.listBooks().then(
      (listed) => {
        if (current) setBooks(listed);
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
          setBooks(await window.alexandria.listBooks());
          break;
        case 'replaced':
          setBooks(await window.alexandria.listBooks());
          setNotice(`Die Datei von „${result.book.title}“ wurde ersetzt`);
          break;
        case 'alreadyExists':
          setNotice('Dieses Buch existiert bereits');
          break;
        case 'sameBookIdOtherFile':
          setReplacing({ book: result.book, filePath: result.filePath });
          break;
        case 'unsupportedFormat':
          setNotice('Format nicht unterstützt – Alexandria liest nur EPUB');
          break;
        case 'copyProtected':
          setNotice('Dieses Buch ist kopiergeschützt (DRM) und kann nicht geöffnet werden');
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

  async function removeBook(book: BookSummary, mode: BookRemovalMode) {
    setRemoving(undefined);
    setBusy(true);
    setNotice(undefined);
    try {
      await window.alexandria.removeBook(book.bookId, mode);
      setBooks(await window.alexandria.listBooks());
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
      {books?.length === 0 && <p className="empty">Noch keine Bücher in der Bibliothek.</p>}
      {books !== undefined && books.length > 0 && (
        <ul className="book-list" aria-label="Bücher">
          {books.map((book) => (
            <li key={book.bookId} className="book-row">
              <button
                className="book"
                disabled={busy || !book.availableOnThisMachine}
                onClick={() => void openBook(book)}
              >
                <span className="book-title">{book.title}</span>
                {book.author !== '' && <span className="book-author mute">{book.author}</span>}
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
