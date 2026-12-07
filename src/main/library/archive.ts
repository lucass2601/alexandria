// The archive in the library: one entry per book the reader removed with "archive notes".
// An entry is a folder under `archive/`, named after the book's title for the reader:
//
//   archive/<title>/book.json   the book data, with the date of archiving (`archivedAt`)
//   archive/<title>/notes/      the note folder, with its identity file
//
// The names inside an entry are fixed by the app; other machines that sync the library rely on them.
// Entries never expire: only the reader restores them or deletes them for good.
import { readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { moveBookDataIn, moveBookDataOut, readBookDataElsewhere, type BookData } from './book-data';
import { folderNameForTitle } from './file-names';
import {
  createFolderWithFreeName,
  ensureFolder,
  isFileNotFound,
  isNotAFolder,
  moveFolderContents,
  removeFolderIfEmpty,
} from './files';
import { archiveFolderOf } from './library-folder';
import { createNoteFolder } from './note-folders';

const bookDataFileName = 'book.json';
const noteFolderName = 'notes';
const archivedAtField = 'archivedAt';

/** An entry of the archive. */
export interface ArchiveEntry {
  /** The name of its folder in `archive/`. */
  entryId: string;
  /** Its folder. */
  path: string;
  /** The book data as it was when the book was archived. */
  book: BookData;
  /** When the book was archived (ISO 8601). */
  archivedAt: string;
}

/**
 * Moves the book data and the note folder of a book into a new archive entry. The book data goes
 * first: should anything fail after that, the book is out of the library and its note folder is
 * still in `notes/`, where the reader finds it. Nothing is lost on the way.
 */
export async function archiveBook(
  libraryPath: string,
  book: { bookId: string; title: string },
  /** The note folder of the book; `undefined` if the reader deleted it outside Alexandria. */
  noteFolder: string | undefined,
  archivedAt: Date,
): Promise<void> {
  const archiveFolder = archiveFolderOf(libraryPath);
  // The reader may have deleted the archive folder; the library itself is never recreated.
  await ensureFolder(archiveFolder);
  const entry = await createFolderWithFreeName(archiveFolder, folderNameForTitle(book.title));
  await moveBookDataOut(libraryPath, book.bookId, join(entry, bookDataFileName), {
    [archivedAtField]: archivedAt.toISOString(),
  });
  if (noteFolder !== undefined) await rename(noteFolder, join(entry, noteFolderName));
}

/**
 * The entries of the archive, archived last first. Folders without readable book data, such as
 * the reader's own or one still being synced, are no entries.
 */
export async function readArchive(libraryPath: string): Promise<ArchiveEntry[]> {
  let names;
  try {
    names = await readdir(archiveFolderOf(libraryPath));
  } catch (error) {
    // The reader deleted the archive folder.
    if (isFileNotFound(error)) return [];
    throw error;
  }
  const entries = await Promise.all(names.map((name) => findArchiveEntry(libraryPath, name)));
  return entries
    .filter((entry) => entry !== undefined)
    .sort((a, b) => Date.parse(b.archivedAt) - Date.parse(a.archivedAt));
}

/**
 * The archive entry with that ID, or `undefined` if there is none. Never anything outside the
 * archive folder, whatever the ID.
 */
export async function findArchiveEntry(
  libraryPath: string,
  entryId: string,
): Promise<ArchiveEntry | undefined> {
  if (!isPlainName(entryId)) return undefined;
  const path = join(archiveFolderOf(libraryPath), entryId);
  const read = await readBookDataElsewhere(join(path, bookDataFileName)).catch((error: unknown) => {
    // A file in the archive folder, such as one of the reader's: no archive entry.
    if (isNotAFolder(error)) return undefined;
    throw error;
  });
  if (read === undefined) return undefined;
  const archivedAt = read.stored[archivedAtField];
  if (typeof archivedAt !== 'string') return undefined;
  return { entryId, path, book: read.book, archivedAt };
}

/** A name of an entry in a folder: no path, no `.` or `..`, nothing hidden. */
function isPlainName(name: string): boolean {
  return name !== '' && !name.startsWith('.') && !/[/\\]/.test(name);
}

/**
 * Moves the note folder and the book data of an archive entry back into the library and removes
 * the entry. The note folder gets a free name in `notes/` by the rules for new note folders; a
 * book archived without note folder gets a new, empty one. The book data is changed by `change`
 * on the way. The book must not be in the library.
 *
 * The note folder goes first: once the book is in the library, its notes are there, too. Should
 * anything fail before, the notes are in `notes/` or still in the entry. Nothing is lost.
 */
export async function restoreBook(
  libraryPath: string,
  entry: ArchiveEntry,
  change: (book: BookData) => BookData,
): Promise<BookData> {
  // A new folder that holds only its identity file, so no note is replaced by moving in.
  const noteFolder = await createNoteFolder(libraryPath, entry.book);
  await moveFolderContents(join(entry.path, noteFolderName), noteFolder);
  const book = await moveBookDataIn(
    libraryPath,
    join(entry.path, bookDataFileName),
    [archivedAtField],
    change,
  );
  // Whatever else the reader put into the entry stays there.
  await removeFolderIfEmpty(entry.path);
  return book;
}
