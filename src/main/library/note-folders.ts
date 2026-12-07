// The note folders under `notes/`. Each holds a hidden identity file with its book ID, so
// Alexandria finds the folder of a book even after the reader renamed or moved it within `notes/`.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { folderNamesForBook } from './file-names';
import { createFolderWithFirstFreeName, isFileNotFound, writeFileAtomically } from './files';
import { notesFolderOf } from './library-folder';

const identityFileName = '.alexandria-book';

/** The note folder of a book, found by its identity file, or `undefined` if there is none. */
export async function findNoteFolder(
  libraryPath: string,
  bookId: string,
): Promise<string | undefined> {
  let entries;
  try {
    entries = await readdir(notesFolderOf(libraryPath), { recursive: true, withFileTypes: true });
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile() || entry.name !== identityFileName) continue;
    if (await isNoteFolderOf(entry.parentPath, bookId)) return entry.parentPath;
  }
  return undefined;
}

/** Whether the folder is the note folder of the book, i.e. holds its identity file. */
export async function isNoteFolderOf(folder: string, bookId: string): Promise<boolean> {
  const identity = await readFile(join(folder, identityFileName), 'utf8').catch(() => '');
  return identity.trim() === bookId;
}

/**
 * Creates an empty note folder for a book with its identity file, directly in `notes/`. It is
 * named after the title; if that is taken, `<title> – <author>`, then with a running number (see
 * {@link folderNamesForBook}). Existing note folders are never renamed.
 */
export async function createNoteFolder(
  libraryPath: string,
  book: { bookId: string; title: string; author: string },
): Promise<string> {
  const folder = await createFolderWithFirstFreeName(
    notesFolderOf(libraryPath),
    folderNamesForBook(book),
  );
  await writeFileAtomically(join(folder, identityFileName), `${book.bookId}\n`);
  return folder;
}
