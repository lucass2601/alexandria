// The local copies of the books in the app data folder of this machine. Never synced.
// One copy per book ID: "available on this machine" means this copy exists.
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { storageNameOf } from './book-id';
import { writeFileAtomically } from './files';

const localCopiesFolder = 'books';

export function localCopyPath(appDataPath: string, bookId: string): string {
  return join(appDataPath, localCopiesFolder, `${storageNameOf(bookId)}.epub`);
}

export async function hasLocalCopy(appDataPath: string, bookId: string): Promise<boolean> {
  try {
    return (await stat(localCopyPath(appDataPath, bookId))).isFile();
  } catch {
    return false;
  }
}

/** Saves the content of a book file as the local copy of the book. */
export async function saveLocalCopy(
  appDataPath: string,
  bookId: string,
  content: Uint8Array,
): Promise<void> {
  await mkdir(join(appDataPath, localCopiesFolder), { recursive: true });
  await writeFileAtomically(localCopyPath(appDataPath, bookId), content);
}
