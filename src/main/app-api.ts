import { readFile } from 'node:fs/promises';
import type { AlexandriaApi, NoteFolderChange } from '../shared/api';
import type { Library } from './library/library';
import { oneAfterTheOther } from './library/one-after-the-other';

/** The system dialogs the app needs. Each resolves to `undefined` if the reader cancels. */
export interface SystemDialogs {
  /** Asks the reader for a folder. */
  chooseFolder(purpose: 'existingLibrary' | 'newLibrary'): Promise<string | undefined>;
  /** Asks the reader for an EPUB file to add to the library. */
  chooseBookFile(): Promise<string | undefined>;
}

/** What the main process tells the renderer beside the answers to its calls. */
export interface RendererEvents {
  noteFolderChanged(change: NoteFolderChange): void;
}

/** The API the renderer sees: the library module plus the system dialogs it needs. */
export function createAppApi(
  library: Library,
  dialogs: SystemDialogs,
  events: RendererEvents,
): AlexandriaApi {
  // The window watches one note folder at a time: that of the book it shows.
  let stopWatching: (() => void) | undefined;
  // Starting and stopping one after the other, so that a stop never overtakes the start before it.
  const watchingChange = oneAfterTheOther();

  function stopWatchingNow(): void {
    stopWatching?.();
    stopWatching = undefined;
  }

  return {
    openSavedLibrary: () => library.openSavedLibrary(),

    async chooseExistingLibrary() {
      const folder = await dialogs.chooseFolder('existingLibrary');
      if (folder === undefined) return { status: 'canceled' };
      return library.openExistingLibrary(folder);
    },

    async chooseNewLibrary() {
      const folder = await dialogs.chooseFolder('newLibrary');
      if (folder === undefined) return { status: 'canceled' };
      return library.createNewLibrary(folder);
    },

    async chooseBookToAdd() {
      const file = await dialogs.chooseBookFile();
      if (file === undefined) return { status: 'canceled' };
      return library.addBook(file);
    },

    listBooks: () => library.listBooks(),

    async openBook(bookId) {
      const opening = await library.openBook(bookId);
      if (opening.status !== 'opened') return opening;
      // The renderer is sandboxed and cannot read files: it gets the book's content.
      return {
        status: 'opened',
        content: await readFile(opening.bookPath),
        readingProgress: opening.readingProgress,
        lastOpenNote: opening.lastOpenNote,
      };
    },

    removeBook: (bookId, mode) => library.removeBook(bookId, mode),

    saveReadingProgress: (bookId, progress) => library.saveReadingProgress(bookId, progress),
    flushReadingProgress: () => library.flushReadingProgress(),

    readNoteTree: (bookId) => library.readNoteTree(bookId),
    createNote: (bookId, folder, name) => library.createNote(bookId, folder, name),
    createNoteSubfolder: (bookId, folder, name) =>
      library.createNoteSubfolder(bookId, folder, name),
    openNote: (bookId, note) => library.openNote(bookId, note),
    saveNote: (bookId, note, content, expectedVersion) =>
      library.saveNote(bookId, note, content, expectedVersion),

    watchNoteFolder: (bookId) =>
      watchingChange(async () => {
        stopWatchingNow();
        stopWatching = await library.watchNoteFolder(bookId, (change) => {
          events.noteFolderChanged(change);
        });
      }),

    stopWatchingNoteFolder: () =>
      watchingChange(() => {
        stopWatchingNow();
        return Promise.resolve();
      }),
  };
}
