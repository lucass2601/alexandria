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
  /** Whether this machine has a local copy of the book. */
  availableOnThisMachine: boolean;
}

/** Result of adding a book file to the library. */
export type BookAddition =
  | { status: 'added'; book: BookSummary }
  /** This machine already has a copy of the book. Nothing was changed. */
  | { status: 'alreadyExists'; book: BookSummary };

/** Result of opening a book for reading. */
export type BookToRead =
  /** The content of the book's local copy, an EPUB file. */
  | { status: 'opened'; content: Uint8Array }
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
] as const satisfies readonly AlexandriaApiMethod[];

type MissingApiMethod = Exclude<AlexandriaApiMethod, (typeof alexandriaApiMethods)[number]>;
// If this line fails to compile, add the missing method name to `alexandriaApiMethods`.
export const allApiMethodsListed: [MissingApiMethod] extends [never] ? true : never = true;

/** IPC channel that carries one API method. */
export function apiChannel(method: AlexandriaApiMethod): string {
  return `alexandria:${method}`;
}
