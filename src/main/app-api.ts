import { readFile } from 'node:fs/promises';
import type {
  AlexandriaApi,
  NoteFolderChange,
  NoteTreeMenuChoice,
  NoteTreeTarget,
} from '../shared/api';
import type { Library } from './library/library';
import { oneAfterTheOther } from './library/one-after-the-other';
import type { NoteTreeMenuItem } from './note-tree-menu';

/** The system dialogs the app needs. Each resolves to `undefined` if the reader cancels. */
export interface SystemDialogs {
  /** Asks the reader for a folder. */
  chooseFolder(purpose: 'existingLibrary' | 'newLibrary'): Promise<string | undefined>;
  /** Asks the reader for an EPUB file: to add it to the library, or for a book missing here. */
  chooseBookFile(purpose: 'bookToAdd' | 'missingBookFile'): Promise<string | undefined>;
}

/** The programs the system opens links with: the browser, the mail program. */
export interface SystemBrowser {
  /** Opens a URL in the program the system uses for its scheme. */
  open(url: string): Promise<void>;
}

/** The system's file manager: the file explorer on Windows, the Finder on macOS. */
export interface SystemFileManager {
  /** Opens the folder a file or folder lies in, with it selected. */
  showItem(path: string): void;
}

/** The context menus of the system. */
export interface SystemMenus {
  /**
   * Shows the menu of the note tree for what the reader right-clicked; calls `choose` if they
   * choose an item.
   */
  showNoteTreeMenu(target: NoteTreeTarget, choose: (item: NoteTreeMenuItem) => void): void;
}

/** What the main process tells the renderer beside the answers to its calls. */
export interface RendererEvents {
  noteFolderChanged(change: NoteFolderChange): void;
  noteTreeMenuChosen(choice: NoteTreeMenuChoice): void;
}

/** What the app API uses beside the library module. */
export interface AppApiSystem {
  dialogs: SystemDialogs;
  browser: SystemBrowser;
  fileManager: SystemFileManager;
  menus: SystemMenus;
  events: RendererEvents;
}

/**
 * The schemes of links from books that the system may open. Anything else, such as files,
 * scripts or the schemes of other apps, never leaves Alexandria.
 */
const schemesOpenedOutside = new Set(['http:', 'https:', 'mailto:']);

/** The API the renderer sees: the library module plus what it needs of the system. */
export function createAppApi(
  library: Library,
  { dialogs, browser, fileManager, menus, events }: AppApiSystem,
): AlexandriaApi {
  // The window watches one note folder at a time: that of the book it shows.
  let stopWatching: (() => void) | undefined;
  // Starting and stopping one after the other, so that a stop never overtakes the start before it.
  const watchingChange = oneAfterTheOther();

  function stopWatchingNow(): void {
    stopWatching?.();
    stopWatching = undefined;
  }

  /** Shows an entry of the note tree, or the note folder itself, in the system's file manager. */
  async function showInFileManager(bookId: string, target: NoteTreeTarget): Promise<void> {
    const entry = target.kind === 'noteFolder' ? '' : target.path;
    // Gone in the meantime, e.g. deleted outside Alexandria: there is nothing to show.
    const path = await library.locateNoteTreeEntry(bookId, entry);
    if (path !== undefined) fileManager.showItem(path);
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
      const file = await dialogs.chooseBookFile('bookToAdd');
      if (file === undefined) return { status: 'canceled' };
      return library.addBook(file);
    },

    replaceBook: (filePath) => library.replaceBook(filePath),

    async chooseMissingBookFile(bookId) {
      const file = await dialogs.chooseBookFile('missingBookFile');
      if (file === undefined) return { status: 'canceled' };
      return library.supplyBookFile(bookId, file);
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

    listArchive: () => library.listArchive(),
    restoreArchiveEntry: (entryId) => library.restoreArchiveEntry(entryId),
    deleteArchiveEntry: (entryId) => library.deleteArchiveEntry(entryId),

    saveReadingProgress: (bookId, progress) => library.saveReadingProgress(bookId, progress),
    flushReadingProgress: () => library.flushReadingProgress(),

    readNoteTree: (bookId) => library.readNoteTree(bookId),
    createNote: (bookId, folder, name) => library.createNote(bookId, folder, name),
    createNoteSubfolder: (bookId, folder, name) =>
      library.createNoteSubfolder(bookId, folder, name),
    renameNoteTreeEntry: (bookId, entry, name) => library.renameNoteTreeEntry(bookId, entry, name),
    moveNoteTreeEntry: (bookId, entry, folder) => library.moveNoteTreeEntry(bookId, entry, folder),
    countFilesInNoteTreeFolder: (bookId, folder) =>
      library.countFilesInNoteTreeFolder(bookId, folder),
    trashNoteTreeEntry: (bookId, entry) => library.trashNoteTreeEntry(bookId, entry),
    openNote: (bookId, note) => library.openNote(bookId, note),
    saveNote: (bookId, note, content, expectedVersion) =>
      library.saveNote(bookId, note, content, expectedVersion),
    createNoteImage: (bookId, folder, image) => library.createNoteImage(bookId, folder, image),
    adoptNoteImageFile: (bookId, folder, file) => library.adoptNoteImageFile(bookId, folder, file),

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

    showNoteTreeMenu(bookId, target) {
      menus.showNoteTreeMenu(target, (item) => {
        if (item === 'showInFileManager') {
          showInFileManager(bookId, target).catch((error: unknown) => {
            console.error('Showing an entry of the note tree in the file manager failed:', error);
          });
        } else {
          events.noteTreeMenuChosen({ bookId, target, command: item });
        }
      });
      return Promise.resolve();
    },
    readCollapsedNoteFolders: (bookId) => library.readCollapsedNoteFolders(bookId),
    saveCollapsedNoteFolders: (bookId, folders) =>
      library.saveCollapsedNoteFolders(bookId, folders),

    async openExternalLink(href) {
      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return; // Not a URL at all.
      }
      if (schemesOpenedOutside.has(url.protocol)) await browser.open(url.href);
    },

    readWorkspaceWidth: () => library.readWorkspaceWidth(),
    saveWorkspaceWidth: (width) => library.saveWorkspaceWidth(width),
    readCollapsedSidePanels: () => library.readCollapsedSidePanels(),
    saveCollapsedSidePanels: (panels) => library.saveCollapsedSidePanels(panels),
  };
}
