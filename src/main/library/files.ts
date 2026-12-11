import { randomUUID } from 'node:crypto';
import {
  mkdir,
  open,
  readdir,
  rename,
  rm,
  rmdir,
  writeFile,
  type FileHandle,
} from 'node:fs/promises';
import { join } from 'node:path';
import { isSameName } from '../../shared/portable-names';

/**
 * Writes a file so that it is either complete or not there at all: first a temporary file next
 * to it, then a rename. A crash or a sync client never sees a half-written file. The folder
 * must exist: this never creates folders, so it never recreates a library that has gone away.
 */
export async function writeFileAtomically(path: string, content: string | Uint8Array) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/**
 * Creates an empty folder `<name>` in `parent`, or `<name> (2)`, `<name> (3)` … if the name is
 * taken. Gives the path of the new folder.
 */
export async function createFolderWithFreeName(parent: string, name: string): Promise<string> {
  return createFolderWithFirstFreeName(parent, numberedNames(name));
}

/**
 * A name, then the same name with a running number `(2)`, `(3)` … before the extension, e.g.
 * `Bild.png`, `Bild (2).png`; for trying them until one is free. Never ends.
 */
export function* numberedNames(name: string, extension = ''): Generator<string> {
  yield name + extension;
  for (let number = 2; ; number++) yield `${name} (${String(number)})${extension}`;
}

/**
 * Creates an empty folder in `parent` with the first of the names that is free, and gives its
 * path. A name is taken as {@link createWithFirstFreeName} says.
 */
export async function createFolderWithFirstFreeName(
  parent: string,
  names: Iterable<string>,
): Promise<string> {
  return createWithFirstFreeName(parent, names, async (folder) => {
    await mkdir(folder);
  });
}

/**
 * Creates a file in `parent` with the first of the names that is free, and gives its path. Never
 * overwrites a file, also not one created at the same time. If writing fails, no half file is
 * left behind.
 */
export async function createFileWithFirstFreeName(
  parent: string,
  names: Iterable<string>,
  content: Uint8Array,
): Promise<string> {
  return createWrittenFileWithFirstFreeName(parent, names, (file) => file.writeFile(content));
}

/**
 * Copies the file at `source` into `parent` with the first of the names that is free, and gives
 * the path of the copy. Copies piece by piece, so a file of any size fits. Never overwrites a file,
 * also not one created at the same time. If copying fails, no half file is left behind; if
 * `source` is no file that can be read, nothing is created at all.
 */
export async function copyFileWithFirstFreeName(
  parent: string,
  names: Iterable<string>,
  source: string,
): Promise<string> {
  const original = await open(source, 'r');
  try {
    if (!(await original.stat()).isFile()) throw new Error(`Not a file: ${source}`);
    return await createWrittenFileWithFirstFreeName(parent, names, (copy) =>
      copy.writeFile(original.createReadStream({ start: 0, autoClose: false })),
    );
  } finally {
    await original.close();
  }
}

/**
 * Creates a file in `parent` with the first of the names that is free, lets `write` fill it, and
 * gives its path. If writing fails, the file is removed again.
 */
async function createWrittenFileWithFirstFreeName(
  parent: string,
  names: Iterable<string>,
  write: (file: FileHandle) => Promise<void>,
): Promise<string> {
  return createWithFirstFreeName(parent, names, async (path) => {
    // `wx`: only a file that is not there yet, so that nothing is ever overwritten.
    const file = await open(path, 'wx');
    try {
      await write(file);
      await file.close();
    } catch (error) {
      await file.close().catch(() => undefined);
      await rm(path, { force: true });
      throw error;
    }
  });
}

/**
 * Creates an entry in `parent` with the first of the names that is free, and gives its path. A
 * name is taken by any entry of `parent` with that name in any letter case or Unicode form: the
 * folder may be synced to a machine whose file system does not tell them apart. `create` must fail
 * with `EEXIST` if the entry is there, e.g. created at the same time: the next name is tried then.
 */
async function createWithFirstFreeName(
  parent: string,
  names: Iterable<string>,
  create: (path: string) => Promise<void>,
): Promise<string> {
  const taken = await readdir(parent);
  for (const name of names) {
    if (taken.some((entry) => isSameName(entry, name))) continue;
    const path = join(parent, name);
    try {
      await create(path);
      return path;
    } catch (error) {
      if (!hasErrorCode(error, 'EEXIST')) throw error;
    }
  }
  throw new Error(`No free name in ${parent}`);
}

/** Creates the folder unless it exists. Never creates the folder it lies in. */
export async function ensureFolder(path: string): Promise<void> {
  try {
    await mkdir(path);
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST')) throw error;
  }
}

/**
 * Moves everything in the folder `from` into the existing folder `to` and removes `from`. A file
 * of the same name in `to` is replaced, so `to` must hold nothing that may not be lost. Does
 * nothing if `from` does not exist.
 */
export async function moveFolderContents(from: string, to: string): Promise<void> {
  let names;
  try {
    names = await readdir(from);
  } catch (error) {
    if (isFileNotFound(error)) return;
    throw error;
  }
  // One by one: renaming a folder onto an existing one fails on Windows, even if it is empty.
  for (const name of names) await rename(join(from, name), join(to, name));
  await rmdir(from);
}

/** Removes the folder if it is empty; leaves it, with all it holds, otherwise. */
export async function removeFolderIfEmpty(path: string): Promise<void> {
  try {
    await rmdir(path);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOTEMPTY') && !hasErrorCode(error, 'EEXIST')) throw error;
  }
}

export function isFileNotFound(error: unknown): boolean {
  return hasErrorCode(error, 'ENOENT');
}

/** The error of reaching into a path as if a file in it were a folder. */
export function isNotAFolder(error: unknown): boolean {
  return hasErrorCode(error, 'ENOTDIR');
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
