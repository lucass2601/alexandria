import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import { contentOf, startOn, temporaryFolder } from './test-support';

const zauberbergId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = {
  identifier: zauberbergId,
  title: 'Der Zauberberg',
  creators: ['Mann'],
};
const verwandlungId = 'urn:isbn:9783150099001';
const verwandlung: TestEpub = {
  identifier: verwandlungId,
  title: 'Die Verwandlung',
  creators: ['Kafka'],
};

/**
 * A machine with a library that holds two books; the note folder of the Zauberberg has the
 * subfolders `Figuren`, `Figuren/Nebenfiguren` and `Orte`.
 */
async function machineWithBooks() {
  const appDataPath = await temporaryFolder();
  const libraryPath = await temporaryFolder();
  const library = startOn(appDataPath);
  await library.createNewLibrary(libraryPath);
  for (const book of [zauberberg, verwandlung]) {
    await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', book));
  }
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await mkdir(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });
  await mkdir(join(noteFolder, 'Orte'));
  await mkdir(join(libraryPath, 'notes', 'Die Verwandlung', 'Figuren'));
  return { appDataPath, libraryPath, library, noteFolder };
}

/** The machine restarted: a new library module on the same app data folder. */
async function restarted(appDataPath: string, libraryPath: string) {
  const library = startOn(appDataPath);
  await library.openExistingLibrary(libraryPath);
  return library;
}

async function writeSettings(appDataPath: string, settings: unknown): Promise<void> {
  await writeFile(join(appDataPath, 'settings.json'), JSON.stringify(settings));
}

describe('collapsed folders of the note tree', () => {
  it('are none for a book whose folders the reader never collapsed', async () => {
    const { library } = await machineWithBooks();

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('are remembered per book after a restart', async () => {
    const { appDataPath, libraryPath, library } = await machineWithBooks();

    await library.saveCollapsedNoteFolders(zauberbergId, ['Figuren', 'Figuren/Nebenfiguren']);

    const afterRestart = await restarted(appDataPath, libraryPath);
    expect(await afterRestart.readCollapsedNoteFolders(zauberbergId)).toEqual([
      'Figuren',
      'Figuren/Nebenfiguren',
    ]);
    expect(await afterRestart.readCollapsedNoteFolders(verwandlungId)).toEqual([]);
  });

  it('are those saved last when the reader opens and closes folders quickly', async () => {
    const { appDataPath, libraryPath, library } = await machineWithBooks();

    await Promise.all([
      library.saveCollapsedNoteFolders(zauberbergId, ['Figuren']),
      library.saveCollapsedNoteFolders(verwandlungId, ['Figuren']),
      library.saveCollapsedNoteFolders(zauberbergId, ['Orte']),
      library.saveWorkspaceWidth(520),
    ]);

    const afterRestart = await restarted(appDataPath, libraryPath);
    expect(await afterRestart.readCollapsedNoteFolders(zauberbergId)).toEqual(['Orte']);
    expect(await afterRestart.readCollapsedNoteFolders(verwandlungId)).toEqual(['Figuren']);
    expect(await afterRestart.readWorkspaceWidth()).toBe(520);
  });

  it('are none again once the reader opened all folders', async () => {
    const { library } = await machineWithBooks();
    await library.saveCollapsedNoteFolders(zauberbergId, ['Figuren']);

    await library.saveCollapsedNoteFolders(zauberbergId, []);

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('are remembered per machine, not in the library shared with another machine', async () => {
    const { library, libraryPath } = await machineWithBooks();
    const libraryBefore = await contentOf(libraryPath);

    await library.saveCollapsedNoteFolders(zauberbergId, ['Figuren']);

    expect(await contentOf(libraryPath)).toEqual(libraryBefore);
    const secondMachine = startOn(await temporaryFolder());
    await secondMachine.openExistingLibrary(libraryPath);
    expect(await secondMachine.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('leave out folders that are gone or renamed outside Alexandria', async () => {
    const { library, noteFolder } = await machineWithBooks();
    await library.saveCollapsedNoteFolders(zauberbergId, ['Figuren/Nebenfiguren', 'Orte']);

    await rm(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });
    await rename(join(noteFolder, 'Orte'), join(noteFolder, 'Schauplätze'));

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('leave out what is no folder of the note tree', async () => {
    const { appDataPath, library, noteFolder } = await machineWithBooks();
    await writeFile(join(noteFolder, 'Gedanken.md'), '');
    await mkdir(join(noteFolder, '.versteckt'));

    await library.saveCollapsedNoteFolders(zauberbergId, [
      'Gedanken.md',
      '.versteckt',
      '..',
      '../Der Zauberberg',
      '',
      'Orte',
    ]);

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual(['Orte']);
    await writeSettings(appDataPath, { collapsedNoteFolders: { [zauberbergId]: ['/tmp'] } });
    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('do not create the note folder of a book when the reader deleted it', async () => {
    const { library, noteFolder } = await machineWithBooks();
    await library.saveCollapsedNoteFolders(zauberbergId, ['Orte']);
    await rm(noteFolder, { recursive: true });

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
    await expect(readFile(join(noteFolder, '.alexandria-book'))).rejects.toThrow();
  });

  it.each([
    ['settings that are no JSON', '{ kaputt'],
    ['settings that are no object', '[1, 2]'],
    ['collapsed folders that are no object', JSON.stringify({ collapsedNoteFolders: 'Orte' })],
    ['a book whose folders are no list', JSON.stringify({ collapsedNoteFolders: { x: 1 } })],
  ])('count as not set in %s', async (_case, content) => {
    const { appDataPath, library } = await machineWithBooks();
    const settings = content.replace('"x"', JSON.stringify(zauberbergId));
    await writeFile(join(appDataPath, 'settings.json'), settings);

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual([]);
  });

  it('keep the readable folders of a list that also holds something else', async () => {
    const { appDataPath, library } = await machineWithBooks();

    await writeSettings(appDataPath, {
      collapsedNoteFolders: { [zauberbergId]: ['Orte', 7, null, 'Figuren'] },
    });

    expect(await library.readCollapsedNoteFolders(zauberbergId)).toEqual(['Orte', 'Figuren']);
  });
});
