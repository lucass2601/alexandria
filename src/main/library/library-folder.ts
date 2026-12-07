import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

// Layout of a library on disk. These names are fixed by the app and never change,
// because other machines that sync the same library rely on them.
const notesFolder = 'notes';
const archiveFolder = 'archive';
const appFolder = '.alexandria';
const bookDataFolder = join(appFolder, 'books');

/** The folder that holds the note folders of all books. */
export function notesFolderOf(libraryPath: string): string {
  return join(libraryPath, notesFolder);
}

/** The folder that holds one archive entry per book removed with its notes archived. */
export function archiveFolderOf(libraryPath: string): string {
  return join(libraryPath, archiveFolder);
}

/** The folder that holds one book data file per book. */
export function bookDataFolderOf(libraryPath: string): string {
  return join(libraryPath, bookDataFolder);
}

/**
 * A folder is a library if it holds the app folder. A folder without it is never treated
 * as a library, so Alexandria never mistakes an empty or half-synced folder for one.
 */
export async function isLibraryFolder(libraryPath: string): Promise<boolean> {
  try {
    return (await stat(join(libraryPath, appFolder))).isDirectory();
  } catch {
    return false;
  }
}

/** Creates the folders of a library. Whatever is already in the folder stays. */
export async function createLibraryFolders(libraryPath: string): Promise<void> {
  for (const folder of [notesFolder, archiveFolder, bookDataFolder]) {
    await mkdir(join(libraryPath, folder), { recursive: true });
  }
}
