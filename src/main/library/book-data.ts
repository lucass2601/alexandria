// The book data files in the library: one JSON file per book in `.alexandria/books/`.
// A book is part of the library exactly when its file is there. One file per book means two
// machines working on different books never touch the same file while syncing.
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { NotePath, ReadingProgress } from '../../shared/api';
import { storageNameOf } from './book-id';
import { isFileNotFound, writeFileAtomically } from './files';
import { bookDataFolderOf } from './library-folder';

export interface BookData {
  bookId: string;
  title: string;
  /** All authors, joined with a comma. Empty if the book names none. */
  author: string;
  /** Fingerprints of every file known for this book, on any machine. */
  fingerprints: string[];
  /** When the book was last opened for reading, on any machine (ISO 8601). */
  lastOpenedAt?: string;
  /** The place last read, on any machine. */
  readingProgress?: StoredReadingProgress;
  /** The note opened last, on any machine; relative to the note folder, which may be renamed. */
  lastOpenNote?: NotePath;
}

export interface StoredReadingProgress extends ReadingProgress {
  /** When the reader was at that place (ISO 8601). */
  savedAt: string;
}

const extension = '.json';

/** The book data file of a book. The book is part of the library exactly when it exists. */
export function bookDataFileOf(libraryPath: string, bookId: string): string {
  return join(bookDataFolderOf(libraryPath), storageNameOf(bookId) + extension);
}

/**
 * The storage names (see {@link storageNameOf}) of all books the library may still hold: those
 * with any file in the book data folder that bears their name, even if it cannot be read, is
 * still being synced or is only a placeholder of the sync client. Nothing that belongs to a book
 * is deleted while the library may still hold it.
 */
export async function storageNamesOfBooksMaybeInLibrary(libraryPath: string): Promise<Set<string>> {
  const names = await readdir(bookDataFolderOf(libraryPath));
  return new Set(names.flatMap((name) => name.match(storageNamePattern) ?? []));
}

const storageNamePattern = /[0-9a-f]{64}/g;

/** The data of every book in the library. Files that cannot be read are left out. */
export async function readAllBookData(libraryPath: string): Promise<BookData[]> {
  const folder = bookDataFolderOf(libraryPath);
  const names = (await readdir(folder)).filter((name) => name.endsWith(extension));
  const books = await Promise.all(
    names.map(async (name) => {
      const book = await readBookDataFile(join(folder, name));
      // A file under another name is not the file of its book (e.g. a sync client's conflict copy).
      return book && storageNameOf(book.bookId) + extension === name ? book : undefined;
    }),
  );
  return books.filter((book) => book !== undefined);
}

/** The data of one book, or `undefined` if the book is not in the library. */
export async function readBookData(
  libraryPath: string,
  bookId: string,
): Promise<BookData | undefined> {
  return readBookDataFile(bookDataFileOf(libraryPath, bookId));
}

/**
 * Writes the data of a book. Fields this version of Alexandria does not know are kept, so an
 * older version on another machine never drops what a newer one has written.
 */
export async function writeBookData(libraryPath: string, book: BookData): Promise<void> {
  const path = bookDataFileOf(libraryPath, book.bookId);
  const stored = (await readJsonObject(path)) ?? {};
  await writeJsonObject(path, { ...stored, ...book });
}

/**
 * Moves the data of a book out of the library into the file `destination`, with the given fields
 * added. All other fields are kept, also those this version of Alexandria does not know. The book
 * is no longer part of the library afterwards.
 */
export async function moveBookDataOut(
  libraryPath: string,
  bookId: string,
  destination: string,
  addedFields: Record<string, unknown>,
): Promise<void> {
  const path = bookDataFileOf(libraryPath, bookId);
  const stored = await readJsonObject(path);
  if (stored === undefined) throw new Error(`The book data cannot be read: ${path}`);
  await writeJsonObject(destination, { ...stored, ...addedFields });
  await rm(path);
}

/**
 * Moves book data that {@link moveBookDataOut} moved out of the library back in from the file
 * `source`, without the given fields, changed by `change`. All other fields are kept, also those
 * this version of Alexandria does not know. The book is part of the library again afterwards.
 * Gives the book data as written.
 */
export async function moveBookDataIn(
  libraryPath: string,
  source: string,
  removedFields: readonly string[],
  change: (book: BookData) => BookData,
): Promise<BookData> {
  const read = await readBookDataElsewhere(source);
  if (read === undefined) throw new Error(`The book data cannot be read: ${source}`);
  const stored = Object.fromEntries(
    Object.entries(read.stored).filter(([field]) => !removedFields.includes(field)),
  );
  const book = change(read.book);
  await writeJsonObject(bookDataFileOf(libraryPath, book.bookId), { ...stored, ...book });
  await rm(source);
  return book;
}

/**
 * Book data in a file outside the book data folder, e.g. in an archive entry, and all fields
 * stored there; `undefined` if the file is missing or unreadable.
 */
export async function readBookDataElsewhere(
  path: string,
): Promise<{ book: BookData; stored: Record<string, unknown> } | undefined> {
  const stored = await readJsonObject(path);
  const book = stored && parseBookData(stored);
  return stored && book && { book, stored };
}

async function writeJsonObject(path: string, object: Record<string, unknown>): Promise<void> {
  await writeFileAtomically(path, JSON.stringify(object, null, 2) + '\n');
}

async function readBookDataFile(path: string): Promise<BookData | undefined> {
  return (await readBookDataElsewhere(path))?.book;
}

/** The JSON object in the file, or `undefined` if there is none or it is unreadable. */
async function readJsonObject(path: string): Promise<Record<string, unknown> | undefined> {
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
  try {
    const parsed: unknown = JSON.parse(content);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function parseBookData(stored: Record<string, unknown>): BookData | undefined {
  const { bookId, title, author, fingerprints, lastOpenedAt, readingProgress, lastOpenNote } =
    stored;
  if (typeof bookId !== 'string' || typeof title !== 'string' || typeof author !== 'string') {
    return undefined;
  }
  return {
    bookId,
    title,
    author,
    fingerprints: Array.isArray(fingerprints)
      ? fingerprints.filter((fingerprint) => typeof fingerprint === 'string')
      : [],
    ...(typeof lastOpenedAt === 'string' && { lastOpenedAt }),
    ...parseReadingProgress(readingProgress),
    ...(typeof lastOpenNote === 'string' && { lastOpenNote }),
  };
}

/** The reading progress as a field of the book data; none if it is missing or unreadable. */
function parseReadingProgress(stored: unknown): { readingProgress?: StoredReadingProgress } {
  if (typeof stored !== 'object' || stored === null) return {};
  const { cfi, percent, savedAt } = stored as Record<string, unknown>;
  if (typeof cfi !== 'string' || typeof savedAt !== 'string') return {};
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return {};
  return { readingProgress: { cfi, percent: Math.min(100, Math.max(0, percent)), savedAt } };
}
