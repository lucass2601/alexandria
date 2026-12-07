// Supplying the missing file of a book on a second machine: the library is synced, the book's
// local copy is not. Two machines are two module instances on the same library, each with its own
// app data folder.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestEpub } from '../../../test-support/epub';
import {
  contentOf,
  epubFile,
  fingerprintOf,
  machine,
  startOn,
  temporaryFolder,
  testTrash,
} from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = {
  identifier: bookId,
  title: 'Der Zauberberg',
  creators: ['Thomas Mann'],
};
const faust: TestEpub = { identifier: 'urn:isbn:9783150000014', title: 'Faust' };
const withoutIdentifier: TestEpub = { title: 'Ohne Kennung', creators: ['Anonym'] };

/**
 * Two machines sharing a library: the book was added on the first; the second has the library,
 * but no local copy of the book.
 */
async function bookMissingOnSecondMachine(book: TestEpub = zauberberg) {
  const libraryPath = await temporaryFolder();
  const trash = await testTrash();
  const first = await machine({ trash });
  await first.createNewLibrary(libraryPath);
  const fileOnFirstMachine = await epubFile(book);
  const addition = await first.addBook(fileOnFirstMachine);
  if (addition.status !== 'added') throw new Error(`Adding failed: ${addition.status}`);
  const secondAppDataPath = await temporaryFolder();
  const second = startOn(secondAppDataPath);
  await second.openExistingLibrary(libraryPath);
  return {
    first,
    second,
    libraryPath,
    secondAppDataPath,
    fileOnFirstMachine,
    bookId: addition.book.bookId,
  };
}

/** The fingerprints of the known files of a book, as its book data file holds them. */
async function storedFingerprints(libraryPath: string, id: string): Promise<unknown> {
  const folder = join(libraryPath, '.alexandria', 'books');
  for (const name of await readdir(folder)) {
    const data = JSON.parse(await readFile(join(folder, name), 'utf8')) as Record<string, unknown>;
    if (data.bookId === id) return data.fingerprints;
  }
  throw new Error(`No book data for ${id}`);
}

describe('supply missing book file: accepted', () => {
  it('takes a file with the book ID, copies it to this machine and leaves the file as it is', async () => {
    const { second } = await bookMissingOnSecondMachine();
    const file = await epubFile(zauberberg, 'zauberberg-vom-stick.epub');
    const content = await readFile(file);

    const result = await second.supplyBookFile(bookId, file);

    const book = {
      bookId,
      title: 'Der Zauberberg',
      author: 'Thomas Mann',
      readingProgressPercent: 0,
      availableOnThisMachine: true,
    };
    expect(result).toEqual({ status: 'supplied', book });
    expect(await second.listBooks()).toEqual([book]);
    expect(await readFile(file)).toEqual(content);
    const opening = await second.openBook(bookId);
    expect(opening.status).toBe('opened');
    if (opening.status === 'opened') expect(await readFile(opening.bookPath)).toEqual(content);
  });

  it('takes another file with the book ID, e.g. another edition, and knows its fingerprint from now on', async () => {
    const { second, libraryPath, fileOnFirstMachine } = await bookMissingOnSecondMachine();
    const otherEdition = await epubFile({ ...zauberberg, text: 'Korrigierte Fassung.' });

    const result = await second.supplyBookFile(bookId, otherEdition);

    expect(result).toMatchObject({ status: 'supplied', book: { availableOnThisMachine: true } });
    expect(await storedFingerprints(libraryPath, bookId)).toEqual([
      await fingerprintOf(fileOnFirstMachine),
      await fingerprintOf(otherEdition),
    ]);
  });

  it('takes a file without identifier whose fingerprint is known for the book', async () => {
    const setup = await bookMissingOnSecondMachine(withoutIdentifier);
    const { second, libraryPath, fileOnFirstMachine } = setup;
    const sameFile = await epubFile(withoutIdentifier, 'kopie.epub');

    const result = await second.supplyBookFile(setup.bookId, sameFile);

    expect(result).toEqual({
      status: 'supplied',
      book: {
        bookId: setup.bookId,
        title: 'Ohne Kennung',
        author: 'Anonym',
        readingProgressPercent: 0,
        availableOnThisMachine: true,
      },
    });
    expect(await storedFingerprints(libraryPath, setup.bookId)).toEqual([
      await fingerprintOf(fileOnFirstMachine),
    ]);
  });

  it('opens the book where the reader left off on the other machine, with the note opened last', async () => {
    const { first, second } = await bookMissingOnSecondMachine();
    await first.openBook(bookId);
    await first.saveReadingProgress(bookId, { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 42 });
    await first.flushReadingProgress();
    await first.createNote(bookId, '', 'Gedanken');
    await first.openNote(bookId, 'Gedanken.md');

    await second.supplyBookFile(bookId, await epubFile(zauberberg));
    const opening = await second.openBook(bookId);

    expect(opening).toMatchObject({
      status: 'opened',
      readingProgress: { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 42 },
      lastOpenNote: 'Gedanken.md',
    });
  });

  it('leaves the note folder from the other machine as it is', async () => {
    const { first, second, libraryPath } = await bookMissingOnSecondMachine();
    await first.createNote(bookId, '', 'Gedanken');
    const notesBefore = await contentOf(join(libraryPath, 'notes'));

    await second.supplyBookFile(bookId, await epubFile(zauberberg));

    expect(await contentOf(join(libraryPath, 'notes'))).toEqual(notesBefore);
  });

  it('changes nothing if this machine has the book already, e.g. added in the meantime', async () => {
    const { second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    await second.addBook(await epubFile(zauberberg));
    const otherEdition = await epubFile({ ...zauberberg, text: 'Korrigierte Fassung.' });
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(otherEdition));

    const result = await second.supplyBookFile(bookId, otherEdition);

    expect(result).toMatchObject({
      status: 'alreadyOnThisMachine',
      book: { bookId, availableOnThisMachine: true },
    });
    expect(await contentOf(libraryPath, secondAppDataPath, dirname(otherEdition))).toEqual(before);
  });
});

describe('supply missing book file: refused', () => {
  it('refuses a file of another book and changes nothing', async () => {
    const { second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    const otherBook = await epubFile(faust);
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(otherBook));

    const result = await second.supplyBookFile(bookId, otherBook);

    expect(result).toEqual({ status: 'otherBook' });
    expect(await contentOf(libraryPath, secondAppDataPath, dirname(otherBook))).toEqual(before);
    expect(await second.listBooks()).toMatchObject([{ bookId, availableOnThisMachine: false }]);
  });

  it('refuses the file of another book in the library, also when that one is missing too', async () => {
    const { first, second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    await first.addBook(await epubFile(faust));
    const faustFile = await epubFile(faust);
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(faustFile));

    const result = await second.supplyBookFile(bookId, faustFile);

    expect(result).toEqual({ status: 'otherBook' });
    expect(await contentOf(libraryPath, secondAppDataPath, dirname(faustFile))).toEqual(before);
  });

  it('refuses a file without identifier whose fingerprint is not known for the book', async () => {
    const setup = await bookMissingOnSecondMachine(withoutIdentifier);
    const { second, libraryPath, secondAppDataPath } = setup;
    const otherFile = await epubFile({ ...withoutIdentifier, text: 'Ein anderer Text.' });
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(otherFile));

    const result = await second.supplyBookFile(setup.bookId, otherFile);

    expect(result).toEqual({ status: 'otherBook' });
    expect(await contentOf(libraryPath, secondAppDataPath, dirname(otherFile))).toEqual(before);
  });

  it('refuses a file without identifier for a book with identifier', async () => {
    const { second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    const file = await epubFile({ ...zauberberg, identifier: undefined });
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(file));

    expect(await second.supplyBookFile(bookId, file)).toEqual({ status: 'otherBook' });

    expect(await contentOf(libraryPath, secondAppDataPath, dirname(file))).toEqual(before);
  });

  it('refuses a file that is no EPUB and changes nothing', async () => {
    const { second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    const folder = await temporaryFolder();
    const file = join(folder, 'zauberberg.epub');
    await writeFile(file, 'Das ist kein Buch.');
    const before = await contentOf(libraryPath, secondAppDataPath, folder);

    expect(await second.supplyBookFile(bookId, file)).toEqual({ status: 'unsupportedFormat' });

    expect(await contentOf(libraryPath, secondAppDataPath, folder)).toEqual(before);
  });

  it('refuses a copy-protected file of the book and changes nothing', async () => {
    const { second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    const file = await epubFile({
      ...zauberberg,
      zipEntries: { 'META-INF/rights.xml': '<rights/>' },
    });
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(file));

    expect(await second.supplyBookFile(bookId, file)).toEqual({ status: 'copyProtected' });

    expect(await contentOf(libraryPath, secondAppDataPath, dirname(file))).toEqual(before);
  });

  it('fails for a book removed from the library on the other machine, and adds nothing', async () => {
    const { first, second, libraryPath, secondAppDataPath } = await bookMissingOnSecondMachine();
    await first.removeBook(bookId, 'deleteEverything');
    const file = await epubFile(zauberberg);
    const before = await contentOf(libraryPath, secondAppDataPath, dirname(file));

    await expect(second.supplyBookFile(bookId, file)).rejects.toThrow();

    expect(await contentOf(libraryPath, secondAppDataPath, dirname(file))).toEqual(before);
    expect(await second.listBooks()).toEqual([]);
  });
});
