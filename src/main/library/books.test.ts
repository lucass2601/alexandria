import { createHash } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { machine, startOn, temporaryFolder, testClock } from './test-support';

const zauberberg: TestEpub = {
  identifier: 'urn:isbn:9783596294312',
  title: 'Der Zauberberg',
  creators: ['Thomas Mann'],
};

/** A machine with a new library opened on it. */
async function machineWithNewLibrary(): Promise<{ library: Library; libraryPath: string }> {
  const library = await machine();
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  return { library, libraryPath };
}

/** Writes an EPUB into a fresh folder, like a file in the reader's downloads. */
async function epubFile(book: TestEpub, fileName = 'buch.epub'): Promise<string> {
  return writeEpub(await temporaryFolder(), fileName, book);
}

async function fingerprintOf(path: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

async function bookDataFiles(libraryPath: string): Promise<unknown[]> {
  const folder = join(libraryPath, '.alexandria', 'books');
  const names = await readdir(folder);
  return Promise.all(
    names.map(async (name) => JSON.parse(await readFile(join(folder, name), 'utf8')) as unknown),
  );
}

const uuidBookId = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('add book', () => {
  it('takes book ID, title and author from the EPUB metadata', async () => {
    const { library } = await machineWithNewLibrary();

    const result = await library.addBook(await epubFile(zauberberg));

    const book = {
      bookId: 'urn:isbn:9783596294312',
      title: 'Der Zauberberg',
      author: 'Thomas Mann',
      readingProgressPercent: 0,
      availableOnThisMachine: true,
    };
    expect(result).toEqual({ status: 'added', book });
    expect(await library.listBooks()).toEqual([book]);
  });

  it('takes the book ID from the identifier the package names as unique', async () => {
    const { library } = await machineWithNewLibrary();

    const result = await library.addBook(
      await epubFile({
        ...zauberberg,
        identifier: 'urn:uuid:5f3c1d2e-0000-4000-8000-000000000001',
        otherIdentifiers: ['urn:isbn:9783596294312'],
      }),
    );

    expect(result).toMatchObject({
      book: { bookId: 'urn:uuid:5f3c1d2e-0000-4000-8000-000000000001' },
    });
  });

  it('joins several authors with a comma', async () => {
    const { library } = await machineWithNewLibrary();

    const result = await library.addBook(
      await epubFile({
        identifier: 'urn:isbn:9780262033848',
        title: 'Introduction to Algorithms',
        creators: ['Thomas H. Cormen', 'Charles E. Leiserson', 'Ronald L. Rivest'],
      }),
    );

    expect(result).toMatchObject({
      book: { author: 'Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest' },
    });
  });

  it('uses the file name as title and leaves the author empty without metadata', async () => {
    const { library } = await machineWithNewLibrary();

    const result = await library.addBook(
      await epubFile({ identifier: 'urn:isbn:9783150000014' }, 'Faust.epub'),
    );

    expect(result).toMatchObject({ book: { title: 'Faust', author: '' } });
  });

  it('gives a book without identifier a random book ID', async () => {
    const { library } = await machineWithNewLibrary();

    const first = await library.addBook(await epubFile({ title: 'Ohne Kennung', text: 'Eins' }));
    const second = await library.addBook(await epubFile({ title: 'Ohne Kennung', text: 'Zwei' }));

    const bookIds = (await library.listBooks()).map((book) => book.bookId);
    expect(bookIds).toHaveLength(2);
    expect(bookIds[0]).toMatch(uuidBookId);
    expect(bookIds[1]).toMatch(uuidBookId);
    expect(bookIds[0]).not.toEqual(bookIds[1]);
    expect(first).toMatchObject({ status: 'added' });
    expect(second).toMatchObject({ status: 'added' });
  });

  it('copies the book into the app data folder and never changes the original', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);
    await library.createNewLibrary(await temporaryFolder());
    const original = await epubFile(zauberberg);
    const content = await readFile(original);

    await library.addBook(original);

    expect(await readFile(original)).toEqual(content);
    const copies = await readdir(join(appDataPath, 'books'));
    expect(copies).toHaveLength(1);
    expect(await readFile(join(appDataPath, 'books', copies[0] ?? ''))).toEqual(content);
  });

  it('keeps the book when the original is deleted', async () => {
    const appDataPath = await temporaryFolder();
    const library = startOn(appDataPath);
    await library.createNewLibrary(await temporaryFolder());
    const original = await epubFile(zauberberg);
    const content = await readFile(original);
    await library.addBook(original);

    await rm(original);
    const restarted = startOn(appDataPath);
    await restarted.openSavedLibrary();

    expect(await restarted.listBooks()).toMatchObject([
      { bookId: 'urn:isbn:9783596294312', availableOnThisMachine: true },
    ]);
    const opening = await restarted.openBook('urn:isbn:9783596294312');
    expect(opening.status).toBe('opened');
    if (opening.status === 'opened') expect(await readFile(opening.bookPath)).toEqual(content);
  });

  it('writes one book data file per book with book ID, title, author and fingerprint', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const zauberbergFile = await epubFile(zauberberg);
    const faustFile = await epubFile({
      identifier: 'urn:isbn:9783150000014',
      title: 'Faust',
      creators: ['Johann Wolfgang von Goethe'],
    });

    await library.addBook(zauberbergFile);
    await library.addBook(faustFile);

    const bookData = await bookDataFiles(libraryPath);
    expect(bookData).toHaveLength(2);
    expect(bookData).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          bookId: 'urn:isbn:9783596294312',
          title: 'Der Zauberberg',
          author: 'Thomas Mann',
          fingerprints: [await fingerprintOf(zauberbergFile)],
        }),
        expect.objectContaining({
          bookId: 'urn:isbn:9783150000014',
          title: 'Faust',
          author: 'Johann Wolfgang von Goethe',
          fingerprints: [await fingerprintOf(faustFile)],
        }),
      ]),
    );
  });

  it('creates the note folder with an identity file right away, even empty', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await library.addBook(await epubFile(zauberberg));

    const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
    expect(await readdir(noteFolder)).toEqual(['.alexandria-book']);
    expect((await readFile(join(noteFolder, '.alexandria-book'), 'utf8')).trim()).toBe(
      'urn:isbn:9783596294312',
    );
  });

  it('names the note folder safely when the title has forbidden characters', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await library.addBook(
      await epubFile({ identifier: 'urn:isbn:1', title: 'Was ist Aufklärung? / Essays.' }),
    );

    const [noteFolder, ...others] = await readdir(join(libraryPath, 'notes'));
    expect(others).toEqual([]);
    expect(noteFolder).toContain('Was ist Aufklärung');
    expect(noteFolder).not.toMatch(/[<>:"/\\|?*]|[. ]$/);
  });

  it('gives two books with the same title their own note folders', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await library.addBook(await epubFile({ identifier: 'urn:isbn:1', title: 'Gedichte' }));
    await library.addBook(await epubFile({ identifier: 'urn:isbn:2', title: 'Gedichte' }));

    expect(await readdir(join(libraryPath, 'notes'))).toHaveLength(2);
  });

  it('creates no duplicate when the same file is added again', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const file = await epubFile(zauberberg);
    await library.addBook(file);

    const result = await library.addBook(file);

    expect(result).toMatchObject({
      status: 'alreadyExists',
      book: { bookId: 'urn:isbn:9783596294312' },
    });
    expect(await library.listBooks()).toHaveLength(1);
    expect(await bookDataFiles(libraryPath)).toHaveLength(1);
    expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Der Zauberberg']);
  });

  it('refuses to add a book while no library is open', async () => {
    const library = await machine();

    await expect(library.addBook(await epubFile(zauberberg))).rejects.toThrow();
  });
});

describe('second machine', () => {
  async function twoMachinesSharingALibrary() {
    const { library: first, libraryPath } = await machineWithNewLibrary();
    const second = await machine();
    await second.openExistingLibrary(libraryPath);
    return { first, second, libraryPath };
  }

  it('shows a book added on another machine as not available on this machine', async () => {
    const { first, second } = await twoMachinesSharingALibrary();

    await first.addBook(await epubFile(zauberberg));

    expect(await second.listBooks()).toEqual([
      {
        bookId: 'urn:isbn:9783596294312',
        title: 'Der Zauberberg',
        author: 'Thomas Mann',
        readingProgressPercent: 0,
        availableOnThisMachine: false,
      },
    ]);
  });

  it('assigns an EPUB without identifier to its book ID via the fingerprint', async () => {
    const { first, second, libraryPath } = await twoMachinesSharingALibrary();
    const book: TestEpub = { title: 'Ohne Kennung', creators: ['Anonym'] };
    const added = await first.addBook(await epubFile(book));

    const addedAgain = await second.addBook(await epubFile(book, 'kopie.epub'));

    expect(addedAgain).toEqual({
      status: 'added',
      book: { ...added.book, availableOnThisMachine: true },
    });
    expect(added.book.bookId).toMatch(uuidBookId);
    expect(await second.listBooks()).toHaveLength(1);
    expect(await bookDataFiles(libraryPath)).toHaveLength(1);
    expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Ohne Kennung']);
  });

  it('connects a book with identifier to the note folder from the other machine', async () => {
    const { first, second, libraryPath } = await twoMachinesSharingALibrary();
    await first.addBook(await epubFile(zauberberg));

    const result = await second.addBook(await epubFile(zauberberg));

    expect(result).toMatchObject({ status: 'added', book: { availableOnThisMachine: true } });
    expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Der Zauberberg']);
    expect(await bookDataFiles(libraryPath)).toHaveLength(1);
  });
});

describe('book list', () => {
  it('is empty in a new library', async () => {
    const { library } = await machineWithNewLibrary();

    expect(await library.listBooks()).toEqual([]);
  });

  it('lists the most recently opened book first and never opened books last', async () => {
    const clock = testClock();
    const library = await machine({ clock });
    await library.createNewLibrary(await temporaryFolder());
    for (const [isbn, title] of [
      ['1', 'Anna Karenina'],
      ['2', 'Buddenbrooks'],
      ['3', 'Candide'],
    ] as const) {
      await library.addBook(await epubFile({ identifier: `urn:isbn:${isbn}`, title }));
    }

    await library.openBook('urn:isbn:3');
    clock.advanceMinutes(5);
    await library.openBook('urn:isbn:1');

    const titles = (await library.listBooks()).map((book) => book.title);
    expect(titles).toEqual(['Anna Karenina', 'Candide', 'Buddenbrooks']);
  });

  it('lists never opened books by title', async () => {
    const { library } = await machineWithNewLibrary();
    for (const [isbn, title] of [
      ['1', 'Zorba'],
      ['2', 'Effi Briest'],
      ['3', 'Ödipus'],
    ] as const) {
      await library.addBook(await epubFile({ identifier: `urn:isbn:${isbn}`, title }));
    }

    const titles = (await library.listBooks()).map((book) => book.title);
    expect(titles).toEqual(['Effi Briest', 'Ödipus', 'Zorba']);
  });

  it('shows the order from another machine', async () => {
    const clock = testClock();
    const first = await machine({ clock });
    const libraryPath = await temporaryFolder();
    await first.createNewLibrary(libraryPath);
    await first.addBook(await epubFile({ identifier: 'urn:isbn:1', title: 'Anna Karenina' }));
    await first.addBook(await epubFile({ identifier: 'urn:isbn:2', title: 'Buddenbrooks' }));
    await first.openBook('urn:isbn:2');
    const second = await machine();
    await second.openExistingLibrary(libraryPath);

    const titles = (await second.listBooks()).map((book) => book.title);
    expect(titles).toEqual(['Buddenbrooks', 'Anna Karenina']);
  });
});

describe('open book', () => {
  it('reports a book without a local copy as not on this machine', async () => {
    const { library: first, libraryPath } = await machineWithNewLibrary();
    await first.addBook(await epubFile(zauberberg));
    const second = await machine();
    await second.openExistingLibrary(libraryPath);

    expect(await second.openBook('urn:isbn:9783596294312')).toEqual({
      status: 'notOnThisMachine',
    });
  });
});
