import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import type {
  BookAddition,
  BookSummary,
  ExistingLibraryOpening,
  NewLibraryCreation,
  ReadingProgress,
  SavedLibraryOpening,
} from '../../shared/api';
import { readAllBookData, readBookData, writeBookData, type BookData } from './book-data';
import { fingerprintOf, newBookId } from './book-id';
import { readEpubMetadata } from './epub';
import { createLibraryFolders, isLibraryFolder } from './library-folder';
import { hasLocalCopy, localCopyPath, saveLocalCopy } from './local-copies';
import { readMachineSettings, updateMachineSettings } from './machine-settings';
import { createNoteFolder, findNoteFolder } from './note-folders';
import { throttledProgressSaving } from './reading-progress';

/** The time, and timers. */
export interface Clock {
  now(): Date;
  /** Runs an action once after a delay. Returns a function that cancels it. */
  setTimer(delayMilliseconds: number, action: () => void): () => void;
}

/** Everything the library module needs from the outside world. Tests replace these. */
export interface LibraryDependencies {
  /** The app data folder of this machine. Never synced. */
  appDataPath: string;
  /** Moves a file or folder to the system trash. */
  moveToTrash: (path: string) => Promise<void>;
  clock: Clock;
}

/** Result of opening a book for reading. */
export type BookOpening =
  | {
      status: 'opened';
      /** The local copy of the book. */
      bookPath: string;
      /** Where the reader left off, on any machine; `undefined` for a book never read. */
      readingProgress: ReadingProgress | undefined;
    }
  /** The book is in the library, but this machine has no copy of it. */
  | { status: 'notOnThisMachine' };

/**
 * The library module: all logic for the library, its books, the archive, reading progress
 * and notes. Runs in the main process; the renderer reaches it only through the preload API.
 *
 * Book operations work on the library opened last and fail while none is open.
 */
export interface Library {
  /** Opens the library this machine remembers. Never creates anything. */
  openSavedLibrary(): Promise<SavedLibraryOpening>;
  /** Opens a folder as an existing library and remembers it. Never creates anything. */
  openExistingLibrary(libraryPath: string): Promise<ExistingLibraryOpening>;
  /** Creates the library folders in the given folder, opens it and remembers it. */
  createNewLibrary(libraryPath: string): Promise<NewLibraryCreation>;

  /**
   * Adds an EPUB file: copies it into the app data folder and, unless the book is already in
   * the library (e.g. added on another machine), creates its book data file and note folder.
   * The file itself is never changed.
   */
  addBook(filePath: string): Promise<BookAddition>;
  /** The books of the library, most recently opened first, never opened ones last by title. */
  listBooks(): Promise<BookSummary[]>;
  /** Opens a book for reading: gives its local copy and reading progress, sets "last opened". */
  openBook(bookId: string): Promise<BookOpening>;

  /**
   * Saves the reading progress of a book while the reader reads: at once if nothing was saved
   * for a few seconds, otherwise held back and saved when that time has passed.
   */
  saveReadingProgress(bookId: string, progress: ReadingProgress): Promise<void>;
  /** Saves held back reading progress at once, e.g. when the reader leaves the reading view. */
  flushReadingProgress(): Promise<void>;
}

export function createLibrary(dependencies: LibraryDependencies): Library {
  const { appDataPath, clock } = dependencies;
  let openedLibraryPath: string | undefined;
  // One change of a book data file after the other, so that no change gets lost.
  let bookDataUpdates = Promise.resolve();
  const progressSaving = throttledProgressSaving(clock, async (bookId, readingProgress) => {
    await updateBookData(await openLibraryPath(), bookId, (book) => ({
      ...book,
      readingProgress,
    }));
  });

  async function open(libraryPath: string, remember: boolean): Promise<void> {
    if (remember) await updateMachineSettings(appDataPath, { libraryPath });
    openedLibraryPath = libraryPath;
  }

  async function openLibraryPath(): Promise<string> {
    if (openedLibraryPath === undefined) throw new Error('No library is open.');
    // Book operations must never recreate a library that has gone away.
    if (!(await isLibraryFolder(openedLibraryPath))) {
      throw new Error(`The library cannot be reached: ${openedLibraryPath}`);
    }
    return openedLibraryPath;
  }

  /**
   * Changes the data of a book in the library. Does nothing if the book is no longer in the
   * library (removed on another machine): a book never comes back by itself.
   */
  function updateBookData(
    libraryPath: string,
    bookId: string,
    change: (book: BookData) => BookData,
  ): Promise<BookData | undefined> {
    const update = bookDataUpdates.then(async () => {
      const book = await readBookData(libraryPath, bookId);
      if (book === undefined) return undefined;
      const changed = change(book);
      await writeBookData(libraryPath, changed);
      return changed;
    });
    bookDataUpdates = update.then(
      () => undefined,
      () => undefined,
    );
    return update;
  }

  async function summaryOf(book: BookData): Promise<BookSummary> {
    return {
      bookId: book.bookId,
      title: book.title,
      author: book.author,
      readingProgressPercent: book.readingProgress?.percent ?? 0,
      availableOnThisMachine: await hasLocalCopy(appDataPath, book.bookId),
    };
  }

  return {
    async openSavedLibrary() {
      openedLibraryPath = undefined;
      const { libraryPath } = await readMachineSettings(appDataPath);
      if (libraryPath === undefined) return { status: 'none' };
      if (!(await isLibraryFolder(libraryPath))) return { status: 'unreachable', libraryPath };
      await open(libraryPath, false);
      return { status: 'opened', libraryPath };
    },

    async openExistingLibrary(libraryPath) {
      if (!(await isLibraryFolder(libraryPath))) return { status: 'notALibrary', libraryPath };
      await open(libraryPath, true);
      return { status: 'opened', libraryPath };
    },

    async createNewLibrary(libraryPath) {
      await createLibraryFolders(libraryPath);
      await open(libraryPath, true);
      return { status: 'opened', libraryPath };
    },

    async addBook(filePath) {
      const libraryPath = await openLibraryPath();
      // Read once: the copy is exactly the content that was read and fingerprinted.
      const content = await readFile(filePath);
      const metadata = readEpubMetadata(content);
      const fingerprint = fingerprintOf(content);

      // A book without identifier is recognized by the fingerprint of a file known for it.
      const books = await readAllBookData(libraryPath);
      const known =
        metadata.identifier === undefined
          ? books.find((book) => book.fingerprints.includes(fingerprint))
          : books.find((book) => book.bookId === metadata.identifier);

      if (known && (await hasLocalCopy(appDataPath, known.bookId))) {
        return { status: 'alreadyExists', book: await summaryOf(known) };
      }

      const book: BookData = known
        ? { ...known, fingerprints: [...new Set([...known.fingerprints, fingerprint])] }
        : {
            bookId: metadata.identifier ?? newBookId(),
            title: metadata.title ?? basename(filePath, extname(filePath)),
            author: metadata.creators.join(', '),
            fingerprints: [fingerprint],
          };
      await saveLocalCopy(appDataPath, book.bookId, content);
      if ((await findNoteFolder(libraryPath, book.bookId)) === undefined) {
        await createNoteFolder(libraryPath, book.bookId, book.title);
      }
      // Written last: the book is part of the library once its book data file exists. A known
      // book's file only changes if this machine brought a file not known for it yet.
      if (!known?.fingerprints.includes(fingerprint)) {
        await writeBookData(libraryPath, book);
      }
      return { status: 'added', book: await summaryOf(book) };
    },

    async listBooks() {
      const books = await readAllBookData(await openLibraryPath());
      return Promise.all(books.sort(byLastOpenedThenTitle).map((book) => summaryOf(book)));
    },

    async openBook(bookId) {
      const libraryPath = await openLibraryPath();
      // The reader continues where they were, even if that place was still held back.
      await progressSaving.flush();
      const notInLibrary = new Error(`The book is not in the library: ${bookId}`);
      if ((await readBookData(libraryPath, bookId)) === undefined) throw notInLibrary;
      if (!(await hasLocalCopy(appDataPath, bookId))) return { status: 'notOnThisMachine' };
      const book = await updateBookData(libraryPath, bookId, (stored) => ({
        ...stored,
        lastOpenedAt: clock.now().toISOString(),
      }));
      if (book === undefined) throw notInLibrary;
      const { readingProgress } = book;
      return {
        status: 'opened',
        bookPath: localCopyPath(appDataPath, bookId),
        readingProgress: readingProgress && {
          cfi: readingProgress.cfi,
          percent: readingProgress.percent,
        },
      };
    },

    saveReadingProgress: (bookId, progress) => progressSaving.save(bookId, progress),

    flushReadingProgress: () => progressSaving.flush(),
  };
}

const titleOrder = new Intl.Collator('de');

/** Most recently opened first; never opened books last, ordered by title. */
function byLastOpenedThenTitle(a: BookData, b: BookData): number {
  return lastOpenedTime(b) - lastOpenedTime(a) || titleOrder.compare(a.title, b.title);
}

/** Milliseconds since 1970; 0 for a book never opened (or with an unreadable date). */
function lastOpenedTime(book: BookData): number {
  return book.lastOpenedAt === undefined ? 0 : Date.parse(book.lastOpenedAt) || 0;
}
