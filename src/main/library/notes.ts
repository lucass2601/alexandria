// The notes in a note folder: its tree of subfolders and Markdown files, and creating, reading
// and writing them. Only subfolders and `.md` files are part of the tree; entries starting with a
// dot (like the identity file) and all other files belong to the reader and are never touched.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type {
  NotePath,
  NoteSaving,
  NoteTreeCreation,
  NoteTreeEntry,
  NoteVersion,
} from '../../shared/api';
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

/** A note as it is in its file. */
export interface NoteContent {
  content: string;
  version: NoteVersion;
}

/** The content and version of a note, or `undefined` if it is gone. */
export async function readNote(
  noteFolder: string,
  note: NotePath,
): Promise<NoteContent | undefined> {
  let bytes: Buffer;
  try {
    bytes = await readFile(notePathIn(noteFolder, note));
  } catch (error) {
    if (isNoFile(error)) return undefined;
    throw error;
  }
  return { content: bytes.toString('utf8'), version: versionOf(bytes) };
}

/**
 * Writes a note if its file still is the expected version. Writes nothing if the note was changed
 * outside Alexandria since (conflict), or if it is gone.
 */
export async function writeNote(
  noteFolder: string,
  note: NotePath,
  content: string,
  expectedVersion: NoteVersion,
): Promise<NoteSaving> {
  const current = await readNote(noteFolder, note);
  // A note deleted or moved outside Alexandria is never created again by saving.
  if (current === undefined) return { status: 'notFound' };
  if (current.version !== expectedVersion) return { status: 'conflict', ...current };
  const bytes = Buffer.from(content, 'utf8');
  await writeFileAtomically(notePathIn(noteFolder, note), bytes);
  return { status: 'saved', version: versionOf(bytes) };
}

/** The version of a note's content: a hash of its bytes, the same for the same content. */
function versionOf(bytes: Uint8Array): NoteVersion {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Whether reading a file failed because there is no file at that path (also: a folder). */
function isNoFile(error: unknown): boolean {
  return (
    isFileNotFound(error) ||
    (error instanceof Error &&
      'code' in error &&
      (error.code === 'EISDIR' || error.code === 'ENOTDIR'))
  );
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
