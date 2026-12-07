import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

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
  for (let number = 1; ; number++) {
    const folder = join(parent, number === 1 ? name : `${name} (${String(number)})`);
    try {
      await mkdir(folder);
      return folder;
    } catch (error) {
      if (!hasErrorCode(error, 'EEXIST')) throw error;
    }
  }
}

/** Creates the folder unless it exists. Never creates the folder it lies in. */
export async function ensureFolder(path: string): Promise<void> {
  try {
    await mkdir(path);
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST')) throw error;
  }
}

export function isFileNotFound(error: unknown): boolean {
  return hasErrorCode(error, 'ENOENT');
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
