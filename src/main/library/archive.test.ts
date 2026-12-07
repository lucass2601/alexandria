// The archive: listing archive entries, restoring them by hand or by adding the book again, and
// deleting them for good.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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
const zauberberg: TestEpub = {
  identifier: bookId,
  title: 'Der Zauberberg',
  creators: ['Thomas Mann'],
};
const faust: TestEpub = { identifier: 'urn:isbn:9783150000014', title: 'Faust' };

/** Writes an EPUB into a fresh folder, like a file in the reader's downloads. */
async function epubFile(book: TestEpub, fileName = 'buch.epub'): Promise<string> {
  return writeEpub(await temporaryFolder(), fileName, book);
}

/**
 * A machine with a new library in which the Zauberberg was read, got a note and was then removed
 * with its notes archived. Faust is still in the library.
 */
async function machineWithArchivedBook({
  clock = testClock(),
  trash,
  book = zauberberg,
}: {
  clock?: TestClock;
  trash?: TestTrash;
  book?: TestEpub;
} = {}) {
  const appDataPath = await temporaryFolder();
  const library = startOn(appDataPath, { clock, trash });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  const bookFile = await epubFile(book, 'zauberberg.epub');
  const added = await library.addBook(bookFile);
  if (added.status !== 'added') throw new Error(`Adding failed: ${added.status}`);
  const archivedBookId = added.book.bookId;
  await library.addBook(await epubFile(faust, 'faust.epub'));
  await library.openBook(archivedBookId);
  await library.saveReadingProgress(archivedBookId, {
    cfi: 'epubcfi(/6/4!/4/2/1:0)',
    percent: 42,
  });
  await library.createNoteSubfolder(archivedBookId, '', 'Figuren');
  await library.createNote(archivedBookId, 'Figuren', 'Hans Castorp');
  await writeFile(
    join(libraryPath, 'notes', 'Der Zauberberg', 'Figuren', 'Hans Castorp.md'),
    'Ein einfacher junger Mann.',
  );
  await library.openNote(archivedBookId, 'Figuren/Hans Castorp.md');
  await library.removeBook(archivedBookId, 'archiveNotes');
  return { library, appDataPath, libraryPath, bookFile, archivedBookId };
}

async function onlyArchiveEntryId(library: Awaited<ReturnType<typeof machine>>): Promise<string> {
  const entries = await library.listArchive();
  expect(entries).toHaveLength(1);
  return entries[0]?.entryId ?? '';
}

/** Entry IDs that would lead out of the archive folder, e.g. to the decoy below. */
const outsideTheArchive = [
  '',
  '.',
  '..',
  '../notes/Faust/Kopie',
  '..\\notes\\Faust\\Kopie',
  '/notes/Faust/Kopie',
];

/** A folder outside the archive that looks like an archive entry: `notes/Faust/Kopie`. */
async function decoyEntryOutsideArchive(
  library: Awaited<ReturnType<typeof machine>>,
  libraryPath: string,
): Promise<string> {
  const decoy = join(libraryPath, 'notes', 'Faust', 'Kopie');
  await mkdir(decoy);
  const entryId = await onlyArchiveEntryId(library);
  await writeFile(
    join(decoy, 'book.json'),
    await readFile(join(libraryPath, 'archive', entryId, 'book.json')),
  );
  return decoy;
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
}

/** The book data file of the only book with that ID in the library, as stored. */
async function storedBookData(libraryPath: string, id: string): Promise<Record<string, unknown>> {
  const folder = join(libraryPath, '.alexandria', 'books');
  for (const name of await readdir(folder)) {
    const data = await readJson(join(folder, name));
    if (data.bookId === id) return data;
  }
  throw new Error(`No book data for ${id}`);
}

describe('list the archive', () => {
  it('gives title, author and date of archiving of each archive entry', async () => {
    const { library } = await machineWithArchivedBook({
      clock: testClock('2026-12-07T09:30:00Z'),
    });

    expect(await library.listArchive()).toEqual([
      {
        entryId: expect.any(String) as string,
        title: 'Der Zauberberg',
        author: 'Thomas Mann',
        archivedAt: '2026-12-07T09:30:00.000Z',
      },
    ]);
  });

  it('is empty in a new library', async () => {
    const library = await machine();
    await library.createNewLibrary(await temporaryFolder());

    expect(await library.listArchive()).toEqual([]);
  });

  it('lists the archive entry archived last first', async () => {
    const clock = testClock('2026-12-01T08:00:00Z');
    const { library } = await machineWithArchivedBook({ clock });
    clock.advanceMinutes(60);

    await library.removeBook(faust.identifier ?? '', 'archiveNotes');

    expect((await library.listArchive()).map((entry) => entry.title)).toEqual([
      'Faust',
      'Der Zauberberg',
    ]);
  });

  it('leaves out folders in the archive that are no archive entry', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    await mkdir(join(libraryPath, 'archive', 'Eigener Ordner'));
    await mkdir(join(libraryPath, 'archive', 'Halb synchronisiert'));
    await writeFile(join(libraryPath, 'archive', 'Halb synchronisiert', 'book.json'), '{"book');

    expect((await library.listArchive()).map((entry) => entry.title)).toEqual(['Der Zauberberg']);
  });

  it('is empty if the reader deleted the archive folder', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    await rm(join(libraryPath, 'archive'), { recursive: true });

    expect(await library.listArchive()).toEqual([]);
  });

  it('keeps archive entries however long ago they were archived', async () => {
    const clock = testClock();
    const { appDataPath } = await machineWithArchivedBook({ clock });
    clock.advanceMinutes(10 * 365 * 24 * 60);

    const restarted = startOn(appDataPath, { clock });
    await restarted.openSavedLibrary();
    await restarted.listBooks();

    expect((await restarted.listArchive()).map((entry) => entry.title)).toEqual(['Der Zauberberg']);
  });
});

describe('restore an archive entry', () => {
  it('brings the note folder with all notes back into `notes/`', async () => {
    const { library, libraryPath, archivedBookId } = await machineWithArchivedBook();

    const restoring = await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    expect(restoring.status).toBe('restored');
    expect((await readdir(join(libraryPath, 'notes'))).sort()).toEqual(['Der Zauberberg', 'Faust']);
    expect(
      await readFile(
        join(libraryPath, 'notes', 'Der Zauberberg', 'Figuren', 'Hans Castorp.md'),
        'utf8',
      ),
    ).toBe('Ein einfacher junger Mann.');
    expect(await library.readNoteTree(archivedBookId)).toEqual([
      {
        kind: 'folder',
        name: 'Figuren',
        path: 'Figuren',
        entries: [{ kind: 'note', name: 'Hans Castorp.md', path: 'Figuren/Hans Castorp.md' }],
      },
    ]);
  });

  it('puts the book back into the library with its reading progress, not on this machine yet', async () => {
    const { library } = await machineWithArchivedBook();

    const restoring = await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    const restored = {
      bookId,
      title: 'Der Zauberberg',
      author: 'Thomas Mann',
      readingProgressPercent: 42,
      availableOnThisMachine: false,
    };
    expect(restoring).toEqual({ status: 'restored', book: restored });
    expect(await library.listBooks()).toContainEqual(restored);
  });

  it('opens at the archived reading progress once the reader chose the file', async () => {
    const { library, bookFile } = await machineWithArchivedBook();
    await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    expect((await library.addBook(bookFile)).status).toBe('added');

    expect(await library.openBook(bookId)).toMatchObject({
      status: 'opened',
      readingProgress: { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 42 },
      lastOpenNote: 'Figuren/Hans Castorp.md',
    });
  });

  it('takes the archive entry out of the archive', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();

    await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    expect(await library.listArchive()).toEqual([]);
    expect(await readdir(join(libraryPath, 'archive'))).toEqual([]);
  });

  it('keeps the book data, also fields this version does not know, but not the archiving date', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    const [entry] = await readdir(join(libraryPath, 'archive'));
    const archivedFile = join(libraryPath, 'archive', entry ?? '', 'book.json');
    await writeFile(
      archivedFile,
      JSON.stringify({ ...(await readJson(archivedFile)), highlights: ['später'] }),
    );

    await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    const stored = await storedBookData(libraryPath, bookId);
    expect(stored).toMatchObject({ bookId, title: 'Der Zauberberg', highlights: ['später'] });
    expect(stored).not.toHaveProperty('archivedAt');
  });

  it('gives the note folder a free name if its old name is taken', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    // Another edition with the same title takes the name meanwhile.
    await library.addBook(
      await epubFile({ ...zauberberg, identifier: 'urn:isbn:9783100483058', creators: [] }),
    );

    await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    expect((await readdir(join(libraryPath, 'notes'))).sort()).toEqual([
      'Der Zauberberg',
      'Der Zauberberg – Thomas Mann',
      'Faust',
    ]);
    expect(
      await readdir(join(libraryPath, 'notes', 'Der Zauberberg – Thomas Mann', 'Figuren')),
    ).toEqual(['Hans Castorp.md']);
    expect(await readdir(join(libraryPath, 'notes', 'Der Zauberberg'))).toEqual([
      '.alexandria-book',
    ]);
  });

  it('gives the book a new, empty note folder if it was archived without one', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    const [entry] = await readdir(join(libraryPath, 'archive'));
    // The reader had deleted the note folder before the book was archived.
    await rm(join(libraryPath, 'archive', entry ?? '', 'notes'), { recursive: true });

    await library.restoreArchiveEntry(await onlyArchiveEntryId(library));

    expect(await library.readNoteTree(bookId)).toEqual([]);
    expect(await isFolder(join(libraryPath, 'notes', 'Der Zauberberg'))).toBe(true);
  });

  it('changes nothing if the book is in the library again', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    const entryId = await onlyArchiveEntryId(library);
    // A second archive entry of the book, e.g. archived on another machine.
    await mkdir(join(libraryPath, 'archive', 'Kopie'));
    await writeFile(
      join(libraryPath, 'archive', 'Kopie', 'book.json'),
      await readFile(join(libraryPath, 'archive', entryId, 'book.json')),
    );
    await library.restoreArchiveEntry(entryId);

    const restoring = await library.restoreArchiveEntry('Kopie');

    expect(restoring).toMatchObject({ status: 'bookInLibrary', book: { bookId } });
    expect(await readdir(join(libraryPath, 'archive', 'Kopie'))).toEqual(['book.json']);
    expect(await readdir(join(libraryPath, 'notes'))).toHaveLength(2);
  });

  it('reports an archive entry that is gone, e.g. restored on another machine', async () => {
    const { library } = await machineWithArchivedBook();
    const entryId = await onlyArchiveEntryId(library);
    await library.restoreArchiveEntry(entryId);

    expect(await library.restoreArchiveEntry(entryId)).toEqual({ status: 'notFound' });
  });

  it('never reaches outside the archive', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    const decoy = await decoyEntryOutsideArchive(library, libraryPath);

    for (const entryId of outsideTheArchive) {
      expect(await library.restoreArchiveEntry(entryId)).toEqual({ status: 'notFound' });
    }
    expect(await readdir(decoy)).toEqual(['book.json']);
    expect(await library.listArchive()).toHaveLength(1);
  });

  it('shows the restored book on the other machine', async () => {
    const { library: first, libraryPath, bookFile } = await machineWithArchivedBook();
    const second = await machine();
    await second.openExistingLibrary(libraryPath);

    await first.restoreArchiveEntry(await onlyArchiveEntryId(first));

    expect(await second.listBooks()).toContainEqual(
      expect.objectContaining({ bookId, availableOnThisMachine: false }),
    );
    expect((await second.addBook(bookFile)).status).toBe('added');
    expect(await second.openBook(bookId)).toMatchObject({ readingProgress: { percent: 42 } });
  });
});

describe('delete an archive entry for good', () => {
  it('moves the archive entry with all notes to the trash', async () => {
    const trash = await testTrash();
    const { library, libraryPath } = await machineWithArchivedBook({ trash });
    const entryId = await onlyArchiveEntryId(library);

    await library.deleteArchiveEntry(entryId);

    const inTrash = trash.items.get(join(libraryPath, 'archive', entryId));
    expect(inTrash).toBeDefined();
    expect(await readFile(join(inTrash ?? '', 'notes', 'Figuren', 'Hans Castorp.md'), 'utf8')).toBe(
      'Ein einfacher junger Mann.',
    );
    expect(await readJson(join(inTrash ?? '', 'book.json'))).toMatchObject({ bookId });
  });

  it('takes the archive entry out of the archive and leaves the library alone', async () => {
    const { library, libraryPath } = await machineWithArchivedBook({ trash: await testTrash() });

    await library.deleteArchiveEntry(await onlyArchiveEntryId(library));

    expect(await library.listArchive()).toEqual([]);
    expect((await library.listBooks()).map((book) => book.title)).toEqual(['Faust']);
    expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Faust']);
  });

  it('does nothing if the archive entry is gone', async () => {
    const trash = await testTrash();
    const { library } = await machineWithArchivedBook({ trash });
    const entryId = await onlyArchiveEntryId(library);
    await library.deleteArchiveEntry(entryId);

    await library.deleteArchiveEntry(entryId);

    expect(trash.items.size).toBe(1);
  });

  it('never moves anything outside the archive to the trash', async () => {
    const trash = await testTrash();
    const { library, libraryPath } = await machineWithArchivedBook({ trash });
    await decoyEntryOutsideArchive(library, libraryPath);

    for (const entryId of outsideTheArchive) {
      await library.deleteArchiveEntry(entryId);
    }

    expect(trash.items.size).toBe(0);
  });
});

describe('add a book that is in the archive', () => {
  it('restores note folder and reading progress from the archive', async () => {
    const { library, libraryPath, bookFile } = await machineWithArchivedBook();

    const addition = await library.addBook(bookFile);

    expect(addition).toEqual({
      status: 'restoredFromArchive',
      book: {
        bookId,
        title: 'Der Zauberberg',
        author: 'Thomas Mann',
        readingProgressPercent: 42,
        availableOnThisMachine: true,
      },
    });
    expect(
      await readFile(
        join(libraryPath, 'notes', 'Der Zauberberg', 'Figuren', 'Hans Castorp.md'),
        'utf8',
      ),
    ).toBe('Ein einfacher junger Mann.');
    expect(await library.openBook(bookId)).toMatchObject({
      status: 'opened',
      readingProgress: { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 42 },
    });
    expect(await library.listArchive()).toEqual([]);
    expect(await readdir(join(libraryPath, 'notes'))).toHaveLength(2);
  });

  it('restores a book without identifier by its fingerprint', async () => {
    const withoutIdentifier: TestEpub = { title: 'Der Zauberberg', creators: ['Thomas Mann'] };
    const { library, libraryPath, bookFile, archivedBookId } = await machineWithArchivedBook({
      book: withoutIdentifier,
    });

    const addition = await library.addBook(bookFile);

    expect(addition).toMatchObject({
      status: 'restoredFromArchive',
      book: { bookId: archivedBookId, readingProgressPercent: 42 },
    });
    expect(await readdir(join(libraryPath, 'notes', 'Der Zauberberg', 'Figuren'))).toEqual([
      'Hans Castorp.md',
    ]);
  });

  it('restores from the archive also with another file of the book, which becomes known', async () => {
    const { library, libraryPath } = await machineWithArchivedBook();
    const correctedFile = await epubFile({ ...zauberberg, text: 'Korrigierte Fassung.' });

    const addition = await library.addBook(correctedFile);

    expect(addition.status).toBe('restoredFromArchive');
    expect((await storedBookData(libraryPath, bookId)).fingerprints).toHaveLength(2);
  });

  it('gives the restored note folder a free name if its old name is taken', async () => {
    const { library, libraryPath, bookFile } = await machineWithArchivedBook();
    await mkdir(join(libraryPath, 'notes', 'der zauberberg'));

    await library.addBook(bookFile);

    expect(
      await readdir(join(libraryPath, 'notes', 'Der Zauberberg – Thomas Mann', 'Figuren')),
    ).toEqual(['Hans Castorp.md']);
  });

  it('restores the archive entry archived last if there are several', async () => {
    const clock = testClock();
    const { library, libraryPath, bookFile } = await machineWithArchivedBook({ clock });
    clock.advanceMinutes(5);
    await library.addBook(bookFile);
    await library.saveReadingProgress(bookId, { cfi: 'epubcfi(/6/8!/4/2/1:0)', percent: 80 });
    clock.advanceMinutes(5);
    await library.removeBook(bookId, 'archiveNotes');
    expect(await library.listArchive()).toHaveLength(1);
    // A second entry of the same book, e.g. archived on another machine.
    const older = await machineWithArchivedBook();
    const olderEntry = await onlyArchiveEntryId(older.library);
    await mkdir(join(libraryPath, 'archive', 'Älter'));
    await writeFile(
      join(libraryPath, 'archive', 'Älter', 'book.json'),
      await readFile(join(older.libraryPath, 'archive', olderEntry, 'book.json')),
    );

    const addition = await library.addBook(bookFile);

    expect(addition).toMatchObject({ book: { readingProgressPercent: 80 } });
    expect((await library.listArchive()).map((entry) => entry.entryId)).toEqual(['Älter']);
  });
});
