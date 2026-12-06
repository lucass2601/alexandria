// The notes in a note folder: its tree of subfolders and Markdown files, and creating, reading
// and writing them. Only subfolders and `.md` files are part of the tree; entries starting with a
// dot (like the identity file) and all other files belong to the reader and are never touched.
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type { NotePath, NoteTreeCreation, NoteTreeEntry } from '../../shared/api';
import { isPortableName, isSameName } from './file-names';
import { isFileNotFound, writeFileAtomically } from './files';

const noteExtension = '.md';
const nameOrder = new Intl.Collator('de', { numeric: true });

function isNoteName(name: string): boolean {
  return name.toLowerCase().endsWith(noteExtension);
}

function isHidden(name: string): boolean {
  return name.startsWith('.');
}

/** The subfolders and notes in a note folder, folders first, each ordered by name. */
export async function readNoteTree(noteFolder: string): Promise<NoteTreeEntry[]> {
  return readFolderEntries(noteFolder, '');
}

async function readFolderEntries(noteFolder: string, path: NotePath): Promise<NoteTreeEntry[]> {
  const entries = await readdir(pathIn(noteFolder, path), { withFileTypes: true });
  const visible = entries.filter((entry) => !isHidden(entry.name));
  const folders = await Promise.all(
    visible
      .filter((entry) => entry.isDirectory())
      .map(async (entry): Promise<NoteTreeEntry> => {
        const folderPath = joinNotePath(path, entry.name);
        return {
          kind: 'folder',
          name: entry.name,
          path: folderPath,
          entries: await readFolderEntries(noteFolder, folderPath),
        };
      }),
  );
  const notes = visible
    .filter((entry) => entry.isFile() && isNoteName(entry.name))
    .map((entry): NoteTreeEntry => ({
      kind: 'note',
      name: entry.name,
      path: joinNotePath(path, entry.name),
    }));
  return [...folders.sort(byName), ...notes.sort(byName)];
}

/** Creates an empty note in a folder of the note tree; adds `.md` to the name if missing. */
export async function createNote(
  noteFolder: string,
  folder: NotePath,
  typedName: string,
): Promise<NoteTreeCreation> {
  const trimmed = typedName.trim();
  const name = isNoteName(trimmed) ? trimmed : trimmed + noteExtension;
  // Without the check of the typed name, "" or " " would become the valid name ".md".
  if (!isValidEntryName(trimmed) || !isValidEntryName(name)) return { status: 'invalidName' };
  return createEntry(noteFolder, folder, name, (path) => writeFile(path, '', { flag: 'wx' }));
}

/** Creates an empty subfolder in a folder of the note tree. */
export async function createNoteSubfolder(
  noteFolder: string,
  folder: NotePath,
  typedName: string,
): Promise<NoteTreeCreation> {
  const name = typedName.trim();
  if (!isValidEntryName(name)) return { status: 'invalidName' };
  return createEntry(noteFolder, folder, name, (path) => mkdir(path));
}

/** A name for a new entry: accepted by Windows and macOS, and not hidden from the tree. */
function isValidEntryName(name: string): boolean {
  return isPortableName(name) && !isHidden(name);
}

async function createEntry(
  noteFolder: string,
  folder: NotePath,
  name: string,
  create: (path: string) => Promise<unknown>,
): Promise<NoteTreeCreation> {
  const folderPath = pathIn(noteFolder, folder);
  // Compared like Windows and macOS do, so that the name is free on every synced machine.
  const existing = await readdir(folderPath);
  if (existing.some((other) => isSameName(other, name))) return { status: 'nameTaken' };
  try {
    await create(join(folderPath, name));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      return { status: 'nameTaken' };
    }
    throw error;
  }
  return { status: 'created', path: joinNotePath(folder, name) };
}

/** The content of a note, or `undefined` if it is gone. */
export async function readNote(noteFolder: string, note: NotePath): Promise<string | undefined> {
  try {
    return await readFile(notePathIn(noteFolder, note), 'utf8');
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
}

/** Writes a note. Returns `false`, without writing, if the note is gone. */
export async function writeNote(
  noteFolder: string,
  note: NotePath,
  content: string,
): Promise<boolean> {
  const path = notePathIn(noteFolder, note);
  // A note deleted or moved outside Alexandria is never created again by saving.
  if (!(await isFile(path))) return false;
  await writeFileAtomically(path, content);
  return true;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (isFileNotFound(error)) return false;
    throw error;
  }
}

/** The file of a note in the note folder. Fails for anything that is not a note of the tree. */
function notePathIn(noteFolder: string, note: NotePath): string {
  if (!isNoteName(note)) throw new Error(`Not a note: ${note}`);
  return pathIn(noteFolder, note);
}

/**
 * The file or folder at a path of the note tree. Fails for paths that leave the note folder or
 * lead to a hidden entry, so the renderer can never reach anything else.
 */
function pathIn(noteFolder: string, path: NotePath): string {
  const names = path === '' ? [] : path.split('/');
  const resolved = join(noteFolder, ...names);
  const inside = relative(noteFolder, resolved);
  if (
    names.some((name) => name === '' || isHidden(name) || name.includes('\\')) ||
    inside.startsWith('..') ||
    isAbsolute(inside)
  ) {
    throw new Error(`Not a path in the note folder: ${path}`);
  }
  return resolved;
}

function joinNotePath(folder: NotePath, name: string): NotePath {
  return folder === '' ? name : `${folder}/${name}`;
}

function byName(a: NoteTreeEntry, b: NoteTreeEntry): number {
  return nameOrder.compare(a.name, b.name);
}
