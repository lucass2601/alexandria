import { useEffect, useRef, useState } from 'react';
import type { BookSummary } from '../../../shared/api';
import {
  ScrollingBookView,
  type ReadingLocation,
  type TocEntry,
} from '../reader/scrolling-book-view';

interface Props {
  book: BookSummary;
  /** The book's EPUB file. */
  content: Uint8Array;
  onBackToLibrary: () => void;
  onFailure: (error: unknown) => void;
}

/**
 * The reading view (ADR 0007): on the left a fixed rail with the way back to the library, title,
 * author, table of contents and reading progress; beside it the book text, scrolling continuously.
 */
export function ReadingView({ book, content, onBackToLibrary, onFailure }: Props) {
  const bookTextRef = useRef<HTMLElement>(null);
  const viewRef = useRef<ScrollingBookView>(undefined);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [location, setLocation] = useState<ReadingLocation>({
    tocEntryId: undefined,
    fraction: 0,
  });

  useEffect(() => {
    const bookText = bookTextRef.current;
    if (!bookText) return;
    let current = true;
    const view = new ScrollingBookView(bookText, setLocation);
    viewRef.current = view;
    view.open(content).then(
      (entries) => {
        if (current) setToc(entries);
      },
      (error: unknown) => {
        if (current) onFailure(error);
      },
    );
    return () => {
      current = false;
      viewRef.current = undefined;
      view.destroy();
    };
  }, [content, onFailure]);

  const percent = Math.round(location.fraction * 100);

  return (
    <div className="reading">
      <aside className="rail">
        <button className="back-to-library small" onClick={onBackToLibrary}>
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
