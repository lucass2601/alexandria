// The archive in the library: one entry per book the reader removed with "archive notes".
// An entry is a folder under `archive/`, named after the book's title for the reader:
//
//   archive/<title>/book.json   the book data, with the date of archiving (`archivedAt`)
//   archive/<title>/notes/      the note folder, with its identity file
//
// The names inside an entry are fixed by the app; other machines that sync the library rely on them.
import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { moveBookDataOut } from './book-data';
import { folderNameForTitle } from './file-names';
import { createFolderWithFreeName, ensureFolder } from './files';
import { archiveFolderOf } from './library-folder';

const bookDataFileName = 'book.json';
const noteFolderName = 'notes';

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
    archivedAt: archivedAt.toISOString(),
  });
  if (noteFolder !== undefined) await rename(noteFolder, join(entry, noteFolderName));
}
