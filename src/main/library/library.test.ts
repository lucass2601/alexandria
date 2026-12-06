import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isFolder, machine, startOn, temporaryFolder } from './test-support';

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
    await startOn(appDataPath).createNewLibrary(libraryPath);

    const result = await startOn(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'opened', libraryPath });
  });

  it('opens the existing library again after a restart', async () => {
    const libraryPath = await temporaryFolder();
    await (await machine()).createNewLibrary(libraryPath);
    const appDataPath = await temporaryFolder();
    await startOn(appDataPath).openExistingLibrary(libraryPath);

    const result = await startOn(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'opened', libraryPath });
  });

  it('does not remember a folder that was refused as a library', async () => {
    const appDataPath = await temporaryFolder();
    await startOn(appDataPath).openExistingLibrary(await temporaryFolder());

    expect(await startOn(appDataPath).openSavedLibrary()).toEqual({ status: 'none' });
  });

  it('remembers the library per machine', async () => {
    const libraryPath = await temporaryFolder();
    await (await machine()).createNewLibrary(libraryPath);

    expect(await (await machine()).openSavedLibrary()).toEqual({ status: 'none' });
  });

  it('reports an unreachable library when its folder is gone and creates nothing', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = join(await temporaryFolder(), 'Bibliothek');
    await startOn(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });

    const result = await startOn(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'unreachable', libraryPath });
    expect(await isFolder(libraryPath)).toBe(false);
  });

  it('reports an unreachable library when its folder is still empty and creates nothing', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = await temporaryFolder();
    await startOn(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });
    await mkdir(libraryPath);

    const result = await startOn(appDataPath).openSavedLibrary();

    expect(result).toEqual({ status: 'unreachable', libraryPath });
    expect(await readdir(libraryPath)).toEqual([]);
  });

  it('opens the library once it is reachable again', async () => {
    const appDataPath = await temporaryFolder();
    const libraryPath = join(await temporaryFolder(), 'Bibliothek');
    await startOn(appDataPath).createNewLibrary(libraryPath);
    await rm(libraryPath, { recursive: true });
    const library = startOn(appDataPath);
    await library.openSavedLibrary();
    await (await machine()).createNewLibrary(libraryPath);

    expect(await library.openSavedLibrary()).toEqual({ status: 'opened', libraryPath });
  });
});
