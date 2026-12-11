// The notes in a note folder: its tree of subfolders and Markdown files, and creating, reading
// and writing them. Only subfolders and `.md` files are part of the tree; entries starting with a
// dot (like the identity file) and all other files belong to the reader and are never touched.
import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import type {
  NoteImageCreation,
  NoteImageData,
  NotePath,
  NoteSaving,
  NoteTreeCreation,
  NoteTreeEntry,
  NoteTreeMoving,
  NoteTreeRenaming,
  NoteVersion,
} from '../../shared/api';
import {
  folderOf,
  isEntryName,
  isInEntry,
  isNoteName,
  noteFileName,
  subfolderName,
  type EntryNaming,
} from '../../shared/note-tree-names';
import { imageTypeOfExtension } from '../../shared/note-images';
import { isSameName } from '../../shared/portable-names';
import {
  copyFileWithFirstFreeName,
  createFileWithFirstFreeName,
  isFileNotFound,
  numberedNames,
  writeFileAtomically,
} from './files';

const nameOrder = new Intl.Collator('de', { numeric: true });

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

/** Creates an empty note in a folder of the note tree; adds `.md` to the name, once. */
export async function createNote(
  noteFolder: string,
  folder: NotePath,
  typedName: string,
): Promise<NoteTreeCreation> {
  return createEntry(noteFolder, folder, noteFileName(typedName), (path) =>
    writeFile(path, '', { flag: 'wx' }),
  );
}

/** Creates an empty subfolder in a folder of the note tree. */
export async function createNoteSubfolder(
  noteFolder: string,
  folder: NotePath,
  typedName: string,
): Promise<NoteTreeCreation> {
  return createEntry(noteFolder, folder, subfolderName(typedName), (path) => mkdir(path));
}

async function createEntry(
  noteFolder: string,
  folder: NotePath,
  naming: EntryNaming,
  create: (path: string) => Promise<unknown>,
): Promise<NoteTreeCreation> {
  if (naming.status === 'invalid') return { status: 'invalidName' };
  const { name } = naming;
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

/**
 * Renames a note or subfolder of the note tree. A note keeps its extension; the reader types the
 * name without it. A name another entry of the folder has, in any letter case, is refused: nothing
 * is ever overwritten. Fails for paths that are no entry of the tree, such as the note folder
 * itself.
 */
export async function renameEntry(
  noteFolder: string,
  entry: NotePath,
  typedName: string,
): Promise<NoteTreeRenaming> {
  if (entry === '') throw new Error('The note folder itself cannot be renamed here.');
  const path = pathIn(noteFolder, entry);
  const naming = await renamingOf(path, typedName);
  if (naming === undefined) return { status: 'notFound' };
  if (naming.status === 'invalid') return { status: 'invalidName' };
  const { name } = naming;
  const oldName = basename(path);
  const renamed = joinNotePath(folderOf(entry), name);
  if (name === oldName) return { status: 'renamed', path: renamed };
  const folderPath = dirname(path);
  // Compared like Windows and macOS do, so that the name is free on every synced machine.
  const others = (await readdir(folderPath)).filter((other) => other !== oldName);
  if (others.some((other) => isSameName(other, name))) return { status: 'nameTaken' };
  await renameInFolder(folderPath, oldName, name);
  return { status: 'renamed', path: renamed };
}

/**
 * Moves a note or subfolder of the note tree, with everything in it, into another folder of the
 * tree (`''`: the note folder itself). A name another entry of that folder has, in any letter
 * case, is refused: nothing is ever overwritten. Moving an entry into the folder it lies in changes
 * nothing. Fails for paths that are no entry or folder of the tree, such as the note folder itself.
 */
export async function moveEntry(
  noteFolder: string,
  entry: NotePath,
  folder: NotePath,
): Promise<NoteTreeMoving> {
  if (entry === '') throw new Error('The note folder itself cannot be moved here.');
  const path = pathIn(noteFolder, entry);
  const folderPath = pathIn(noteFolder, folder);
  const kind = await entryKindAt(path);
  if (kind === undefined || (kind === 'file' && !isNoteName(entry))) return { status: 'notFound' };
  if (kind === 'folder' && isInEntry(folder, entry)) return { status: 'intoItself' };
  if ((await entryKindAt(folderPath)) !== 'folder') return { status: 'notFound' };
  const name = basename(path);
  const moved = joinNotePath(folder, name);
  if (folder === folderOf(entry)) return { status: 'moved', path: moved };
  // Compared like Windows and macOS do, so that the name is free on every synced machine.
  if ((await readdir(folderPath)).some((other) => isSameName(other, name))) {
    return { status: 'nameTaken' };
  }
  await rename(path, join(folderPath, name));
  return { status: 'moved', path: moved };
}

/** The new name of the entry at `path`; `undefined` if there is no note or folder. */
async function renamingOf(path: string, typedName: string): Promise<EntryNaming | undefined> {
  switch (await entryKindAt(path)) {
    case 'folder':
      return subfolderName(typedName);
    case 'file':
      return isNoteName(path) ? noteFileName(typedName, extname(path)) : undefined;
    case undefined:
      return undefined;
  }
}

/**
 * Renames an entry of a folder. A name only another letter case of the old one goes through a
 * hidden name in between: Windows and macOS see the same name and would otherwise keep the old.
 */
async function renameInFolder(folder: string, oldName: string, name: string): Promise<void> {
  if (!isSameName(oldName, name)) {
    await rename(join(folder, oldName), join(folder, name));
    return;
  }
  const between = join(folder, `.${randomUUID()}.renaming`);
  await rename(join(folder, oldName), between);
  try {
    await rename(between, join(folder, name));
  } catch (error) {
    // The entry must not stay hidden from the tree.
    await rename(between, join(folder, oldName));
    throw error;
  }
}

/**
 * Where a note or subfolder of the note tree lies, to take it away from the tree; `undefined` if it
 * is gone. Fails for paths that are no entry of the tree, such as the note folder itself.
 */
export async function locateEntryToRemove(
  noteFolder: string,
  entry: NotePath,
): Promise<string | undefined> {
  if (entry === '') throw new Error('The note folder itself is no entry of the tree.');
  const path = pathIn(noteFolder, entry);
  const kind = await entryKindAt(path);
  if (kind === 'folder' || (kind === 'file' && isNoteName(entry))) return path;
  return undefined;
}

/**
 * The number of files in a folder of the note tree and all its subfolders, also those that are no
 * notes; hidden files and everything in hidden folders are not counted. `undefined` if the folder
 * is gone.
 */
export async function countFilesIn(
  noteFolder: string,
  folder: NotePath,
): Promise<number | undefined> {
  const path = pathIn(noteFolder, folder);
  if ((await entryKindAt(path)) !== 'folder') return undefined;
  try {
    return await countVisibleFiles(path);
  } catch (error) {
    // Deleted outside Alexandria while counting.
    if (isNoFile(error)) return undefined;
    throw error;
  }
}

async function countVisibleFiles(folder: string): Promise<number> {
  const entries = await readdir(folder, { withFileTypes: true });
  const counts = await Promise.all(
    entries
      .filter((entry) => !isHidden(entry.name))
      // A link (symlink) counts as one file, even to a folder: it goes to the trash as one.
      .map((entry) =>
        entry.isDirectory() ? countVisibleFiles(join(folder, entry.name)) : Promise.resolve(1),
      ),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

/**
 * Where an entry of the note tree lies: a note, a subfolder, or the note folder itself (`''`);
 * `undefined` if it is gone or is no entry of the tree.
 */
export async function locateEntry(
  noteFolder: string,
  entry: NotePath,
): Promise<string | undefined> {
  const path = pathInOrUndefined(noteFolder, entry);
  if (path === undefined) return undefined;
  const kind = await entryKindAt(path);
  if (kind === 'folder' || (kind === 'file' && isNoteName(entry))) return path;
  return undefined;
}

/** The folders of the list that are subfolders in the note tree now, in their order. */
export async function existingSubfolders(
  noteFolder: string,
  folders: readonly NotePath[],
): Promise<NotePath[]> {
  const existing = await Promise.all(
    folders.map(async (folder) => {
      const path = folder === '' ? undefined : pathInOrUndefined(noteFolder, folder);
      return path !== undefined && (await entryKindAt(path)) === 'folder';
    }),
  );
  return folders.filter((_folder, index) => existing[index]);
}

async function entryKindAt(path: string): Promise<'folder' | 'file' | undefined> {
  let found: Stats;
  try {
    found = await stat(path);
  } catch (error) {
    if (isNoFile(error)) return undefined;
    throw error;
  }
  if (found.isDirectory()) return 'folder';
  return found.isFile() ? 'file' : undefined;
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

/**
 * Creates an image file from data (e.g. pasted from the clipboard) in a folder of the note tree,
 * named after the time: `Bild 2026-12-10 1430.png`, or with ` (2)`, ` (3)` … if that name is taken
 * in any letter case. Never overwrites a file, also not one created at the same time. Refuses data
 * of a type a note cannot show, and a folder that is gone or that a link (symlink) leads out of the
 * note folder; fails for paths that are no folder of the tree.
 */
export async function createImage(
  noteFolder: string,
  folder: NotePath,
  image: NoteImageData,
  time: Date,
): Promise<NoteImageCreation> {
  const folderPath = pathIn(noteFolder, folder);
  if (imageTypeOfExtension(image.extension) === undefined) return { status: 'notAnImage' };
  try {
    const realFolder = await realFolderIn(noteFolder, folderPath);
    if (realFolder === undefined) return { status: 'writeFailed' };
    const path = await createFileWithFirstFreeName(
      folderPath,
      numberedNames(imageNameAt(time), `.${image.extension.toLowerCase()}`),
      image.content,
    );
    return { status: 'created', path: joinNotePath(folder, basename(path)) };
  } catch (error) {
    // E.g. a read-only folder, or one gone in the meantime.
    console.error('Creating an image in the note folder failed:', error);
    return { status: 'writeFailed' };
  }
}

/**
 * Takes an image file of the reader (e.g. dragged in from the file explorer) into a folder of the
 * note tree: copies it there under its own name, with ` (2)`, ` (3)` … if that name is taken in any
 * letter case, and leaves the original where it is. A name that breaks the naming rules gives the
 * copy a name after the time, as for {@link createImage}. A file that lies in the folder already,
 * under a name that keeps to the rules, is not copied. Never overwrites a file and never leaves a
 * half file behind. Refuses files of a type a note cannot show (by extension), files that cannot be
 * read, and a folder that is gone or that a link (symlink) leads out of the note folder; fails for
 * paths that are no folder of the tree, and for a file not given by its absolute path.
 */
export async function adoptImageFile(
  noteFolder: string,
  folder: NotePath,
  file: string,
  time: Date,
): Promise<NoteImageCreation> {
  const folderPath = pathIn(noteFolder, folder);
  if (!isAbsolute(file)) throw new Error(`Not an absolute path: ${file}`);
  const name = basename(file);
  const extension = extname(name);
  if (imageTypeOf(name) === undefined) return { status: 'notAnImage' };
  try {
    const realFolder = await realFolderIn(noteFolder, folderPath);
    if (realFolder === undefined) return { status: 'writeFailed' };
    const keepsName = isEntryName(name);
    if (keepsName && (await realpath(dirname(file))) === realFolder) {
      if (!(await stat(file)).isFile()) return { status: 'writeFailed' };
      return { status: 'created', path: joinNotePath(folder, name) };
    }
    const names = keepsName
      ? numberedNames(name.slice(0, -extension.length), extension)
      : numberedNames(imageNameAt(time), extension.toLowerCase());
    const path = await copyFileWithFirstFreeName(folderPath, names, file);
    return { status: 'created', path: joinNotePath(folder, basename(path)) };
  } catch (error) {
    // E.g. a file gone or unreadable, a read-only folder, or one gone in the meantime.
    console.error('Taking an image file into the note folder failed:', error);
    return { status: 'writeFailed' };
  }
}

/**
 * Where a folder of the note folder really lies, after all links (symlinks) are followed;
 * `undefined` if that is outside the note folder. Fails if the folder is gone.
 */
async function realFolderIn(noteFolder: string, folder: string): Promise<string | undefined> {
  const [realFolder, realNoteFolder] = await Promise.all([realpath(folder), realpath(noteFolder)]);
  return realFolder === realNoteFolder || isInside(realNoteFolder, realFolder)
    ? realFolder
    : undefined;
}

/** The name Alexandria gives an image it creates, without extension: `Bild 2026-12-10 1430`. */
function imageNameAt(time: Date): string {
  const twoDigits = (number: number) => String(number).padStart(2, '0');
  const date = [
    String(time.getFullYear()),
    twoDigits(time.getMonth() + 1),
    twoDigits(time.getDate()),
  ].join('-');
  return `Bild ${date} ${twoDigits(time.getHours())}${twoDigits(time.getMinutes())}`;
}

/** An image file in a note folder. */
export interface NoteImage {
  content: Uint8Array;
  /** Its media type, e.g. `image/png`. */
  type: string;
}

/**
 * An image file in the note folder, or `undefined` if there is none at the path. Never gives a
 * file that is no image, nor one outside the note folder: not through `..`, and not through a
 * link (symlink) leading out of it.
 */
export async function readNoteImage(
  noteFolder: string,
  image: NotePath,
): Promise<NoteImage | undefined> {
  const type = imageTypeOf(image);
  const path = pathInOrUndefined(noteFolder, image);
  if (type === undefined || path === undefined) return undefined;
  let file: string;
  let folder: string;
  try {
    // Where links lead in the end: the file must really lie in the note folder.
    [file, folder] = await Promise.all([realpath(path), realpath(noteFolder)]);
  } catch (error) {
    if (isNoFile(error)) return undefined;
    throw error;
  }
  if (!isInside(folder, file) || imageTypeOf(file) !== type) return undefined;
  try {
    return { content: await readFile(file), type };
  } catch (error) {
    if (isNoFile(error)) return undefined;
    throw error;
  }
}

function imageTypeOf(path: string): string | undefined {
  return imageTypeOfExtension(extname(path).slice(1));
}

/** Whether `path` lies in `folder`, at any depth. */
function isInside(folder: string, path: string): boolean {
  const inside = relative(folder, path);
  return inside !== '' && inside.split(sep)[0] !== '..' && !isAbsolute(inside);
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
  const resolved = pathInOrUndefined(noteFolder, path);
  if (resolved === undefined) throw new Error(`Not a path in the note folder: ${path}`);
  return resolved;
}

/** Like {@link pathIn}, but `undefined` for a path that is none of the note tree. */
function pathInOrUndefined(noteFolder: string, path: NotePath): string | undefined {
  const names = path === '' ? [] : path.split('/');
  const resolved = join(noteFolder, ...names);
  const inside = relative(noteFolder, resolved);
  if (
    names.some((name) => name === '' || isHidden(name) || name.includes('\\')) ||
    inside.startsWith('..') ||
    isAbsolute(inside)
  ) {
    return undefined;
  }
  return resolved;
}

function joinNotePath(folder: NotePath, name: string): NotePath {
  return folder === '' ? name : `${folder}/${name}`;
}

function byName(a: NoteTreeEntry, b: NoteTreeEntry): number {
  return nameOrder.compare(a.name, b.name);
}
