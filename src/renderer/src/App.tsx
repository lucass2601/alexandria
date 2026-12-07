import { useCallback, useEffect, useState } from 'react';
import type { BookSummary, OpenedBook, SidePanel } from '../../shared/api';
import { ArchiveView } from './screens/ArchiveView';
import { LibraryNotFoundScreen } from './screens/LibraryNotFoundScreen';
import { LibraryView } from './screens/LibraryView';
import { ReadingView } from './screens/ReadingView';
import { WelcomeScreen } from './screens/WelcomeScreen';

type Screen =
  | { kind: 'starting' }
  | { kind: 'welcome' }
  | { kind: 'libraryNotFound'; libraryPath: string }
  | { kind: 'library'; libraryPath: string }
  | { kind: 'archive'; libraryPath: string }
  | {
      kind: 'reading';
      libraryPath: string;
      book: BookSummary;
      opened: OpenedBook;
      /** The width of the workspace saved on this machine. */
      workspaceWidth: number | undefined;
      /** The side panels collapsed in a wide window on this machine. */
      collapsedSidePanels: SidePanel[];
    };

/** Opens the library this machine remembers and picks the screen to show for the result. */
async function openSavedLibrary(): Promise<Screen> {
  const result = await window.alexandria.openSavedLibrary();
  switch (result.status) {
    case 'opened':
      return { kind: 'library', libraryPath: result.libraryPath };
    case 'none':
      return { kind: 'welcome' };
    case 'unreachable':
      return { kind: 'libraryNotFound', libraryPath: result.libraryPath };
  }
}

/** The reading view for an opened book, laid out as the reader left it on this machine. */
async function readingScreen(
  libraryPath: string,
  book: BookSummary,
  opened: OpenedBook,
): Promise<Screen> {
  const [workspaceWidth, collapsedSidePanels] = await Promise.all([
    window.alexandria.readWorkspaceWidth(),
    window.alexandria.readCollapsedSidePanels(),
  ]);
  return { kind: 'reading', libraryPath, book, opened, workspaceWidth, collapsedSidePanels };
}

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'starting' });
  const [failure, setFailure] = useState<string>();

  // Stable, because screens load their data in effects that depend on it.
  const showFailure = useCallback((error: unknown) => {
    setFailure(error instanceof Error ? error.message : String(error));
  }, []);

  useEffect(() => {
    let current = true;
    openSavedLibrary().then(
      (next) => {
        if (current) setScreen(next);
      },
      (error: unknown) => {
        if (current) showFailure(error);
      },
    );
    return () => {
      current = false;
    };
  }, [showFailure]);

  function retryOpeningSavedLibrary() {
    setFailure(undefined);
    openSavedLibrary().then(setScreen, showFailure);
  }

  function renderScreen() {
    switch (screen.kind) {
      case 'starting':
        return null;
      case 'welcome':
        return (
          <WelcomeScreen
            onOpened={(libraryPath) => {
              setFailure(undefined);
              setScreen({ kind: 'library', libraryPath });
            }}
            onFailure={showFailure}
          />
        );
      case 'libraryNotFound':
        return (
          <LibraryNotFoundScreen
            libraryPath={screen.libraryPath}
            onRetry={retryOpeningSavedLibrary}
            onChooseOther={() => {
              setScreen({ kind: 'welcome' });
            }}
          />
        );
      case 'library':
        return (
          <LibraryView
            libraryPath={screen.libraryPath}
            onBookOpened={(book, opened) => {
              setFailure(undefined);
              readingScreen(screen.libraryPath, book, opened).then(setScreen, showFailure);
            }}
            onShowArchive={() => {
              setFailure(undefined);
              setScreen({ kind: 'archive', libraryPath: screen.libraryPath });
            }}
            onFailure={showFailure}
          />
        );
      case 'archive':
        return (
          <ArchiveView
            onBackToLibrary={() => {
              setFailure(undefined);
              setScreen({ kind: 'library', libraryPath: screen.libraryPath });
            }}
            onFailure={showFailure}
          />
        );
      case 'reading':
        return (
          <ReadingView
            book={screen.book}
            opened={screen.opened}
            workspaceWidth={screen.workspaceWidth}
            collapsedSidePanels={screen.collapsedSidePanels}
            onBackToLibrary={() => {
              setFailure(undefined);
              setScreen({ kind: 'library', libraryPath: screen.libraryPath });
            }}
            onFailure={showFailure}
          />
        );
    }
  }

  return (
    <>
      {failure !== undefined && (
        <p className="failure" role="alert">
          Etwas ist schiefgegangen: {failure}
        </p>
      )}
      {renderScreen()}
    </>
  );
}
