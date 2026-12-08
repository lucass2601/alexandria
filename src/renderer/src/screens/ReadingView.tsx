import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BookSummary, OpenedBook, SidePanel } from '../../../shared/api';
import { bookStyleSheet } from '../reader/book-styles';
import {
  ScrollingBookView,
  type ReadingLocation,
  type TocEntry,
} from '../reader/scrolling-book-view';
import { SidePanelToggle } from '../side-panels/SidePanelToggle';
import { useDrawerDismissal, useSidePanels } from '../side-panels/use-side-panels';
import { Workspace, type WorkspaceHandle } from '../workspace/Workspace';
import { useWorkspaceWidth } from './use-workspace-width';
import { WorkspaceDivider } from './WorkspaceDivider';

interface Props {
  book: BookSummary;
  /** The book's EPUB file and where the reader left off. */
  opened: OpenedBook;
  /** The width of the workspace saved on this machine; `undefined` for its usual width. */
  workspaceWidth: number | undefined;
  /** The side panels collapsed in a wide window, as saved on this machine. */
  collapsedSidePanels: readonly SidePanel[];
  onBackToLibrary: () => void;
  onFailure: (error: unknown) => void;
}

/**
 * The reading view (ADR 0007): on the left a fixed rail with the way back to the library, title,
 * author, table of contents and reading progress; beside it the book text, scrolling continuously;
 * on the right the workspace with the book's notes, as wide as the reader drags it. It opens the
 * book where the reader left off and saves the reading progress while they read.
 *
 * The reader collapses the rail and the note tree with their toggles. In a narrow window both
 * start collapsed, so that book text and editor keep room, and lie over them as drawers.
 */
export function ReadingView({
  book,
  opened,
  workspaceWidth,
  collapsedSidePanels,
  onBackToLibrary,
  onFailure,
}: Props) {
  const layoutRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const railToggleRef = useRef<HTMLButtonElement>(null);
  const bookTextRef = useRef<HTMLElement>(null);
  const viewRef = useRef<ScrollingBookView>(undefined);
  const workspaceRef = useRef<WorkspaceHandle>(null);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const workspace = useWorkspaceWidth(workspaceWidth, onFailure);
  const sidePanels = useSidePanels(collapsedSidePanels, onFailure);
  useDrawerDismissal(sidePanels.rail, [railRef, railToggleRef]);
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
    const mayLeave = (await workspaceRef.current?.saveBeforeLeaving()) ?? true;
    if (!mayLeave) return;
    try {
      // So that the library view shows how far the reader got.
      await window.alexandria.flushReadingProgress();
    } catch (error) {
      onFailure(error);
    }
    onBackToLibrary();
  }

  const percent = Math.round(location.fraction * 100);
  // Without a width of its own, the workspace has the width the style sheet gives it.
  const layoutStyle =
    workspace.width === undefined
      ? undefined
      : ({ '--workspace-width': `${String(workspace.width)}px` } as CSSProperties);

  return (
    <div
      className={sidePanels.narrow ? 'reading narrow' : 'reading'}
      data-rail={sidePanels.rail.shown}
      ref={layoutRef}
      style={layoutStyle}
    >
      <div className="rail-buttons">
        <SidePanelToggle
          ref={railToggleRef}
          label="Inhaltsverzeichnis ein-/ausblenden"
          panel={sidePanels.rail}
        />
        {/* With the rail out of sight, „‹ Bibliothek“ is too: this button takes its place. */}
        {sidePanels.rail.shown === 'collapsed' && (
          <button
            className="icon-button"
            title="Zurück zur Bibliothek"
            aria-label="Zurück zur Bibliothek"
            onClick={() => void backToLibrary()}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <polyline points="10,3.5 5.5,8 10,12.5" />
            </svg>
          </button>
        )}
      </div>
      <aside className="rail" ref={railRef}>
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
              sidePanels.rail.closeDrawer();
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
      <WorkspaceDivider layout={layoutRef} onResize={workspace.show} onResized={workspace.keep} />
      <Workspace
        ref={workspaceRef}
        bookId={book.bookId}
        lastOpenNote={opened.lastOpenNote}
        noteTree={sidePanels.noteTree}
        onFailure={onFailure}
      />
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
