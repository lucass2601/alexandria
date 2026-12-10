import { chmod, mkdir, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import { contentOf, machine, temporaryFolder, testClock } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };
const otherBookId = 'urn:isbn:9783150099001';
const verwandlung: TestEpub = {
  identifier: otherBookId,
  title: 'Die Verwandlung',
  creators: ['Kafka'],
};

/** Stands in for the bytes of an image: the library never looks into them. */
const imageBytes = new Uint8Array(
  Buffer.from('a screenshot, byte for byte as the clipboard held it'),
);

/** 10 December 2026, 14:30 and some seconds, in the time zone of this machine. */
const pastingTime = new Date(2026, 11, 10, 14, 30, 59);

/** A machine with a new library that holds the Zauberberg, opened for reading at `pastingTime`. */
async function readingZauberberg() {
  const library = await machine({ clock: testClock(pastingTime.toISOString()) });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  await library.openBook(bookId);
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  return { library, libraryPath, noteFolder };
}

const png = { content: imageBytes, extension: 'png' };

describe('creating an image from data in the note folder', () => {
  it('names it after the date and time of pasting, and keeps its bytes as they are', async () => {
    const { library, noteFolder } = await readingZauberberg();

    expect(await library.createNoteImage(bookId, '', png)).toEqual({
      status: 'created',
      path: 'Bild 2026-12-10 1430.png',
    });
    expect(new Uint8Array(await readFile(join(noteFolder, 'Bild 2026-12-10 1430.png')))).toEqual(
      imageBytes,
    );
  });

  it('puts it into the folder of the note, also a subfolder', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Teil 1', 'Figuren'), { recursive: true });

    expect(await library.createNoteImage(bookId, 'Teil 1/Figuren', png)).toEqual({
      status: 'created',
      path: 'Teil 1/Figuren/Bild 2026-12-10 1430.png',
    });
    expect(await readdir(join(noteFolder, 'Teil 1', 'Figuren'))).toEqual([
      'Bild 2026-12-10 1430.png',
    ]);
  });

  it('numbers the name when it is taken, also in another letter case', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await writeFile(join(noteFolder, 'bild 2026-12-10 1430.PNG'), 'an image of the reader');

    expect(await library.createNoteImage(bookId, '', png)).toEqual({
      status: 'created',
      path: 'Bild 2026-12-10 1430 (2).png',
    });
    expect(await library.createNoteImage(bookId, '', png)).toEqual({
      status: 'created',
      path: 'Bild 2026-12-10 1430 (3).png',
    });
    expect(await readFile(join(noteFolder, 'bild 2026-12-10 1430.PNG'), 'utf8')).toBe(
      'an image of the reader',
    );
  });

  it('never lets two images pasted at the same time overwrite each other', async () => {
    const { library, noteFolder } = await readingZauberberg();
    const other = new Uint8Array(Buffer.from('another screenshot'));

    const creations = await Promise.all([
      library.createNoteImage(bookId, '', png),
      library.createNoteImage(bookId, '', { content: other, extension: 'png' }),
    ]);

    const paths = creations.map((creation) =>
      creation.status === 'created' ? creation.path : creation.status,
    );
    expect(paths.sort()).toEqual(['Bild 2026-12-10 1430 (2).png', 'Bild 2026-12-10 1430.png']);
    const contents = await Promise.all(
      paths.map(async (path) => Buffer.from(await readFile(join(noteFolder, path))).toString()),
    );
    expect(contents.sort()).toEqual(
      [Buffer.from(imageBytes).toString(), Buffer.from(other).toString()].sort(),
    );
  });

  it('takes every image type a note can show, in any letter case', async () => {
    const { library } = await readingZauberberg();

    for (const extension of ['jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'PNG']) {
      expect(await library.createNoteImage(bookId, '', { content: imageBytes, extension })).toEqual(
        { status: 'created', path: `Bild 2026-12-10 1430.${extension.toLowerCase()}` },
      );
    }
  });

  it('refuses data that is no image a note can show, and writes nothing', async () => {
    const { library, noteFolder } = await readingZauberberg();
    const before = await contentOf(noteFolder);

    for (const extension of ['md', 'txt', 'html', 'pdf', '', '.png', 'png/../x']) {
      expect(await library.createNoteImage(bookId, '', { content: imageBytes, extension })).toEqual(
        { status: 'notAnImage' },
      );
    }
    expect(await contentOf(noteFolder)).toEqual(before);
  });

  it('is refused if the folder is read-only, and leaves no half file behind', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Geschützt'));
    await chmod(join(noteFolder, 'Geschützt'), 0o555);
    try {
      expect(await library.createNoteImage(bookId, 'Geschützt', png)).toEqual({
        status: 'writeFailed',
      });
      expect(await readdir(join(noteFolder, 'Geschützt'))).toEqual([]);
    } finally {
      await chmod(join(noteFolder, 'Geschützt'), 0o755);
    }
  });

  it('is refused if the folder is gone, without creating it', async () => {
    const { library, noteFolder } = await readingZauberberg();

    expect(await library.createNoteImage(bookId, 'Fehlt', png)).toEqual({ status: 'writeFailed' });
    await expect(stat(join(noteFolder, 'Fehlt'))).rejects.toThrow();

    await rm(noteFolder, { recursive: true });
    expect(await library.createNoteImage(bookId, '', png)).toEqual({ status: 'writeFailed' });
    await expect(stat(noteFolder)).rejects.toThrow();
  });

  it('never writes outside the note folder, however the folder leads there', async () => {
    const { library, libraryPath, noteFolder } = await readingZauberberg();
    const outside = join(libraryPath, 'draussen');
    await mkdir(outside);
    await symlink(outside, join(noteFolder, 'verweis'), 'dir');
    await mkdir(join(noteFolder, '.versteckt'));
    const before = await contentOf(libraryPath);

    for (const folder of ['..', 'Teil 1/../..', '/tmp', outside, '.versteckt', '..\\draussen']) {
      await expect(library.createNoteImage(bookId, folder, png)).rejects.toThrow();
    }
    expect(await library.createNoteImage(bookId, 'verweis', png)).toEqual({
      status: 'writeFailed',
    });
    expect(await contentOf(libraryPath)).toEqual(before);
  });

  it('works only for the book opened for reading', async () => {
    const { library, libraryPath } = await readingZauberberg();
    await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', verwandlung));
    const before = await contentOf(libraryPath);

    await expect(library.createNoteImage(otherBookId, '', png)).rejects.toThrow();
    expect(await contentOf(libraryPath)).toEqual(before);

    await library.openBook(otherBookId);
    expect(await library.createNoteImage(otherBookId, '', png)).toEqual({
      status: 'created',
      path: 'Bild 2026-12-10 1430.png',
    });
    await expect(library.createNoteImage(bookId, '', png)).rejects.toThrow();
  });

  it('does not show the image in the note tree', async () => {
    const { library } = await readingZauberberg();

    await library.createNoteImage(bookId, '', png);

    expect(await library.readNoteTree(bookId)).toEqual([]);
  });
});
