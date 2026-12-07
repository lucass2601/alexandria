import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import {
  isFolder,
  machine,
  startOn,
  temporaryFolder,
  testClock,
  testTrash,
  type TestClock,
  type TestTrash,
} from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };
const faust: TestEpub = { identifier: 'urn:isbn:9783150000014', title: 'Faust' };

/** A machine with a new library that holds the Zauberberg and Faust, and a note on the Zauberberg. */
async function machineWithBooks(clock: TestClock = testClock(), trash?: TestTrash) {
  const appDataPath = await temporaryFolder();
  const library = startOn(appDataPath, { clock, trash });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'zauberberg.epub', zauberberg));
  await library.addBook(await writeEpub(await temporaryFolder(), 'faust.epub', faust));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await mkdir(join(noteFolder, 'Figuren'));
  await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), 'Ein einfacher junger Mann.');
  return { library, appDataPath, libraryPath, noteFolder };
}

async function entriesOf(folder: string): Promise<string[]> {
  return (await readdir(folder)).sort();
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

/** The local copies of books in an app data folder. */
async function localCopies(appDataPath: string): Promise<string[]> {
  return readdir(join(appDataPath, 'books'));
}

describe('remove book, archiving the notes', () => {
  it('moves the note folder and the book data with the archiving date into the archive', async () => {
    const clock = testClock('2026-12-07T09:30:00Z');
    const { library, libraryPath } = await machineWithBooks(clock);
    await library.openBook(bookId);
    await library.saveReadingProgress(bookId, { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 12.5 });

    await library.removeBook(bookId, 'archiveNotes');

    expect(await entriesOf(join(libraryPath, 'archive'))).toEqual(['Der Zauberberg']);
    const entry = join(libraryPath, 'archive', 'Der Zauberberg');
    expect(await entriesOf(entry)).toEqual(['book.json', 'notes']);
    expect(await readJson(join(entry, 'book.json'))).toMatchObject({
      bookId,
      title: 'Der Zauberberg',
      author: 'Mann',
      readingProgress: { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 12.5 },
      archivedAt: '2026-12-07T09:30:00.000Z',
    });
    expect(await entriesOf(join(entry, 'notes'))).toEqual(['.alexandria-book', 'Figuren']);
    expect(await readFile(join(entry, 'notes', 'Figuren', 'Hans Castorp.md'), 'utf8')).toBe(
      'Ein einfacher junger Mann.',
    );
  });

  it('takes the book out of the library, its note folder out of `notes/`', async () => {
    const { library, libraryPath } = await machineWithBooks();

    await library.removeBook(bookId, 'archiveNotes');

    expect((await library.listBooks()).map((book) => book.title)).toEqual(['Faust']);
    expect(await entriesOf(join(libraryPath, 'notes'))).toEqual(['Faust']);
    expect(await readdir(join(libraryPath, '.alexandria', 'books'))).toHaveLength(1);
  });

  it('archives the reading progress the reader reached last, even if still held back', async () => {
    const clock = testClock();
    const { library, libraryPath } = await machineWithBooks(clock);
    await library.saveReadingProgress(bookId, { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 12.5 });
    clock.advanceSeconds(1);
    await library.saveReadingProgress(bookId, { cfi: 'epubcfi(/6/6!/4/8/1:17)', percent: 25 });

    await library.removeBook(bookId, 'archiveNotes');

    expect(
      await readJson(join(libraryPath, 'archive', 'Der Zauberberg', 'book.json')),
    ).toMatchObject({ readingProgress: { cfi: 'epubcfi(/6/6!/4/8/1:17)', percent: 25 } });
  });

  it('archives a note folder the reader renamed and moved within `notes/`', async () => {
    const { library, libraryPath, noteFolder } = await machineWithBooks();
    await mkdir(join(libraryPath, 'notes', 'Romane'));
    await rename(noteFolder, join(libraryPath, 'notes', 'Romane', 'Mann – Zauberberg'));

    await library.removeBook(bookId, 'archiveNotes');

    expect(await entriesOf(join(libraryPath, 'notes', 'Romane'))).toEqual([]);
    expect(
      await readdir(join(libraryPath, 'archive', 'Der Zauberberg', 'notes', 'Figuren')),
    ).toEqual(['Hans Castorp.md']);
  });

  it('gives each archived book its own archive entry, also with the same title', async () => {
    const { library, libraryPath } = await machineWithBooks();
    await library.removeBook(bookId, 'archiveNotes');
    const secondEdition = { ...zauberberg, identifier: 'urn:isbn:9783100483058' };
    await library.addBook(await writeEpub(await temporaryFolder(), 'neu.epub', secondEdition));

    await library.removeBook('urn:isbn:9783100483058', 'archiveNotes');

    const entries = await entriesOf(join(libraryPath, 'archive'));
    expect(entries).toHaveLength(2);
    const archived = await Promise.all(
      entries.map((entry) => readJson(join(libraryPath, 'archive', entry, 'book.json'))),
    );
    expect(archived).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bookId }),
        expect.objectContaining({ bookId: 'urn:isbn:9783100483058' }),
      ]),
    );
  });

  it('deletes the local copy and moves nothing to the trash', async () => {
    const trash = await testTrash();
    const { library, appDataPath } = await machineWithBooks(testClock(), trash);

    await library.removeBook(bookId, 'archiveNotes');

    expect(await localCopies(appDataPath)).toHaveLength(1);
    expect(trash.items.size).toBe(0);
  });
});

describe('remove book, deleting everything', () => {
  it('moves the note folder and the book data file to the trash, deleting nothing for good', async () => {
    const trash = await testTrash();
    const { library, libraryPath, noteFolder } = await machineWithBooks(testClock(), trash);
    const bookDataFolder = join(libraryPath, '.alexandria', 'books');
    const bookDataFilesBefore = await readdir(bookDataFolder);

    await library.removeBook(bookId, 'deleteEverything');

    expect([...trash.items.keys()]).toHaveLength(2);
    const trashedNoteFolder = trash.items.get(noteFolder);
    expect(trashedNoteFolder).toBeDefined();
    expect(
      await readFile(join(trashedNoteFolder ?? '', 'Figuren', 'Hans Castorp.md'), 'utf8'),
    ).toBe('Ein einfacher junger Mann.');
    const [trashedBookDataFile] = bookDataFilesBefore
      .map((name) => trash.items.get(join(bookDataFolder, name)))
      .filter((path) => path !== undefined);
    expect(await readJson(trashedBookDataFile ?? '')).toMatchObject({ bookId });
  });

  it('takes the book out of the library and archives nothing', async () => {
    const { library, libraryPath } = await machineWithBooks(testClock(), await testTrash());

    await library.removeBook(bookId, 'deleteEverything');

    expect((await library.listBooks()).map((book) => book.title)).toEqual(['Faust']);
    expect(await entriesOf(join(libraryPath, 'notes'))).toEqual(['Faust']);
    expect(await readdir(join(libraryPath, 'archive'))).toEqual([]);
  });

  it('deletes the local copy', async () => {
    const { library, appDataPath } = await machineWithBooks(testClock(), await testTrash());

    await library.removeBook(bookId, 'deleteEverything');

    expect(await localCopies(appDataPath)).toHaveLength(1);
  });

  it('leaves the other books alone', async () => {
    const { library, libraryPath } = await machineWithBooks(testClock(), await testTrash());

    await library.removeBook(bookId, 'deleteEverything');

    const opening = await library.openBook(faust.identifier ?? '');
    expect(opening.status).toBe('opened');
    expect(await isFolder(join(libraryPath, 'notes', 'Faust'))).toBe(true);
  });
});

describe('other machine after a book was removed', () => {
  async function secondMachineWithBothBooks(libraryPath: string) {
    const appDataPath = await temporaryFolder();
    const second = startOn(appDataPath);
    await second.openExistingLibrary(libraryPath);
    await second.addBook(await writeEpub(await temporaryFolder(), 'zauberberg.epub', zauberberg));
    await second.addBook(await writeEpub(await temporaryFolder(), 'faust.epub', faust));
    return { second, appDataPath };
  }

  it('no longer lists the book', async () => {
    const { library: first, libraryPath } = await machineWithBooks();
    const { second } = await secondMachineWithBothBooks(libraryPath);

    await first.removeBook(bookId, 'archiveNotes');

    expect((await second.listBooks()).map((book) => book.title)).toEqual(['Faust']);
  });

  it('silently deletes its local copy of the book when it opens the library', async () => {
    const { library: first, libraryPath } = await machineWithBooks();
    const { appDataPath } = await secondMachineWithBothBooks(libraryPath);
    await first.removeBook(bookId, 'archiveNotes');

    const restarted = startOn(appDataPath);
    await restarted.openSavedLibrary();

    expect(await localCopies(appDataPath)).toHaveLength(1);
    expect(await restarted.listBooks()).toMatchObject([
      { title: 'Faust', availableOnThisMachine: true },
    ]);
  });

  it('also deletes it when the library is chosen as an existing library', async () => {
    const { library: first, libraryPath } = await machineWithBooks();
    const { appDataPath } = await secondMachineWithBothBooks(libraryPath);
    await first.removeBook(bookId, 'archiveNotes');

    await startOn(appDataPath).openExistingLibrary(libraryPath);

    expect(await localCopies(appDataPath)).toHaveLength(1);
  });

  it('keeps the local copy of a book whose book data file cannot be read', async () => {
    const { libraryPath } = await machineWithBooks();
    const { appDataPath } = await secondMachineWithBothBooks(libraryPath);
    const bookDataFolder = join(libraryPath, '.alexandria', 'books');
    for (const name of await readdir(bookDataFolder)) {
      // E.g. a file the sync client is still writing.
      await writeFile(join(bookDataFolder, name), '{"bookId": "urn:is');
    }

    await startOn(appDataPath).openSavedLibrary();

    expect(await localCopies(appDataPath)).toHaveLength(2);
  });
});

describe('remove book', () => {
  it('refuses while no library is open', async () => {
    const library = await machine();

    await expect(library.removeBook(bookId, 'archiveNotes')).rejects.toThrow();
  });
});
