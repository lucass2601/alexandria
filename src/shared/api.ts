// The typed interface between the renderer and the main process.
// The preload script exposes it as `window.alexandria`; the main process implements it.

/** Result of opening the library this machine remembers, at app start. */
export type SavedLibraryOpening =
  | { status: 'opened'; libraryPath: string }
  /** No library has been chosen on this machine yet (first start). */
  | { status: 'none' }
  /** A library is remembered, but its folder cannot be reached (e.g. the sync client is not ready). */
  | { status: 'unreachable'; libraryPath: string };

/** Result of opening a folder the reader chose as an existing library. */
export type ExistingLibraryOpening =
  | { status: 'opened'; libraryPath: string }
  /** The folder holds no library. Nothing was created in it. */
  | { status: 'notALibrary'; libraryPath: string };

/** Result of creating a new library in a folder the reader chose. */
export interface NewLibraryCreation {
  status: 'opened';
  libraryPath: string;
}

/** A book as the library view lists it. */
export interface BookSummary {
  bookId: string;
  title: string;
  /** All authors, joined with a comma. Empty if the book names none. */
  author: string;
  /** How far the reader got through the book, from 0 to 100; 0 for a book never read. */
  readingProgressPercent: number;
  /** Whether this machine has a local copy of the book. */
  availableOnThisMachine: boolean;
}

/** The place last read in a book. */
export interface ReadingProgress {
  /** The place, as an EPUB CFI. */
  cfi: string;
  /** How far through the book the place is, from 0 to 100. */
  percent: number;
}

/** Result of adding a book file to the library. */
export type BookAddition =
  | { status: 'added'; book: BookSummary }
  /** This machine already has a copy of the book. Nothing was changed. */
  | { status: 'alreadyExists'; book: BookSummary };

/** A book opened for reading. */
export interface OpenedBook {
  status: 'opened';
  /** The content of the book's local copy, an EPUB file. */
  content: Uint8Array;
  /** Where the reader left off; `undefined` for a book never read. */
  readingProgress: ReadingProgress | undefined;
}

/** Result of opening a book for reading. */
export type BookToRead =
  | OpenedBook
  /** The book is in the library, but this machine has no copy of it. */
  | { status: 'notOnThisMachine' };

/** The reader closed a system dialog without choosing anything. */
export interface DialogCanceled {
  status: 'canceled';
}

export interface AlexandriaApi {
  openSavedLibrary(): Promise<SavedLibraryOpening>;
  chooseExistingLibrary(): Promise<ExistingLibraryOpening | DialogCanceled>;
  chooseNewLibrary(): Promise<NewLibraryCreation | DialogCanceled>;
  /** Lets the reader choose an EPUB file and adds it to the open library. */
  chooseBookToAdd(): Promise<BookAddition | DialogCanceled>;
  /** The books of the open library, most recently opened first, never opened ones last. */
  listBooks(): Promise<BookSummary[]>;
  /** Opens a book of the open library for reading and sets its "last opened". */
  openBook(bookId: string): Promise<BookToRead>;
  /**
   * Saves the reading progress of a book while the reader reads: at once if nothing was saved
   * for a few seconds, otherwise held back and saved a few seconds later.
   */
  saveReadingProgress(bookId: string, progress: ReadingProgress): Promise<void>;
  /** Saves held back reading progress at once, e.g. when the reader leaves the reading view. */
  flushReadingProgress(): Promise<void>;
}

export type AlexandriaApiMethod = keyof AlexandriaApi;

/** Every method of {@link AlexandriaApi}; the type check below fails if one is missing. */
export const alexandriaApiMethods = [
  'openSavedLibrary',
  'chooseExistingLibrary',
  'chooseNewLibrary',
  'chooseBookToAdd',
  'listBooks',
  'openBook',
  'saveReadingProgress',
  'flushReadingProgress',
] as const satisfies readonly AlexandriaApiMethod[];

type MissingApiMethod = Exclude<AlexandriaApiMethod, (typeof alexandriaApiMethods)[number]>;
// If this line fails to compile, add the missing method name to `alexandriaApiMethods`.
export const allApiMethodsListed: [MissingApiMethod] extends [never] ? true : never = true;

/** IPC channel that carries one API method. */
export function apiChannel(method: AlexandriaApiMethod): string {
  return `alexandria:${method}`;
}

/** What the renderer learns from the main process, beside the API methods. */
export interface AlexandriaEvents {
  /**
   * Registers work that must be done before the app closes, such as saving what the reader has
   * not saved yet. When the reader closes the app, the main process waits for all registered
   * work, without asking the reader anything. Returns a function that unregisters the work.
   */
  beforeClose(work: () => Promise<void>): () => void;
}

/** The main process tells the renderer that the app is about to close. */
export const closeRequestedChannel = 'alexandria:closeRequested';
/** The renderer tells the main process that its work before closing is done. */
export const readyToCloseChannel = 'alexandria:readyToClose';
