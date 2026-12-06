import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLibrary, type Library } from './library';

const temporaryFolders: string[] = [];

async function temporaryFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'alexandria-test-'));
  temporaryFolders.push(folder);
  return folder;
}

afterEach(async () => {
  await Promise.all(
    temporaryFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

/** One machine: a library module with its own app data folder. */
async function machine(): Promise<Library> {
  return createLibrary({
    appDataPath: await temporaryFolder(),
    moveToTrash: () => Promise.reject(new Error('nothing is moved to the trash here')),
    now: () => new Date('2026-12-06T12:00:00Z'),
  });
}

/** The same machine started again: a fresh module instance on the same app data folder. */
function restart(appDataPath: string): Library {
  return createLibrary({
    appDataPath,
    moveToTrash: () => Promise.reject(new Error('nothing is moved to the trash here')),
    now: () => new Date('2026-12-06T12:00:00Z'),
  });
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

describe('new library', () => {
  it('creates the notes, archive and book data folders', async () => {
    const library = await machine();
    const libraryPath = await temporaryFolder();

    const result = await library.createNewLibrary(libraryPath);

    expect(result).toEqual({ status: 'opened', libraryPath });
    expect(await isFolder(join(libraryPath, 'notes'))).toBe(true);
    expect(await isFolder(join(libraryPath, 'archive'))).toBe(true);
    expect(await isFolder(join(libraryPath, '.alexandria', 'books'))).toBe(true);
  });

  it('keeps what is already in the folder', async () => {
    const library = await machine();
    const libraryPath = await temporaryFolder();
    await mkdir(join(libraryPath, 'notes', 'Der Zauberberg'), { recursive: true });

    await library.createNewLibrary(libraryPath);

    expect(await isFolder(join(libraryPath, 'notes', 'Der Zauberberg'))).toBe(true);
  });
});

describe('existing library', () => {
  it('opens a library created on another machine', async () => {
    const otherMachine = await machine();
    const libraryPath = await temporaryFolder();
    await otherMachine.createNewLibrary(libraryPath);
    const library = await machine();

    const result = await library.openExistingLibrary(libraryPath);

    expect(result).toEqual({ status: 'opened', libraryPath });
  });

  it('refuses a folder that holds no library and creates nothing in it', async () => {
    const library = await machine();
    const folder = await temporaryFolder();

    const result = await library.openExistingLibrary(folder);

    expect(result).toEqual({ status: 'notALibrary', libraryPath: folder });
    expect(await readdir(folder)).toEqual([]);
  });

  it('refuses a folder that does not exist and does not create it', async () => {
    const library = await machine();
    const folder = join(await temporaryFolder(), 'missing');

    const result = await library.openExistingLibrary(folder);

    expect(result).toEqual({ status: 'notALibrary', libraryPath: folder });
    expect(await isFolder(folder)).toBe(false);
  });
});

describe('saved library at start', () => {
  it('reports that no library is chosen on the first start', async () => {
    const library = await machine();

    expect(await library.openSavedLibrary()).toEqual({ status: 'none' });
  });

  it('opens the new library again after a restart', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    await restart(appDataPath).createNewLibrary(libraryPath);

    const result = await restart(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'opened', libraryPath });
  });

  it('opens the existing library again after a restart', async () => {
    const libraryPath = await temporaryFolder();
    await (await machine()).createNewLibrary(libraryPath);
    const appDataPath = await temporaryFolder();
    await restart(appDataPath).openExistingLibrary(libraryPath);

    const result = await restart(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'opened', libraryPath });
  });

  it('does not remember a folder that was refused as a library', async () => {
    const appDataPath = await temporaryFolder();
    await restart(appDataPath).openExistingLibrary(await temporaryFolder());

    expect(await restart(appDataPath).openSavedLibrary()).toEqual({ status: 'none' });
  });

  it('remembers the library per machine', async () => {
    const libraryPath = await temporaryFolder();
    await (await machine()).createNewLibrary(libraryPath);

    expect(await (await machine()).openSavedLibrary()).toEqual({ status: 'none' });
  });

  it('reports an unreachable library when its folder is gone and creates nothing', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = join(await temporaryFolder(), 'Bibliothek');
    await restart(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });

    const result = await restart(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'unreachable', libraryPath });
    expect(await isFolder(libraryPath)).toBe(false);
  });

  it('reports an unreachable library when its folder is still empty and creates nothing', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    await restart(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });
    await mkdir(libraryPath);

    const result = await restart(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'unreachable', libraryPath });
    expect(await readdir(libraryPath)).toEqual([]);
  });

  it('opens the library once it is reachable again', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = join(await temporaryFolder(), 'Bibliothek');
    await restart(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });
    const library = restart(appDataPath);
    await library.openSavedLibrary();
    await (await machine()).createNewLibrary(libraryPath);

    expect(await library.openSavedLibrary()).toEqual({ status: 'opened', libraryPath });
  });
});
