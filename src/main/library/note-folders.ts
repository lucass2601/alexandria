// The note folders under `notes/`. Each holds a hidden identity file with its book ID, so
// Alexandria finds the folder of a book even after the reader renamed or moved it within `notes/`.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isFileNotFound, writeFileAtomically } from './files';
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
    const identity = await readFile(join(entry.parentPath, entry.name), 'utf8').catch(() => '');
    if (identity.trim() === bookId) return entry.parentPath;
  }
  return undefined;
}

/** Creates an empty note folder for a book, named after its title, with its identity file. */
export async function createNoteFolder(
  libraryPath: string,
  bookId: string,
  title: string,
): Promise<string> {
  const folder = await createFolderWithFreeName(notesFolderOf(libraryPath), folderNameFor(title));
  await writeFileAtomically(join(folder, identityFileName), `${bookId}\n`);
  return folder;
}

/** Creates `<name>`, or `<name> (2)`, `<name> (3)` … if the name is taken. */
async function createFolderWithFreeName(parent: string, name: string): Promise<string> {
  for (let number = 1; ; number++) {
    const folder = join(parent, number === 1 ? name : `${name} (${String(number)})`);
    try {
      await mkdir(folder);
      return folder;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
  }
}

// Characters Windows forbids in file names, and control characters.
const forbiddenCharacters = /[<>:"/\\|?*\p{Cc}]/gu;
const reservedName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
const maximumLength = 100;
const characters = new Intl.Segmenter('de', { granularity: 'grapheme' });

/**
 * A folder name that Windows and macOS both accept, because the library is synced between them:
 * forbidden and control characters become `_`, long titles are cut, trailing dots and spaces go.
 */
function folderNameFor(title: string): string {
  const safe = title.replace(forbiddenCharacters, '_');
  const name = Array.from(characters.segment(safe), ({ segment }) => segment)
    .slice(0, maximumLength)
    .join('')
    .replace(/[. ]+$/, '');
  if (name === '') return 'Buch';
  return reservedName.test(name) ? `${name}_` : name;
}
