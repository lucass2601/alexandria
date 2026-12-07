import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { machine, startOn, temporaryFolder, testClock, type TestClock } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };

const chapterTwo = { cfi: 'epubcfi(/6/4!/4/2/1:0)', percent: 12.5 };
const chapterThree = { cfi: 'epubcfi(/6/6!/4/8/1:17)', percent: 25 };
const chapterFour = { cfi: 'epubcfi(/6/8!/4/2/1:3)', percent: 37.5 };

/** A machine with a new library that holds the Zauberberg, and a look at the library from outside. */
async function readingMachine(clock: TestClock = testClock()) {
  const appDataPath = await temporaryFolder();
  const library = startOn(appDataPath, { clock });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const observer = await machine();
  await observer.openExistingLibrary(libraryPath);
  return { library, appDataPath, libraryPath, observer };
}

/** The reading progress in percent as the library shows it to another machine, i.e. as stored. */
async function storedPercent(observer: Library): Promise<number | undefined> {
  const books = await observer.listBooks();
  return books.find((book) => book.bookId === bookId)?.readingProgressPercent;
}

async function openedProgress(library: Library) {
  const opening = await library.openBook(bookId);
  if (opening.status !== 'opened') throw new Error('The book did not open.');
  return opening.readingProgress;
}

describe('reading progress', () => {
  it('is empty for a book never read', async () => {
    const { library } = await readingMachine();

    expect(await openedProgress(library)).toBeUndefined();
    expect(await storedPercent(library)).toBe(0);
  });

  it('is given when the book is opened again, also after a restart', async () => {
    const { library, appDataPath } = await readingMachine();

    await library.saveReadingProgress(bookId, chapterThree);
    await library.flushReadingProgress();
    const restarted = startOn(appDataPath);
    await restarted.openSavedLibrary();

    expect(await openedProgress(restarted)).toEqual(chapterThree);
    expect(await storedPercent(restarted)).toBe(25);
  });

  it('is stored in the book data file with place, percent and time', async () => {
    const clock = testClock('2026-12-06T20:15:00Z');
    const { library, libraryPath } = await readingMachine(clock);

    await library.saveReadingProgress(bookId, chapterThree);
    await library.flushReadingProgress();

    const folder = join(libraryPath, '.alexandria', 'books');
    const [fileName] = await readdir(folder);
    const bookData = JSON.parse(await readFile(join(folder, fileName ?? ''), 'utf8')) as unknown;
    expect(bookData).toMatchObject({
      bookId,
      title: 'Der Zauberberg',
      readingProgress: { ...chapterThree, savedAt: '2026-12-06T20:15:00.000Z' },
    });
  });

  it('is saved at once when reading starts, then at most every five seconds', async () => {
    const clock = testClock();
    const { library, observer } = await readingMachine(clock);

    await library.saveReadingProgress(bookId, chapterTwo);
    expect(await storedPercent(observer)).toBe(12.5);

    clock.advanceSeconds(2);
    await library.saveReadingProgress(bookId, chapterThree);
    clock.advanceSeconds(2);
    await library.saveReadingProgress(bookId, chapterFour);
    expect(await storedPercent(observer)).toBe(12.5);

    clock.advanceSeconds(1);
    await vi.waitFor(async () => {
      expect(await storedPercent(observer)).toBe(37.5);
    });
  });

  it('held back while reading is saved at once when flushed, e.g. on leaving the reading view', async () => {
    const clock = testClock();
    const { library, observer } = await readingMachine(clock);
    await library.saveReadingProgress(bookId, chapterTwo);
    clock.advanceSeconds(1);
    await library.saveReadingProgress(bookId, chapterThree);

    await library.flushReadingProgress();

    expect(await storedPercent(observer)).toBe(25);
    // Nothing is left to be saved later.
    clock.advanceSeconds(10);
    await library.flushReadingProgress();
    expect(await storedPercent(observer)).toBe(25);
  });

  it('is given at once when the book is opened again, even if it was held back', async () => {
    const clock = testClock();
    const { library } = await readingMachine(clock);
    await library.saveReadingProgress(bookId, chapterTwo);
    clock.advanceSeconds(1);
    await library.saveReadingProgress(bookId, chapterThree);

    expect(await openedProgress(library)).toEqual(chapterThree);
  });

  it('keeps "last opened" when saved', async () => {
    const clock = testClock();
    const { library, observer } = await readingMachine(clock);
    await library.addBook(
      await writeEpub(await temporaryFolder(), 'faust.epub', {
        identifier: 'urn:isbn:9783150000014',
        title: 'Faust',
      }),
    );
    await library.openBook(bookId);
    clock.advanceMinutes(1);
    await library.openBook('urn:isbn:9783150000014');

    await library.saveReadingProgress(bookId, chapterThree);
    await library.flushReadingProgress();

    const titles = (await observer.listBooks()).map((book) => book.title);
    expect(titles).toEqual(['Faust', 'Der Zauberberg']);
  });

  it('of two machines reading the same book, the one saved last wins', async () => {
    const { library: first, libraryPath } = await readingMachine();
    const second = await machine();
    await second.openExistingLibrary(libraryPath);
    await second.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));

    await first.saveReadingProgress(bookId, chapterThree);
    await first.flushReadingProgress();
    await second.saveReadingProgress(bookId, chapterTwo);
    await second.flushReadingProgress();

    expect(await openedProgress(first)).toEqual(chapterTwo);
    expect(await openedProgress(second)).toEqual(chapterTwo);
  });

  it('never brings back a book that was removed from the library meanwhile', async () => {
    const { library, libraryPath } = await readingMachine();
    // Removed on another machine: its book data file is gone.
    const folder = join(libraryPath, '.alexandria', 'books');
    for (const name of await readdir(folder)) await rm(join(folder, name));

    await library.saveReadingProgress(bookId, chapterThree);
    await library.flushReadingProgress();

    expect(await library.listBooks()).toEqual([]);
  });
});
