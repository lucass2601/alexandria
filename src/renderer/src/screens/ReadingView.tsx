import { useEffect, useRef, useState } from 'react';
import type { BookSummary, OpenedBook } from '../../../shared/api';
import { bookStyleSheet } from '../reader/book-styles';
import {
  ScrollingBookView,
  type ReadingLocation,
  type TocEntry,
} from '../reader/scrolling-book-view';
import { Workspace } from '../workspace/Workspace';

interface Props {
  book: BookSummary;
  /** The book's EPUB file and where the reader left off. */
  opened: OpenedBook;
  onBackToLibrary: () => void;
  onFailure: (error: unknown) => void;
}

/**
 * The reading view (ADR 0007): on the left a fixed rail with the way back to the library, title,
 * author, table of contents and reading progress; beside it the book text, scrolling continuously;
 * on the right the workspace with the book's notes. It opens the book where the reader left off
 * and saves the reading progress while they read.
 */
export function ReadingView({ book, opened, onBackToLibrary, onFailure }: Props) {
  const bookTextRef = useRef<HTMLElement>(null);
  const viewRef = useRef<ScrollingBookView>(undefined);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [location, setLocation] = useState<ReadingLocation>({
    tocEntryId: undefined,
    fraction: (opened.readingProgress?.percent ?? 0) / 100,
    cfi: opened.readingProgress?.cfi ?? '',
  });

  useEffect(() => {
    const bookText = bookTextRef.current;
    if (!bookText) return;
    let current = true;
    const { bookId } = book;
    const { content, readingProgress } = opened;
    let savedCfi = readingProgress?.cfi;
    const view = new ScrollingBookView(bookText, {
      styleSheet: bookStyleSheet(),
      onRelocate: (next) => {
        setLocation(next);
        if (next.cfi === savedCfi) return;
        savedCfi = next.cfi;
        // The library decides how often it really writes.
        window.alexandria
          .saveReadingProgress(bookId, { cfi: next.cfi, percent: next.fraction * 100 })
          .catch(onFailure);
      },
      onExternalLink: (href) => {
        // The main process decides which links the system's browser gets.
        window.alexandria.openExternalLink(href).catch(onFailure);
      },
    });
    viewRef.current = view;
    view.open(content, readingProgress?.cfi).then(
      (entries) => {
        if (current) setToc(entries);
      },
      (error: unknown) => {
        if (current) onFailure(error);
      },
    );
    const unregister = window.alexandria.beforeClose(() =>
      window.alexandria.flushReadingProgress(),
    );
    return () => {
      current = false;
      unregister();
      viewRef.current = undefined;
      view.destroy();
    };
  }, [book, opened, onFailure]);

  async function backToLibrary() {
    try {
      // So that the library view shows how far the reader got.
      await window.alexandria.flushReadingProgress();
    } catch (error) {
      onFailure(error);
    }
    onBackToLibrary();
  }

  const percent = Math.round(location.fraction * 100);

  return (
    <div className="reading">
      <aside className="rail">
        <button className="back-to-library small" onClick={() => void backToLibrary()}>
          ‹ Bibliothek
        </button>
        <h1 className="rail-title">{book.title}</h1>
        {book.author !== '' && <p className="rail-author">{book.author}</p>}
        <nav className="toc" aria-label="Inhaltsverzeichnis">
          <TocList
            entries={toc}
            currentId={location.tocEntryId}
            onSelect={(href) => {
              viewRef.current?.goTo(href);
            }}
          />
        </nav>
        <div
          className="progress"
          role="progressbar"
          aria-label="Lesefortschritt"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className="progress-bar" style={{ width: `${String(percent)}%` }} />
        </div>
        <p className="progress-text mute small">{percent} %</p>
      </aside>
      <section className="book-text" aria-label="Buchtext" ref={bookTextRef} />
      <Workspace bookId={book.bookId} lastOpenNote={opened.lastOpenNote} onFailure={onFailure} />
    </div>
  );
}

interface TocListProps {
  entries: TocEntry[];
  currentId: number | undefined;
  onSelect: (href: string) => void;
}

function TocList({ entries, currentId, onSelect }: TocListProps) {
  if (entries.length === 0) return null;
  return (
    <ol>
      {entries.map((entry) => (
        <li key={entry.id}>
          {entry.href === undefined ? (
            <span className="toc-heading">{entry.label}</span>
          ) : (
            <button
              aria-current={entry.id === currentId ? 'location' : undefined}
              onClick={() => {
                if (entry.href !== undefined) onSelect(entry.href);
              }}
            >
              {entry.label}
            </button>
          )}
          <TocList entries={entry.subentries} currentId={currentId} onSelect={onSelect} />
        </li>
      ))}
    </ol>
  );
}
