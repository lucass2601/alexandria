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

/**
 * Result of adding a book file to the library, or of replacing a book's file with it. Except for
 * `added` and `replaced`, nothing was changed; the chosen file is never changed.
 */
export type BookAddition =
  | { status: 'added'; book: BookSummary }
  /**
   * The book was in the archive: its note folder and book data, with the reading progress, came
   * back from the archive entry, and the file is its local copy now.
   */
  | { status: 'restoredFromArchive'; book: BookSummary }
  /** The file replaced the local copy of a book with the same book ID, after the reader agreed. */
  | { status: 'replaced'; book: BookSummary }
  /** The local copy of the book on this machine is this very file. */
  | { status: 'alreadyExists'; book: BookSummary }
  /**
   * The file has the book ID of a book in the library, but this machine's copy of it is another
   * file (e.g. a corrected edition). Replacing it needs the reader's consent.
   */
  | { status: 'sameBookIdOtherFile'; book: BookSummary; filePath: string }
  /** No EPUB: no ZIP file, or no `mimetype`, `container.xml` or readable package. */
  | { status: 'unsupportedFormat' }
  /** The EPUB is copy-protected (DRM); Alexandria cannot show it. */
  | { status: 'copyProtected' };

/**
 * Result of supplying the missing file of a book on this machine, e.g. on a second machine of a
 * synced library. Except for `supplied`, nothing was changed; the chosen file is never changed.
 */
export type BookFileSupplying =
  /** The file is the book's local copy now; note folder and reading progress are as they were. */
  | { status: 'supplied'; book: BookSummary }
  /**
   * The file belongs to another book: it has another book ID, or it has no identifier and is no
   * known file of the book.
   */
  | { status: 'otherBook' }
  /** This machine has a local copy of the book already, e.g. added in the meantime. */
  | { status: 'alreadyOnThisMachine'; book: BookSummary }
  /** No EPUB: no ZIP file, or no `mimetype`, `container.xml` or readable package. */
  | { status: 'unsupportedFormat' }
  /** The EPUB is copy-protected (DRM); Alexandria cannot show it. */
  | { status: 'copyProtected' };

/**
 * What happens to the note folder and the book data of a book the reader removes. The reader
 * always chooses: Alexandria never deletes notes on its own.
 */
export type BookRemovalMode =
  /** Both move into an entry of the archive, with the date of archiving. */
  | 'archiveNotes'
  /** Both move to the system trash. */
  | 'deleteEverything';

/** An archive entry as the archive view lists it. */
export interface ArchiveEntrySummary {
  /** Identifies the archive entry in the library: the name of its folder in `archive/`. */
  entryId: string;
  title: string;
  /** All authors, joined with a comma. Empty if the book names none. */
  author: string;
  /** When the book was removed and archived (ISO 8601). */
  archivedAt: string;
}

/** Result of restoring an archive entry. */
export type ArchiveEntryRestoring =
  /** Note folder and book data are back in the library; the entry is gone from the archive. */
  | { status: 'restored'; book: BookSummary }
  /** A book with the entry's book ID is in the library already. Nothing was changed. */
  | { status: 'bookInLibrary'; book: BookSummary }
  /** There is no such archive entry, e.g. it was restored or deleted on another machine. */
  | { status: 'notFound' };

/** A book opened for reading. */
export interface OpenedBook {
  status: 'opened';
  /** The content of the book's local copy, an EPUB file. */
  content: Uint8Array;
  /** Where the reader left off; `undefined` for a book never read. */
  readingProgress: ReadingProgress | undefined;
  /** The note of this book opened last, on any machine; `undefined` if none was opened yet. */
  lastOpenNote: NotePath | undefined;
}

/**
 * Where a note or subfolder lies in the note folder of its book: the names from the note folder
 * down to it, joined with `/` on every system (e.g. `Figuren/Hans Castorp.md`). The note folder
 * itself is the empty path.
 */
export type NotePath = string;

/** A subfolder or note in the note tree of a book. */
export type NoteTreeEntry =
  | { kind: 'folder'; name: string; path: NotePath; entries: NoteTreeEntry[] }
  /** A Markdown file; `name` includes its extension `.md`. */
  | { kind: 'note'; name: string; path: NotePath };

/**
 * Something in the note tree the reader acts on: a subfolder, a note, or the note folder itself,
 * which the free area of the tree stands for.
 */
export type NoteTreeTarget =
  { kind: 'folder'; path: NotePath } | { kind: 'note'; path: NotePath } | { kind: 'noteFolder' };

/**
 * What the reader can choose in the menu of the note tree that the renderer carries out. Renaming
 * and deleting are offered for subfolders and notes only, not for the free area.
 */
export type NoteTreeCommand = 'newNote' | 'newFolder' | 'rename' | 'delete';

/** The reader chose a command in the menu of the note tree (see `showNoteTreeMenu`). */
export interface NoteTreeMenuChoice {
  bookId: string;
  /** What the reader right-clicked. */
  target: NoteTreeTarget;
  command: NoteTreeCommand;
}

/** Result of creating a note or subfolder in the note tree. */
export type NoteTreeCreation =
  | { status: 'created'; path: NotePath }
  /** Windows or macOS would not accept the name, or the entry would be hidden. Nothing was created. */
  | { status: 'invalidName' }
  /** The folder already holds an entry of that name. Nothing was created. */
  | { status: 'nameTaken' };

/** Result of renaming a note or subfolder in the note tree. */
export type NoteTreeRenaming =
  /** Renamed; `path` is where the entry is now. The same path if the name did not change. */
  | { status: 'renamed'; path: NotePath }
  /** Windows or macOS would not accept the name, or the entry would be hidden. Nothing changed. */
  | { status: 'invalidName' }
  /** The folder of the entry already holds another one of that name. Nothing changed. */
  | { status: 'nameTaken' }
  /** The entry is gone, e.g. deleted or moved outside Alexandria. */
  | { status: 'notFound' };

/** Result of moving a note or subfolder into another folder of the note tree. */
export type NoteTreeMoving =
  /**
   * Moved; `path` is where the entry is now. The same path if it lay in that folder already, and
   * nothing changed.
   */
  | { status: 'moved'; path: NotePath }
  /** The folder already holds an entry of that name, in any letter case. Nothing changed. */
  | { status: 'nameTaken' }
  /** A folder cannot go into itself or into one of its subfolders. Nothing changed. */
  | { status: 'intoItself' }
  /** The entry or the folder is gone, e.g. deleted or moved outside Alexandria. Nothing changed. */
  | { status: 'notFound' };

/** Result of moving a note or subfolder of the note tree to the system trash. */
export type NoteTreeTrashing =
  /** In the trash, a subfolder with everything in it. */
  | { status: 'trashed' }
  /** The entry is gone, e.g. deleted or moved outside Alexandria. Nothing changed. */
  | { status: 'notFound' };

/**
 * Identifies one content of a note file (a hash of it). Saving a note names the version it
 * changes, so that a change made outside Alexandria in the meantime is never overwritten silently.
 */
export type NoteVersion = string;

/** Result of opening a note. */
export type NoteOpening =
  | { status: 'opened'; content: string; version: NoteVersion }
  /** The note is gone, e.g. deleted or moved outside Alexandria. */
  | { status: 'notFound' };

/** Result of saving a note. */
export type NoteSaving =
  /** Written; the next save of the note names `version`. */
  | { status: 'saved'; version: NoteVersion }
  /**
   * The file is no longer the version the save named: it was changed outside Alexandria. Nothing
   * was written. Gives the file's content, and its version for overwriting it after all.
   */
  | { status: 'conflict'; content: string; version: NoteVersion }
  /** The note is gone, e.g. deleted or moved outside Alexandria. It was not created again. */
  | { status: 'notFound' };

/**
 * An image as data, e.g. pasted from the clipboard, to become a file in the note folder.
 */
export interface NoteImageData {
  /** The bytes of the image file, as they are written. */
  content: Uint8Array;
  /** The extension of the image file, without the dot, e.g. `png`. */
  extension: string;
}

/** Result of creating an image file in the note folder of a book. */
export type NoteImageCreation =
  /** The image file is at `path`. */
  | { status: 'created'; path: NotePath }
  /** The data is of a type a note cannot show. Nothing was written. */
  | { status: 'notAnImage' }
  /**
   * Writing failed, e.g. because the folder is read-only or gone. Nothing was written: no half
   * file is left behind.
   */
  | { status: 'writeFailed' };

/** A change in the watched note folder of a book, made outside Alexandria. */
export type NoteFolderChange =
  /** Something in the note folder changed; the note tree may look different now. */
  | { kind: 'noteTreeChanged'; bookId: string }
  /** The open note was changed outside Alexandria; gives its new content and version. */
  | {
      kind: 'noteChangedOutside';
      bookId: string;
      note: NotePath;
      content: string;
      version: NoteVersion;
    }
  /** The open note was deleted or moved outside Alexandria. */
  | { kind: 'noteRemovedOutside'; bookId: string; note: NotePath };

/** Result of opening a book for reading. */
export type BookToRead =
  | OpenedBook
  /** The book is in the library, but this machine has no copy of it. */
  | { status: 'notOnThisMachine' };

/**
 * A side panel of the reading view the reader can collapse: the rail with the table of contents
 * on the left, or the note tree in the workspace.
 */
export type SidePanel = 'rail' | 'noteTree';

/** Every {@link SidePanel}. */
export const sidePanels: readonly SidePanel[] = ['rail', 'noteTree'];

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
  /**
   * Replaces the local copy of a book with another file of the same book ID, after the reader
   * agreed (see `sameBookIdOtherFile`). Keeps note folder and reading progress.
   *
   * @param filePath The file {@link chooseBookToAdd} reported.
   */
  replaceBook(filePath: string): Promise<BookAddition>;
  /**
   * Lets the reader choose the file of a book that is in the library but not on this machine, and
   * makes it the book's local copy if it belongs to the book.
   */
  chooseMissingBookFile(bookId: string): Promise<BookFileSupplying | DialogCanceled>;
  /** The books of the open library, most recently opened first, never opened ones last. */
  listBooks(): Promise<BookSummary[]>;
  /** Opens a book of the open library for reading and sets its "last opened". */
  openBook(bookId: string): Promise<BookToRead>;
  /**
   * Removes a book from the library, on every machine, and deletes its local copy. Its note
   * folder and book data go to the archive or the trash, as the reader chose.
   */
  removeBook(bookId: string, mode: BookRemovalMode): Promise<void>;
  /** The archive entries of the open library, archived last first. */
  listArchive(): Promise<ArchiveEntrySummary[]>;
  /**
   * Moves note folder and book data of an archive entry back into the library. The book is listed
   * again, with its reading progress, and is on this machine once the reader adds its file.
   */
  restoreArchiveEntry(entryId: string): Promise<ArchiveEntryRestoring>;
  /** Moves an archive entry with its notes to the system trash. Does nothing if it is gone. */
  deleteArchiveEntry(entryId: string): Promise<void>;
  /**
   * Saves the reading progress of a book while the reader reads: at once if nothing was saved
   * for a few seconds, otherwise held back and saved a few seconds later.
   */
  saveReadingProgress(bookId: string, progress: ReadingProgress): Promise<void>;
  /** Saves held back reading progress at once, e.g. when the reader leaves the reading view. */
  flushReadingProgress(): Promise<void>;

  /** The subfolders and notes in the note folder of a book, folders first, each by name. */
  readNoteTree(bookId: string): Promise<NoteTreeEntry[]>;
  /** Creates an empty note in a folder of the note tree; adds `.md` to the name if missing. */
  createNote(bookId: string, folder: NotePath, name: string): Promise<NoteTreeCreation>;
  /** Creates an empty subfolder in a folder of the note tree. */
  createNoteSubfolder(bookId: string, folder: NotePath, name: string): Promise<NoteTreeCreation>;
  /**
   * Renames a note or subfolder of the note tree; for a note, `name` is without `.md`. Refuses
   * a name another entry of its folder has in any letter case. The open note and the last open
   * note follow, also when a folder they lie in is renamed.
   */
  renameNoteTreeEntry(bookId: string, entry: NotePath, name: string): Promise<NoteTreeRenaming>;
  /**
   * Moves a note or subfolder, with everything in it, into another folder of the note tree; `''`
   * is the note folder itself. Refuses a name another entry of that folder has in any letter case.
   * The open note and the last open note follow, also when a folder they lie in is moved.
   */
  moveNoteTreeEntry(bookId: string, entry: NotePath, folder: NotePath): Promise<NoteTreeMoving>;
  /**
   * The number of files in a subfolder of the note tree, in all its subfolders too, also those
   * that are no notes; hidden ones (starting with a dot) are not counted. `undefined` if the
   * folder is gone.
   */
  countFilesInNoteTreeFolder(bookId: string, folder: NotePath): Promise<number | undefined>;
  /**
   * Moves a note or subfolder of the note tree to the system trash, a subfolder with everything in
   * it. If the last open note was in it, the book opens without one next time.
   */
  trashNoteTreeEntry(bookId: string, entry: NotePath): Promise<NoteTreeTrashing>;
  /** Reads a note and remembers it as the book's last open note. */
  openNote(bookId: string, note: NotePath): Promise<NoteOpening>;
  /**
   * Writes the content of a note if the file still is the given version. Never creates a note
   * that is gone.
   */
  saveNote(
    bookId: string,
    note: NotePath,
    content: string,
    expectedVersion: NoteVersion,
  ): Promise<NoteSaving>;
  /**
   * Creates an image file from data (e.g. pasted from the clipboard) in a folder of the note folder
   * of the book opened for reading: `Bild <JJJJ-MM-TT HHMM>.<extension>`, with ` (2)`, ` (3)` … if
   * the name is taken. Never overwrites a file.
   */
  createNoteImage(
    bookId: string,
    folder: NotePath,
    image: NoteImageData,
  ): Promise<NoteImageCreation>;
  /**
   * Takes an image file of the reader (e.g. dragged in from the file explorer), given by its
   * absolute path (see {@link AlexandriaFiles.pathOfFile}), into a folder of the note folder of the
   * book opened for reading: copies it under its own name, with ` (2)`, ` (3)` … if the name is
   * taken, or `Bild <JJJJ-MM-TT HHMM>.<extension>` if its name breaks the naming rules. A file
   * that lies in the folder already is not copied. The original stays; nothing is overwritten.
   */
  adoptNoteImageFile(bookId: string, folder: NotePath, file: string): Promise<NoteImageCreation>;
  /**
   * Watches the note folder of a book and reports its changes through
   * {@link AlexandriaEvents.onNoteFolderChange}, until another note folder is watched or watching
   * stops.
   */
  watchNoteFolder(bookId: string): Promise<void>;
  /** Stops watching the note folder. */
  stopWatchingNoteFolder(): Promise<void>;
  /**
   * Shows the system's context menu for something the reader right-clicked in the note tree of a
   * book. „Im Datei-Explorer zeigen“ (macOS: „Im Finder zeigen“) is carried out by the main
   * process; the other commands come back through {@link AlexandriaEvents.onNoteTreeMenuChoice}.
   * Resolves once the menu is shown.
   */
  showNoteTreeMenu(bookId: string, target: NoteTreeTarget): Promise<void>;
  /**
   * The folders of a book's note tree the reader collapsed on this machine; folders no longer
   * there are left out.
   */
  readCollapsedNoteFolders(bookId: string): Promise<NotePath[]>;
  /** Remembers on this machine which folders of a book's note tree the reader collapsed. */
  saveCollapsedNoteFolders(bookId: string, folders: NotePath[]): Promise<void>;

  /**
   * Opens a link from a book or a note that leads out of Alexandria in the system's browser or
   * mail program, if it is an `http`, `https` or `mailto` link. Any other link is ignored.
   *
   * @param href The link's target as the book or the note gives it.
   */
  openExternalLink(href: string): Promise<void>;

  /**
   * The width the reader gave the workspace in the reading view on this machine, in CSS pixels;
   * `undefined` until they set one.
   */
  readWorkspaceWidth(): Promise<number | undefined>;
  /** Remembers the width of the workspace on this machine, for all books. */
  saveWorkspaceWidth(width: number): Promise<void>;

  /** The side panels the reader collapsed in a wide window on this machine, for all books. */
  readCollapsedSidePanels(): Promise<SidePanel[]>;
  /** Remembers which side panels the reader collapsed in a wide window on this machine. */
  saveCollapsedSidePanels(panels: SidePanel[]): Promise<void>;
}

export type AlexandriaApiMethod = keyof AlexandriaApi;

/** Every method of {@link AlexandriaApi}; the type check below fails if one is missing. */
export const alexandriaApiMethods = [
  'openSavedLibrary',
  'chooseExistingLibrary',
  'chooseNewLibrary',
  'chooseBookToAdd',
  'replaceBook',
  'chooseMissingBookFile',
  'listBooks',
  'openBook',
  'removeBook',
  'listArchive',
  'restoreArchiveEntry',
  'deleteArchiveEntry',
  'saveReadingProgress',
  'flushReadingProgress',
  'readNoteTree',
  'createNote',
  'createNoteSubfolder',
  'renameNoteTreeEntry',
  'moveNoteTreeEntry',
  'countFilesInNoteTreeFolder',
  'trashNoteTreeEntry',
  'openNote',
  'saveNote',
  'createNoteImage',
  'adoptNoteImageFile',
  'watchNoteFolder',
  'stopWatchingNoteFolder',
  'showNoteTreeMenu',
  'readCollapsedNoteFolders',
  'saveCollapsedNoteFolders',
  'openExternalLink',
  'readWorkspaceWidth',
  'saveWorkspaceWidth',
  'readCollapsedSidePanels',
  'saveCollapsedSidePanels',
] as const satisfies readonly AlexandriaApiMethod[];

type MissingApiMethod = Exclude<AlexandriaApiMethod, (typeof alexandriaApiMethods)[number]>;
// If this line fails to compile, add the missing method name to `alexandriaApiMethods`.
export const allApiMethodsListed: [MissingApiMethod] extends [never] ? true : never = true;

/** IPC channel that carries one API method. */
export function apiChannel(method: AlexandriaApiMethod): string {
  return `alexandria:${method}`;
}

/**
 * What the renderer answers when the app is about to close: close it, or keep it open because the
 * reader canceled.
 */
export type CloseAnswer = 'close' | 'cancel';

/** What the preload script tells the renderer about files the reader gives it. */
export interface AlexandriaFiles {
  /**
   * Where a file the reader dragged into the window lies on this machine, as an absolute path;
   * `''` for a file that lies nowhere, e.g. one made in the window.
   */
  pathOfFile(file: File): string;
}

/** What the renderer learns from the main process, beside the API methods. */
export interface AlexandriaEvents {
  /**
   * Registers work that must be done before the app closes, such as saving what the reader has
   * not saved yet. When the reader closes the app, the main process waits for all registered
   * work. Returns a function that unregisters the work.
   */
  beforeClose(work: () => Promise<void>): () => void;
  /**
   * Registers a question whether the app may close, such as whether the reader's input may get
   * lost. It is asked when the reader closes the app, at the same time as the work registered with
   * {@link beforeClose}; the app stays open if any question answers `'cancel'`. A question that
   * shows the reader a warning calls `askingReader` first: the main process then waits for the
   * answer as long as the reader takes. Returns a function that unregisters the question.
   */
  askBeforeClose(question: (askingReader: () => void) => Promise<CloseAnswer>): () => void;
  /**
   * Registers a listener for changes in the watched note folder (see
   * {@link AlexandriaApi.watchNoteFolder}). Returns a function that unregisters it.
   */
  onNoteFolderChange(listener: (change: NoteFolderChange) => void): () => void;
  /**
   * Registers a listener for the reader asking to save at once („Speichern“ in the menu,
   * Strg/Cmd+S). Returns a function that unregisters it.
   */
  onSaveRequested(listener: () => void): () => void;
  /**
   * Registers a listener for the commands the reader chooses in the menu of the note tree (see
   * {@link AlexandriaApi.showNoteTreeMenu}). Returns a function that unregisters it.
   */
  onNoteTreeMenuChoice(listener: (choice: NoteTreeMenuChoice) => void): () => void;
}

/** The main process tells the renderer that the app is about to close. */
export const closeRequestedChannel = 'alexandria:closeRequested';
/**
 * The renderer shows the reader a warning before closing: the main process waits for the answer as
 * long as the reader takes.
 */
export const askingBeforeCloseChannel = 'alexandria:askingBeforeClose';
/** The renderer tells the main process whether the app may close, with a {@link CloseAnswer}. */
export const closeAnsweredChannel = 'alexandria:closeAnswered';
/** The main process tells the renderer of a change in the watched note folder. */
export const noteFolderChangedChannel = 'alexandria:noteFolderChanged';
/** The main process tells the renderer that the reader asked to save at once. */
export const saveRequestedChannel = 'alexandria:saveRequested';
/** The main process tells the renderer what the reader chose in the menu of the note tree. */
export const noteTreeMenuChosenChannel = 'alexandria:noteTreeMenuChosen';
