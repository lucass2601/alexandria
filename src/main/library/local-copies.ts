// The local copies of the books in the app data folder of this machine. Never synced.
// One copy per book ID: "available on this machine" means this copy exists.
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fingerprintOf, storageNameOf } from './book-id';
import { isFileNotFound, writeFileAtomically } from './files';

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

/** The fingerprint of a book's local copy, or `undefined` if this machine has none. */
export async function fingerprintOfLocalCopy(
  appDataPath: string,
  bookId: string,
): Promise<string | undefined> {
  try {
    return fingerprintOf(await readFile(localCopyPath(appDataPath, bookId)));
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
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

export async function deleteLocalCopy(appDataPath: string, bookId: string): Promise<void> {
  await rm(localCopyPath(appDataPath, bookId), { force: true });
}

const localCopyName = /^([0-9a-f]{64})\.epub$/;

/** Deletes the local copies of all books except those with the given storage names. */
export async function deleteLocalCopiesExcept(
  appDataPath: string,
  keptStorageNames: Set<string>,
): Promise<void> {
  const folder = join(appDataPath, localCopiesFolder);
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error) {
    if (isFileNotFound(error)) return;
    throw error;
  }
  for (const name of names) {
    const storageName = localCopyName.exec(name)?.[1];
    if (storageName !== undefined && !keptStorageNames.has(storageName)) {
      await rm(join(folder, name), { force: true });
    }
  }
}
