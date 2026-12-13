import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import type {
  ArchiveEntryRestoring,
  ArchiveEntrySummary,
  BookAddition,
  BookFileSupplying,
  BookRemovalMode,
  BookSummary,
  ExistingLibraryOpening,
  NewLibraryCreation,
  NoteFolderChange,
  NoteImageCreation,
  NoteImageData,
  NoteOpening,
  NotePath,
  NoteSaving,
  NoteTreeCreation,
  NoteTreeEntry,
  NoteTreeMoving,
  NoteTreeRenaming,
  NoteTreeTrashing,
  NoteVersion,
  ReadingProgress,
  SavedLibraryOpening,
  SidePanel,
} from '../../shared/api';
import { isInEntry, movedPath } from '../../shared/note-tree-names';
import { archiveBook, findArchiveEntry, readArchive, restoreBook } from './archive';
import {
  bookDataFileOf,
  readAllBookData,
  readBookData,
  storageNamesOfBooksMaybeInLibrary,
  writeBookData,
  type BookData,
} from './book-data';
import { fingerprintOf, newBookId } from './book-id';
import { readEpub, type EpubMetadata } from './epub';
import { packEpubFolder } from './epub-folder';
import { watchFolder } from './folder-watch';
import { createLibraryFolders, isLibraryFolder } from './library-folder';
import {
  deleteLocalCopiesExcept,
  deleteLocalCopy,
  fingerprintOfLocalCopy,
  hasLocalCopy,
  localCopyPath,
  saveLocalCopy,
} from './local-copies';
import { readMachineSettings, updateMachineSettings } from './machine-settings';
import { createNoteFolder, findNoteFolder, isNoteFolderOf } from './note-folders';
import * as notes from './notes';
import { oneAfterTheOther } from './one-after-the-other';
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
      /** The note opened last, on any machine; `undefined` if none was opened yet. */
      lastOpenNote: NotePath | undefined;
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
  /**
   * Opens the library this machine remembers. Never creates anything. Silently deletes the local
   * copies of books removed from the library on another machine.
   */
  openSavedLibrary(): Promise<SavedLibraryOpening>;
  /**
   * Opens a folder as an existing library and remembers it. Never creates anything. Silently
   * deletes the local copies of books that are not in this library.
   */
  openExistingLibrary(libraryPath: string): Promise<ExistingLibraryOpening>;
  /** Creates the library folders in the given folder, opens it and remembers it. */
  createNewLibrary(libraryPath: string): Promise<NewLibraryCreation>;

  /**
   * Adds an EPUB file: copies it into the app data folder and, unless the book is already in
   * the library (e.g. added on another machine), restores it from the archive or, if it is not
   * archived either, creates its book data file and note folder.
   * Changes nothing if the file is no EPUB, is copy-protected, is this machine's copy of the book
   * already, or is another file of a book this machine has a copy of: replacing that copy needs
   * {@link replaceBook}. The file itself is never changed.
   */
  addBook(filePath: string): Promise<BookAddition>;
  /**
   * Like {@link addBook}, but another file of a book this machine has a copy of replaces that copy,
   * and becomes a known file of the book. Note folder and reading progress stay.
   */
  replaceBook(filePath: string): Promise<BookAddition>;
  /**
   * Supplies the file of a book in the library that this machine has no copy of, e.g. because it
   * was added on another machine: copies the file into the app data folder if it belongs to the
   * book, by its book ID or, without identifier, as a known file of the book. Note folder and
   * reading progress stay as they are. Changes nothing if the file belongs to another book, is no
   * EPUB or is copy-protected, or if this machine has a copy of the book already. Fails if the
   * book is not in the library. The file itself is never changed.
   */
  supplyBookFile(bookId: string, filePath: string): Promise<BookFileSupplying>;
  /** The books of the library, most recently opened first, never opened ones last by title. */
  listBooks(): Promise<BookSummary[]>;
  /**
   * Opens a book for reading: gives its local copy and reading progress, sets "last opened". If
   * the reader deleted its note folder outside Alexandria, silently creates a new, empty one.
   */
  openBook(bookId: string): Promise<BookOpening>;
  /**
   * Removes a book from the library, so it is gone on every machine, and deletes its local copy.
   * Its note folder and book data, with the latest reading progress, move into a new archive
   * entry or to the system trash; nothing is deleted for good. Other machines delete their local
   * copy when they next open the library.
   */
  removeBook(bookId: string, mode: BookRemovalMode): Promise<void>;

  /** The archive entries of the library, archived last first. They never expire. */
  listArchive(): Promise<ArchiveEntrySummary[]>;
  /**
   * Moves the note folder and the book data of an archive entry back into the library and removes
   * the entry, unless the book is in the library already. The note folder gets a free name by the
   * rules for new note folders. The book is on this machine once the reader adds its file.
   */
  restoreArchiveEntry(entryId: string): Promise<ArchiveEntryRestoring>;
  /** Moves an archive entry with its notes to the system trash. Does nothing if it is gone. */
  deleteArchiveEntry(entryId: string): Promise<void>;

  /**
   * Saves the reading progress of a book while the reader reads: at once if nothing was saved
   * for a few seconds, otherwise held back and saved when that time has passed.
   */
  saveReadingProgress(bookId: string, progress: ReadingProgress): Promise<void>;
  /** Saves held back reading progress at once, e.g. when the reader leaves the reading view. */
  flushReadingProgress(): Promise<void>;

  /**
   * The subfolders and notes in the note folder of a book, folders first, each by name. Entries
   * starting with a dot and files other than `.md` are left out.
   */
  readNoteTree(bookId: string): Promise<NoteTreeEntry[]>;
  /** Creates an empty note in a folder of the note tree; adds `.md` to the name if missing. */
  createNote(bookId: string, folder: NotePath, name: string): Promise<NoteTreeCreation>;
  /** Creates an empty subfolder in a folder of the note tree. */
  createNoteSubfolder(bookId: string, folder: NotePath, name: string): Promise<NoteTreeCreation>;
  /**
   * Renames a note or subfolder of the note tree; for a note, the reader types the name without
   * `.md`. Refuses a name another entry of its folder has in any letter case: nothing is ever
   * overwritten or numbered. A name only another letter case of the old one works on every system.
   * The open note and the last open note follow, also when a folder they lie in is renamed:
   * watching the note folder does not report the open note as removed.
   */
  renameNoteTreeEntry(bookId: string, entry: NotePath, name: string): Promise<NoteTreeRenaming>;
  /**
   * Moves a note or subfolder of the note tree into another of its folders (`''`: the note folder
   * itself), a subfolder with everything in it, also files that are no notes. Refuses a name
   * another entry of that folder has in any letter case, and a folder going into itself or one of
   * its subfolders. Moving an entry into the folder it lies in changes nothing. The open note and
   * the last open note follow, also when a folder they lie in is moved: watching the note folder
   * does not report the open note as removed.
   */
  moveNoteTreeEntry(bookId: string, entry: NotePath, folder: NotePath): Promise<NoteTreeMoving>;
  /**
   * The number of files in a subfolder of the note tree and in all its subfolders, also those that
   * are no notes, for asking the reader before it goes to the trash. Hidden files (starting with a
   * dot) and what lies in hidden folders are not counted. `undefined` if the folder is gone.
   */
  countFilesInNoteTreeFolder(bookId: string, folder: NotePath): Promise<number | undefined>;
  /**
   * Moves a note or subfolder of the note tree to the system trash, a subfolder with everything in
   * it, also files that are no notes. If the open note or the last open note was in it, it is no
   * longer: watching the note folder does not report it as removed, and the book opens without a
   * note next time.
   */
  trashNoteTreeEntry(bookId: string, entry: NotePath): Promise<NoteTreeTrashing>;
  /**
   * Reads a note and remembers it as the book's last open note. It is the book's open note from
   * now on: watching the note folder reports its changes.
   */
  openNote(bookId: string, note: NotePath): Promise<NoteOpening>;
  /**
   * Writes the content of a note if its file still is the expected version; otherwise writes
   * nothing and reports a conflict. Never creates a note that is gone.
   */
  saveNote(
    bookId: string,
    note: NotePath,
    content: string,
    expectedVersion: NoteVersion,
  ): Promise<NoteSaving>;
  /**
   * An image file in the note folder of the book opened for reading (the one {@link openBook}
   * opened last), for a note that shows it; `undefined` if there is none at the path. Never gives
   * a file that is no image (by extension), nor one outside that note folder, also not through a
   * link (symlink) leading out of it, nor anything of another book.
   */
  readNoteImage(bookId: string, image: NotePath): Promise<notes.NoteImage | undefined>;
  /**
   * Creates an image file from data (e.g. pasted from the clipboard) in a folder of the note tree of
   * the book opened for reading (the one {@link openBook} opened last), named after the time on the
   * clock: `Bild 2026-12-10 1430.png`, with ` (2)`, ` (3)` … if the name is taken in any letter
   * case. Never overwrites a file, also not one created at the same time, and never leaves a half
   * file behind. Refuses data of a type a note cannot show, a folder that is gone (also the whole
   * note folder, which is not created again) and one a link (symlink) leads out of the note folder.
   * Fails for another book and for paths that are no folder of the tree.
   */
  createNoteImage(
    bookId: string,
    folder: NotePath,
    image: NoteImageData,
  ): Promise<NoteImageCreation>;
  /**
   * Takes an image file of the reader (e.g. dragged in from the file explorer), given by its
   * absolute path, into a folder of the note tree of the book opened for reading (the one
   * {@link openBook} opened last). Copies it under its own name, with ` (2)`, ` (3)` … if the name
   * is taken in any letter case; the original stays where it is. A name that breaks the naming
   * rules gives the copy a name after the time on the clock, as {@link createNoteImage} does. A
   * file that lies in the folder already is not copied. Never overwrites a file and never leaves a
   * half file behind. Refuses files of a type a note cannot show (by extension), files that cannot
   * be read, a folder that is gone (also the whole note folder, which is not created again) and one
   * a link (symlink) leads out of the note folder. Fails for another book and for paths that are
   * no folder of the tree.
   */
  adoptNoteImageFile(bookId: string, folder: NotePath, file: string): Promise<NoteImageCreation>;
  /**
   * Where an entry of a book's note tree lies on this machine, for showing it in the file
   * explorer: a note, a subfolder, or the note folder itself (`''`). `undefined` if it is gone or
   * is no entry of the tree. Never creates a note folder the reader deleted.
   */
  locateNoteTreeEntry(bookId: string, entry: NotePath): Promise<string | undefined>;
  /**
   * Watches the note folder of a book, wherever the reader moves it, and reports changes made
   * outside Alexandria, bundled: that the note tree changed, and whether the book's open note
   * changed or went. Alexandria's own saving is not reported. Returns a function that stops it.
   */
  watchNoteFolder(
    bookId: string,
    onChange: (change: NoteFolderChange) => void,
  ): Promise<() => void>;

  /**
   * The width the reader gave the workspace in the reading view on this machine, in CSS pixels;
   * `undefined` until they set one.
   */
  readWorkspaceWidth(): Promise<number | undefined>;
  /**
   * Remembers the width of the workspace on this machine, for all books. It lives in the app data
   * folder: another machine of the same library keeps its own width.
   */
  saveWorkspaceWidth(width: number): Promise<void>;

  /**
   * The folders of a book's note tree the reader collapsed on this machine, as saved. Folders
   * that are no longer there are left out.
   */
  readCollapsedNoteFolders(bookId: string): Promise<NotePath[]>;
  /**
   * Remembers which folders of a book's note tree the reader collapsed, on this machine only: it
   * lives in the app data folder.
   */
  saveCollapsedNoteFolders(bookId: string, folders: readonly NotePath[]): Promise<void>;

  /**
   * The side panels the reader collapsed in a wide window on this machine, for all books; none
   * until they collapse one.
   */
  readCollapsedSidePanels(): Promise<SidePanel[]>;
  /**
   * Remembers which side panels the reader collapsed in a wide window, on this machine only: it
   * lives in the app data folder.
   */
  saveCollapsedSidePanels(panels: readonly SidePanel[]): Promise<void>;

  /** Whether the editor of a note checks the spelling on this machine: on until turned off. */
  readSpellcheck(): Promise<boolean>;
  /**
   * Remembers whether the editor of a note checks the spelling, on this machine only: it lives in
   * the app data folder.
   */
  saveSpellcheck(on: boolean): Promise<void>;
}

export function createLibrary(dependencies: LibraryDependencies): Library {
  const { appDataPath, moveToTrash, clock } = dependencies;
  let openedLibraryPath: string | undefined;
  // One change of a book data file after the other, so that no change gets lost.
  const bookDataUpdate = oneAfterTheOther();
  // One change of this machine's settings after the other, so that none undoes another.
  const machineSettingsAccess = oneAfterTheOther();
  // The book the reader reads: opened last with `openBook`, and not removed since.
  let bookOpenedForReading: string | undefined;
  // Where the note folders of books were last found, by book ID.
  const noteFolders = new Map<string, string>();
  // The open note of each book, by book ID, and the version Alexandria last read or wrote of it.
  // A different version on disk was made outside Alexandria.
  const openNotes = new Map<string, { note: NotePath; version: NoteVersion }>();
  // Saving the open note and checking it for changes outside, one after the other: otherwise a
  // check could see Alexandria's own save before it learned the new version.
  const noteAccess = oneAfterTheOther();
  const progressSaving = throttledProgressSaving(clock, async (bookId, readingProgress) => {
    await updateBookData(await openLibraryPath(), bookId, (book) => ({
      ...book,
      readingProgress,
    }));
  });

  async function open(libraryPath: string, remember: boolean): Promise<void> {
    if (remember) {
      await machineSettingsAccess(() =>
        updateMachineSettings(appDataPath, () => ({ libraryPath })),
      );
    }
    openedLibraryPath = libraryPath;
    bookOpenedForReading = undefined;
    noteFolders.clear();
    openNotes.clear();
  }

  /**
   * Deletes the local copies of books no longer in the library, e.g. removed on another machine.
   * Only tidying up: if it fails, the library opens all the same.
   */
  async function deleteLocalCopiesOfRemovedBooks(libraryPath: string): Promise<void> {
    try {
      const books = await storageNamesOfBooksMaybeInLibrary(libraryPath);
      await deleteLocalCopiesExcept(appDataPath, books);
    } catch (error) {
      console.error('Deleting the local copies of removed books failed:', error);
    }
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
    return bookDataUpdate(async () => {
      const book = await readBookData(libraryPath, bookId);
      if (book === undefined) return undefined;
      const changed = change(book);
      await writeBookData(libraryPath, changed);
      return changed;
    });
  }

  /**
   * The note folder of a book, found by its identity file wherever the reader moved it within
   * `notes/`. If the reader deleted it, a new, empty one is created (ADR 0003).
   */
  async function noteFolderOf(bookId: string): Promise<string> {
    const libraryPath = await openLibraryPath();
    const book = await readBookData(libraryPath, bookId);
    if (book === undefined) throw new Error(`The book is not in the library: ${bookId}`);
    const folder =
      (await existingNoteFolderOf(libraryPath, bookId)) ??
      (await createNoteFolder(libraryPath, book));
    noteFolders.set(bookId, folder);
    return folder;
  }

  /** The note folder of a book, wherever the reader moved it; `undefined` if they deleted it. */
  async function existingNoteFolderOf(
    libraryPath: string,
    bookId: string,
  ): Promise<string | undefined> {
    // Searching all of `notes/` on every save would be slow, and the folder rarely moves.
    const known = noteFolders.get(bookId);
    if (known !== undefined && (await isNoteFolderOf(known, bookId))) return known;
    return findNoteFolder(libraryPath, bookId);
  }

  /** How the open note of a book changed outside Alexandria, if it did. */
  async function outsideChangeOfOpenNote(
    bookId: string,
    noteFolder: string,
  ): Promise<NoteFolderChange | undefined> {
    const open = openNotes.get(bookId);
    if (open === undefined) return undefined;
    const { note } = open;
    const current = await notes.readNote(noteFolder, note);
    if (current === undefined) {
      openNotes.delete(bookId);
      return { kind: 'noteRemovedOutside', bookId, note };
    }
    if (current.version === open.version) return undefined;
    openNotes.set(bookId, { note, version: current.version });
    return { kind: 'noteChangedOutside', bookId, note, ...current };
  }

  /** Lets the last open note of a book follow when it or a folder it lies in moved. */
  async function moveLastOpenNote(bookId: string, from: NotePath, to: NotePath): Promise<void> {
    const libraryPath = await openLibraryPath();
    const { lastOpenNote } = (await readBookData(libraryPath, bookId)) ?? {};
    // Written only when it changes: renaming other entries touches no synced file.
    if (lastOpenNote === undefined || movedPath(lastOpenNote, from, to) === lastOpenNote) return;
    await updateBookData(libraryPath, bookId, (book) => ({
      ...book,
      ...(book.lastOpenNote !== undefined && {
        lastOpenNote: movedPath(book.lastOpenNote, from, to),
      }),
    }));
  }

  /**
   * Renames or moves an entry of a book's note tree with `change`. The open note and the last open
   * note follow the entry to where `movedTo` says it is now, also when they lie in a folder that
   * changed; `undefined` if it stayed where it was.
   */
  async function changeEntryPath<T>(
    bookId: string,
    entry: NotePath,
    change: (noteFolder: string) => Promise<T>,
    movedTo: (changed: T) => NotePath | undefined,
  ): Promise<T> {
    // Inside the queue of note access: a check of the open note never sees it half changed, and
    // never reports it removed outside.
    const changed = await noteAccess(async () => {
      const result = await change(await noteFolderOf(bookId));
      const to = movedTo(result);
      const open = openNotes.get(bookId);
      if (to !== undefined && open !== undefined) {
        openNotes.set(bookId, { ...open, note: movedPath(open.note, entry, to) });
      }
      return result;
    });
    const to = movedTo(changed);
    if (to !== undefined) await moveLastOpenNote(bookId, entry, to);
    return changed;
  }

  /** Forgets the last open note of a book if it lay in an entry of the note tree that went. */
  async function forgetLastOpenNoteIn(bookId: string, entry: NotePath): Promise<void> {
    const libraryPath = await openLibraryPath();
    const { lastOpenNote } = (await readBookData(libraryPath, bookId)) ?? {};
    // Written only when it changes: deleting other entries touches no synced file.
    if (lastOpenNote === undefined || !isInEntry(lastOpenNote, entry)) return;
    await updateBookData(libraryPath, bookId, (book) =>
      book.lastOpenNote !== undefined && isInEntry(book.lastOpenNote, entry)
        ? // Set, not left out: writing the book data keeps the fields it is not given.
          { ...book, lastOpenNote: undefined }
        : book,
    );
  }

  /**
   * Adds a book file to the library. If this machine already has another file of the book, it is
   * replaced only when `otherFile` says so; otherwise the reader is asked first.
   */
  async function addBookFile(
    filePath: string,
    otherFile: 'ask' | 'replace',
  ): Promise<BookAddition> {
    const libraryPath = await openLibraryPath();
    const reading = await readBookFile(filePath);
    if (reading.status !== 'readable') return { status: reading.status };
    const { file } = reading;
    const known = (await readAllBookData(libraryPath)).find((book) => isFileOf(file, book));

    if (known === undefined) {
      // The entry archived last: it holds the notes the reader had most recently.
      const archived = (await readArchive(libraryPath)).find((entry) => isFileOf(file, entry.book));
      if (archived !== undefined) {
        await saveLocalCopy(appDataPath, archived.book.bookId, file.content);
        const book = await bookDataUpdate(() =>
          restoreBook(libraryPath, archived, (stored) => withFingerprint(stored, file.fingerprint)),
        );
        return { status: 'restoredFromArchive', book: await summaryOf(book) };
      }

      const book: BookData = {
        bookId: file.metadata.identifier ?? newBookId(),
        title: file.metadata.title ?? basename(filePath, extname(filePath)),
        author: file.metadata.creators.join(', '),
        fingerprints: [file.fingerprint],
      };
      await saveLocalCopy(appDataPath, book.bookId, file.content);
      await createNoteFolder(libraryPath, book);
      // Written last: the book is part of the library once its book data file exists.
      await writeBookData(libraryPath, book);
      return { status: 'added', book: await summaryOf(book) };
    }

    // "The same file" is this machine's copy: another machine may have replaced the book's file.
    const localCopy = await fingerprintOfLocalCopy(appDataPath, known.bookId);
    if (localCopy === file.fingerprint) {
      return { status: 'alreadyExists', book: await summaryOf(known) };
    }
    if (localCopy !== undefined && otherFile === 'ask') {
      return { status: 'sameBookIdOtherFile', book: await summaryOf(known), filePath };
    }
    // This machine had no copy yet (the book was added on another machine), or the reader agreed
    // to replace it.
    const book = await saveAsLocalCopy(libraryPath, known, file);
    return {
      status: localCopy === undefined ? 'added' : 'replaced',
      book: await summaryOf(book),
    };
  }

  /**
   * Makes a file of a book in the library the book's local copy on this machine, and one of its
   * known files. Note folder and reading progress stay as they are; a deleted note folder is
   * created again.
   */
  async function saveAsLocalCopy(
    libraryPath: string,
    known: BookData,
    file: BookFile,
  ): Promise<BookData> {
    await saveLocalCopy(appDataPath, known.bookId, file.content);
    const book = known.fingerprints.includes(file.fingerprint)
      ? known
      : await updateBookData(libraryPath, known.bookId, (stored) =>
          withFingerprint(stored, file.fingerprint),
        );
    if (book === undefined) throw new Error(`The book is not in the library: ${known.bookId}`);
    await noteFolderOf(book.bookId);
    return book;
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
      const { libraryPath } = await machineSettingsAccess(() => readMachineSettings(appDataPath));
      if (libraryPath === undefined) return { status: 'none' };
      if (!(await isLibraryFolder(libraryPath))) return { status: 'unreachable', libraryPath };
      await open(libraryPath, false);
      await deleteLocalCopiesOfRemovedBooks(libraryPath);
      return { status: 'opened', libraryPath };
    },

    async openExistingLibrary(libraryPath) {
      if (!(await isLibraryFolder(libraryPath))) return { status: 'notALibrary', libraryPath };
      await open(libraryPath, true);
      await deleteLocalCopiesOfRemovedBooks(libraryPath);
      return { status: 'opened', libraryPath };
    },

    async createNewLibrary(libraryPath) {
      await createLibraryFolders(libraryPath);
      await open(libraryPath, true);
      return { status: 'opened', libraryPath };
    },

    addBook: (filePath) => addBookFile(filePath, 'ask'),

    replaceBook: (filePath) => addBookFile(filePath, 'replace'),

    async supplyBookFile(bookId, filePath) {
      const libraryPath = await openLibraryPath();
      const book = await readBookData(libraryPath, bookId);
      if (book === undefined) throw new Error(`The book is not in the library: ${bookId}`);
      const reading = await readBookFile(filePath);
      if (reading.status !== 'readable') return { status: reading.status };
      if (!isFileOf(reading.file, book)) return { status: 'otherBook' };
      // Replacing a local copy is for "add book", after the reader agreed.
      if (await hasLocalCopy(appDataPath, bookId)) {
        return { status: 'alreadyOnThisMachine', book: await summaryOf(book) };
      }
      const supplied = await saveAsLocalCopy(libraryPath, book, reading.file);
      return { status: 'supplied', book: await summaryOf(supplied) };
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
      // The reader finds the note folder right away, also when they deleted it (ADR 0003).
      await noteFolderOf(bookId);
      bookOpenedForReading = bookId;
      const { readingProgress, lastOpenNote } = book;
      return {
        status: 'opened',
        bookPath: localCopyPath(appDataPath, bookId),
        readingProgress: readingProgress && {
          cfi: readingProgress.cfi,
          percent: readingProgress.percent,
        },
        lastOpenNote,
      };
    },

    async removeBook(bookId, mode) {
      const libraryPath = await openLibraryPath();
      // The archive keeps the place the reader reached last, even if it was still held back.
      await progressSaving.flush();
      // Inside the queue of book data changes, so that none of them brings the book back.
      await bookDataUpdate(async () => {
        const book = await readBookData(libraryPath, bookId);
        // Removed already, e.g. on another machine.
        if (book === undefined) return;
        const noteFolder = await existingNoteFolderOf(libraryPath, bookId);
        switch (mode) {
          case 'archiveNotes':
            await archiveBook(libraryPath, book, noteFolder, clock.now());
            break;
          case 'deleteEverything':
            // The book data first: then the book is out of the library, whatever happens next.
            await moveToTrash(bookDataFileOf(libraryPath, bookId));
            if (noteFolder !== undefined) await moveToTrash(noteFolder);
            break;
        }
      });
      noteFolders.delete(bookId);
      openNotes.delete(bookId);
      if (bookOpenedForReading === bookId) bookOpenedForReading = undefined;
      await deleteLocalCopy(appDataPath, bookId);
    },

    async listArchive() {
      const entries = await readArchive(await openLibraryPath());
      return entries.map(({ entryId, book, archivedAt }) => ({
        entryId,
        title: book.title,
        author: book.author,
        archivedAt,
      }));
    },

    async restoreArchiveEntry(entryId) {
      const libraryPath = await openLibraryPath();
      // Inside the queue of book data changes: no other change sees the book half restored.
      return bookDataUpdate(async (): Promise<ArchiveEntryRestoring> => {
        const entry = await findArchiveEntry(libraryPath, entryId);
        if (entry === undefined) return { status: 'notFound' };
        // E.g. added again on another machine before the archive was synced.
        const inLibrary = await readBookData(libraryPath, entry.book.bookId);
        if (inLibrary !== undefined) {
          return { status: 'bookInLibrary', book: await summaryOf(inLibrary) };
        }
        const book = await restoreBook(libraryPath, entry, (stored) => stored);
        return { status: 'restored', book: await summaryOf(book) };
      });
    },

    async deleteArchiveEntry(entryId) {
      const entry = await findArchiveEntry(await openLibraryPath(), entryId);
      if (entry !== undefined) await moveToTrash(entry.path);
    },

    saveReadingProgress: (bookId, progress) => progressSaving.save(bookId, progress),

    flushReadingProgress: () => progressSaving.flush(),

    readNoteTree: async (bookId) => notes.readNoteTree(await noteFolderOf(bookId)),

    createNote: async (bookId, folder, name) =>
      notes.createNote(await noteFolderOf(bookId), folder, name),

    createNoteSubfolder: async (bookId, folder, name) =>
      notes.createNoteSubfolder(await noteFolderOf(bookId), folder, name),

    renameNoteTreeEntry: (bookId, entry, name) =>
      changeEntryPath(
        bookId,
        entry,
        (noteFolder) => notes.renameEntry(noteFolder, entry, name),
        (renaming) => (renaming.status === 'renamed' ? renaming.path : undefined),
      ),

    moveNoteTreeEntry: (bookId, entry, folder) =>
      changeEntryPath(
        bookId,
        entry,
        (noteFolder) => notes.moveEntry(noteFolder, entry, folder),
        (moving) => (moving.status === 'moved' ? moving.path : undefined),
      ),

    countFilesInNoteTreeFolder: async (bookId, folder) =>
      notes.countFilesIn(await noteFolderOf(bookId), folder),

    async trashNoteTreeEntry(bookId, entry) {
      // Inside the queue of note access: a check of the open note never reports it removed outside.
      const trashing = await noteAccess(async (): Promise<NoteTreeTrashing> => {
        const path = await notes.locateEntryToRemove(await noteFolderOf(bookId), entry);
        if (path === undefined) return { status: 'notFound' };
        await moveToTrash(path);
        const open = openNotes.get(bookId);
        if (open !== undefined && isInEntry(open.note, entry)) openNotes.delete(bookId);
        return { status: 'trashed' };
      });
      if (trashing.status === 'trashed') await forgetLastOpenNoteIn(bookId, entry);
      return trashing;
    },

    async openNote(bookId, note) {
      const read = await noteAccess(async () => {
        const opened = await notes.readNote(await noteFolderOf(bookId), note);
        if (opened !== undefined) openNotes.set(bookId, { note, version: opened.version });
        return opened;
      });
      if (read === undefined) return { status: 'notFound' };
      // Written only when it changes, so that switching back and forth touches no synced file.
      const libraryPath = await openLibraryPath();
      if ((await readBookData(libraryPath, bookId))?.lastOpenNote !== note) {
        await updateBookData(libraryPath, bookId, (book) => ({ ...book, lastOpenNote: note }));
      }
      return { status: 'opened', ...read };
    },

    saveNote: (bookId, note, content, expectedVersion) =>
      noteAccess(async () => {
        const saving = await notes.writeNote(
          await noteFolderOf(bookId),
          note,
          content,
          expectedVersion,
        );
        if (openNotes.get(bookId)?.note === note) {
          // A conflict gives the reader the file's version: it is no news to them any more.
          if (saving.status === 'notFound') openNotes.delete(bookId);
          else openNotes.set(bookId, { note, version: saving.version });
        }
        return saving;
      }),

    async readNoteImage(bookId, image) {
      if (bookId !== bookOpenedForReading) return undefined;
      // Showing an image never creates a note folder the reader deleted.
      const noteFolder = await existingNoteFolderOf(await openLibraryPath(), bookId);
      if (noteFolder === undefined) return undefined;
      return notes.readNoteImage(noteFolder, image);
    },

    async createNoteImage(bookId, folder, image) {
      if (bookId !== bookOpenedForReading) {
        throw new Error(`The book is not opened for reading: ${bookId}`);
      }
      // Pasting an image never creates a note folder the reader deleted.
      const noteFolder = await existingNoteFolderOf(await openLibraryPath(), bookId);
      if (noteFolder === undefined) return { status: 'writeFailed' };
      return notes.createImage(noteFolder, folder, image, clock.now());
    },

    async adoptNoteImageFile(bookId, folder, file) {
      if (bookId !== bookOpenedForReading) {
        throw new Error(`The book is not opened for reading: ${bookId}`);
      }
      // Dropping an image never creates a note folder the reader deleted.
      const noteFolder = await existingNoteFolderOf(await openLibraryPath(), bookId);
      if (noteFolder === undefined) return { status: 'writeFailed' };
      return notes.adoptImageFile(noteFolder, folder, file, clock.now());
    },

    async watchNoteFolder(bookId, onChange) {
      let watching = true;
      let watchedFolder = await noteFolderOf(bookId);
      let stopWatchingFolder = watchFolder(watchedFolder, changed);

      // Reports a bundle of changes as a whole: first how the open note changed, then the tree.
      function changed() {
        if (!watching) return;
        noteAccess(async () => {
          // The reader may have moved or deleted the whole note folder.
          const noteFolder = await noteFolderOf(bookId);
          if (watching && noteFolder !== watchedFolder) {
            stopWatchingFolder();
            watchedFolder = noteFolder;
            stopWatchingFolder = watchFolder(noteFolder, changed);
          }
          return outsideChangeOfOpenNote(bookId, noteFolder);
        })
          .then(
            (change) => {
              if (watching && change !== undefined) onChange(change);
            },
            (error: unknown) => {
              console.error(`Checking the notes of ${bookId} failed:`, error);
            },
          )
          .finally(() => {
            if (watching) onChange({ kind: 'noteTreeChanged', bookId });
          });
      }

      return () => {
        watching = false;
        stopWatchingFolder();
      };
    },

    async locateNoteTreeEntry(bookId, entry) {
      const noteFolder = await existingNoteFolderOf(await openLibraryPath(), bookId);
      if (noteFolder === undefined) return undefined;
      return notes.locateEntry(noteFolder, entry);
    },

    readWorkspaceWidth: async () =>
      (await machineSettingsAccess(() => readMachineSettings(appDataPath))).workspaceWidth,

    saveWorkspaceWidth: (width) =>
      machineSettingsAccess(() =>
        updateMachineSettings(appDataPath, () => ({ workspaceWidth: width })),
      ),

    async readCollapsedNoteFolders(bookId) {
      const settings = await machineSettingsAccess(() => readMachineSettings(appDataPath));
      const saved = settings.collapsedNoteFolders?.[bookId] ?? [];
      if (saved.length === 0) return [];
      const noteFolder = await existingNoteFolderOf(await openLibraryPath(), bookId);
      if (noteFolder === undefined) return [];
      return notes.existingSubfolders(noteFolder, saved);
    },

    saveCollapsedNoteFolders: (bookId, folders) =>
      machineSettingsAccess(() =>
        updateMachineSettings(appDataPath, ({ collapsedNoteFolders }) => {
          const otherBooks = Object.entries(collapsedNoteFolders ?? {}).filter(
            ([otherBookId]) => otherBookId !== bookId,
          );
          // A book with all folders open has no entry: the file keeps only what matters.
          const thisBook = folders.length === 0 ? [] : [[bookId, [...folders]] as const];
          return { collapsedNoteFolders: Object.fromEntries([...otherBooks, ...thisBook]) };
        }),
      ),

    readCollapsedSidePanels: async () => [
      ...((await machineSettingsAccess(() => readMachineSettings(appDataPath)))
        .collapsedSidePanels ?? []),
    ],

    saveCollapsedSidePanels: (panels) =>
      machineSettingsAccess(() =>
        updateMachineSettings(appDataPath, () => ({ collapsedSidePanels: [...panels] })),
      ),

    readSpellcheck: async () =>
      (await machineSettingsAccess(() => readMachineSettings(appDataPath))).spellcheck ?? true,

    saveSpellcheck: (on) =>
      machineSettingsAccess(() => updateMachineSettings(appDataPath, () => ({ spellcheck: on }))),
  };
}

/** A book file Alexandria can show, read once: its local copy is exactly the content checked. */
interface BookFile {
  content: Uint8Array;
  metadata: EpubMetadata;
  fingerprint: string;
}

/**
 * Reads a book file the reader chose; refuses one that Alexandria cannot show. An EPUB that is a
 * folder is read as the EPUB file it stands for.
 */
async function readBookFile(
  filePath: string,
): Promise<
  { status: 'readable'; file: BookFile } | { status: 'unsupportedFormat' | 'copyProtected' }
> {
  const isFolder = (await stat(filePath)).isDirectory();
  const content = isFolder ? await packEpubFolder(filePath) : await readFile(filePath);
  const reading = readEpub(content);
  if (reading.status !== 'readable') return { status: reading.status };
  return {
    status: 'readable',
    file: { content, metadata: reading.metadata, fingerprint: fingerprintOf(content) },
  };
}

/**
 * Whether a file is a file of the book: it has the book's ID or, without identifier, is a file
 * known for the book by its fingerprint (ADR 0004).
 */
function isFileOf(file: BookFile, book: BookData): boolean {
  return file.metadata.identifier === undefined
    ? book.fingerprints.includes(file.fingerprint)
    : book.bookId === file.metadata.identifier;
}

/** The book data with the fingerprint among the known files of the book. */
function withFingerprint(book: BookData, fingerprint: string): BookData {
  return { ...book, fingerprints: [...new Set([...book.fingerprints, fingerprint])] };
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
