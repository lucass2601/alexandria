import { useEffect, useState } from 'react';
import type { BookSummary } from '../../../shared/api';

interface Props {
  libraryPath: string;
  onFailure: (error: unknown) => void;
}

/** The library view: the list of books, most recently opened first, and "add book". */
export function LibraryView({ libraryPath, onFailure }: Props) {
  // `undefined` while the list is still loading.
  const [books, setBooks] = useState<BookSummary[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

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

  async function addBook() {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await window.alexandria.chooseBookToAdd();
      switch (result.status) {
        case 'added':
          setBooks(await window.alexandria.listBooks());
          break;
        case 'alreadyExists':
          setNotice('Dieses Buch existiert bereits');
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

  return (
    <main className="library">
      <header className="library-header">
        <div>
          <h1>Bibliothek</h1>
          <p className="mute small" title={libraryPath}>
            {libraryPath}
          </p>
        </div>
        <button className="btn primary" disabled={busy} onClick={() => void addBook()}>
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
            <li key={book.bookId} className="book">
              <span className="book-title">{book.title}</span>
              {book.author !== '' && <span className="book-author mute">{book.author}</span>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
