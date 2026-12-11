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
const imageText = 'a photo, byte for byte as it lies on the desktop';

/** 10 December 2026, 14:30 and some seconds, in the time zone of this machine. */
const droppingTime = new Date(2026, 11, 10, 14, 30, 59);

/**
 * A machine with a new library that holds the Zauberberg, opened for reading at `droppingTime`,
 * and a folder outside the library with the reader's files.
 */
async function readingZauberberg() {
  const library = await machine({ clock: testClock(droppingTime.toISOString()) });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  await library.openBook(bookId);
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  const desktop = await temporaryFolder();
  return { library, libraryPath, noteFolder, desktop };
}

/** Puts a file the reader has, e.g. on the desktop; gives its path. */
async function fileOfReader(folder: string, name: string, content = imageText): Promise<string> {
  const path = join(folder, name);
  await writeFile(path, content);
  return path;
}

describe('adopting an image file into the note folder', () => {
  it('copies it under its own name, and the original stays where it was', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    const photo = await fileOfReader(desktop, 'Hafen von Hamburg.jpg');

    expect(await library.adoptNoteImageFile(bookId, '', photo)).toEqual({
      status: 'created',
      path: 'Hafen von Hamburg.jpg',
    });
    expect(await readFile(join(noteFolder, 'Hafen von Hamburg.jpg'), 'utf8')).toBe(imageText);
    expect(await readFile(photo, 'utf8')).toBe(imageText);
  });

  it('puts the copy into the folder of the note, also a subfolder', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Teil 1', 'Figuren'), { recursive: true });
    const photo = await fileOfReader(desktop, 'Hans Castorp.PNG');

    expect(await library.adoptNoteImageFile(bookId, 'Teil 1/Figuren', photo)).toEqual({
      status: 'created',
      path: 'Teil 1/Figuren/Hans Castorp.PNG',
    });
    expect(await readdir(join(noteFolder, 'Teil 1', 'Figuren'))).toEqual(['Hans Castorp.PNG']);
  });

  it('numbers the name when it is taken, also in another letter case', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    await writeFile(join(noteFolder, 'karte.PNG'), 'an image of the reader');
    const map = await fileOfReader(desktop, 'Karte.png');

    expect(await library.adoptNoteImageFile(bookId, '', map)).toEqual({
      status: 'created',
      path: 'Karte (2).png',
    });
    expect(await library.adoptNoteImageFile(bookId, '', map)).toEqual({
      status: 'created',
      path: 'Karte (3).png',
    });
    expect(await readFile(join(noteFolder, 'karte.PNG'), 'utf8')).toBe('an image of the reader');
    expect(await readFile(join(noteFolder, 'Karte (3).png'), 'utf8')).toBe(imageText);
  });

  it('names the copy after the time if its name breaks the naming rules', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();

    for (const name of ['.versteckt.png', 'CON.png', 'nul.JPG', 'Akt: 1.png', 'Frage?.gif']) {
      const creation = await library.adoptNoteImageFile(
        bookId,
        '',
        await fileOfReader(desktop, name),
      );
      const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
      expect(creation).toEqual({
        status: 'created',
        path: expect.stringMatching(
          new RegExp(`^Bild 2026-12-10 1430( \\(\\d\\))?\\.${extension}$`),
        ) as unknown,
      });
    }
    // Beside the identity file of the note folder.
    expect((await readdir(noteFolder)).filter((name) => !name.startsWith('.')).sort()).toEqual([
      'Bild 2026-12-10 1430 (2).png',
      'Bild 2026-12-10 1430 (3).png',
      'Bild 2026-12-10 1430.gif',
      'Bild 2026-12-10 1430.jpg',
      'Bild 2026-12-10 1430.png',
    ]);
  });

  it('only links a file that lies in the folder of the note already, without copying it', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Teil 1'));
    const photo = await fileOfReader(join(noteFolder, 'Teil 1'), 'Sanatorium.webp');
    const before = await contentOf(noteFolder);

    expect(await library.adoptNoteImageFile(bookId, 'Teil 1', photo)).toEqual({
      status: 'created',
      path: 'Teil 1/Sanatorium.webp',
    });
    expect(await contentOf(noteFolder)).toEqual(before);
  });

  it('copies a file from another folder of the note folder', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Teil 1'));
    const photo = await fileOfReader(noteFolder, 'Sanatorium.webp');

    expect(await library.adoptNoteImageFile(bookId, 'Teil 1', photo)).toEqual({
      status: 'created',
      path: 'Teil 1/Sanatorium.webp',
    });
    expect(await readFile(photo, 'utf8')).toBe(imageText);
  });

  it('copies a hidden file of the folder of the note under a name the note can show', async () => {
    const { library, noteFolder } = await readingZauberberg();
    const hidden = await fileOfReader(noteFolder, '.versteckt.png');

    expect(await library.adoptNoteImageFile(bookId, '', hidden)).toEqual({
      status: 'created',
      path: 'Bild 2026-12-10 1430.png',
    });
    expect(await readFile(join(noteFolder, 'Bild 2026-12-10 1430.png'), 'utf8')).toBe(imageText);
  });

  it('copies images of any size whole', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    const large = Buffer.alloc(24 * 1024 * 1024 + 7);
    for (let at = 0; at < large.length; at += 4093) large[at] = at % 251;
    const photo = join(desktop, 'Panorama.avif');
    await writeFile(photo, large);

    expect(await library.adoptNoteImageFile(bookId, '', photo)).toEqual({
      status: 'created',
      path: 'Panorama.avif',
    });
    expect((await readFile(join(noteFolder, 'Panorama.avif'))).equals(large)).toBe(true);
  });

  it('takes every image type a note can show, in any letter case', async () => {
    const { library, desktop } = await readingZauberberg();

    for (const name of [
      'a.png',
      'b.jpg',
      'c.jpeg',
      'd.gif',
      'e.webp',
      'f.svg',
      'g.avif',
      'h.JPG',
    ]) {
      expect(
        await library.adoptNoteImageFile(bookId, '', await fileOfReader(desktop, name)),
      ).toEqual({ status: 'created', path: name });
    }
  });

  it('refuses files that are no image a note can show, and writes nothing', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    await mkdir(join(desktop, 'Ordner.png.d'));
    const before = await contentOf(noteFolder);

    for (const name of [
      'Bericht.pdf',
      'Notiz.md',
      'Seite.html',
      'ohne Endung',
      'png',
      'x.png.txt',
    ]) {
      expect(
        await library.adoptNoteImageFile(bookId, '', await fileOfReader(desktop, name)),
      ).toEqual({ status: 'notAnImage' });
    }
    expect(await library.adoptNoteImageFile(bookId, '', join(desktop, 'Ordner.png.d'))).toEqual({
      status: 'notAnImage',
    });
    expect(await contentOf(noteFolder)).toEqual(before);
  });

  it('is refused if the file cannot be read, and writes nothing', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    await mkdir(join(desktop, 'Ordner.png'));
    const before = await contentOf(noteFolder);

    expect(await library.adoptNoteImageFile(bookId, '', join(desktop, 'fehlt.png'))).toEqual({
      status: 'writeFailed',
    });
    expect(await library.adoptNoteImageFile(bookId, '', join(desktop, 'Ordner.png'))).toEqual({
      status: 'writeFailed',
    });
    expect(await contentOf(noteFolder)).toEqual(before);
  });

  it('is refused if the folder is read-only, and leaves no half file behind', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    await mkdir(join(noteFolder, 'Geschützt'));
    await chmod(join(noteFolder, 'Geschützt'), 0o555);
    try {
      expect(
        await library.adoptNoteImageFile(
          bookId,
          'Geschützt',
          await fileOfReader(desktop, 'Karte.png'),
        ),
      ).toEqual({ status: 'writeFailed' });
      expect(await readdir(join(noteFolder, 'Geschützt'))).toEqual([]);
    } finally {
      await chmod(join(noteFolder, 'Geschützt'), 0o755);
    }
  });

  it('is refused if the folder is gone, without creating it', async () => {
    const { library, noteFolder, desktop } = await readingZauberberg();
    const map = await fileOfReader(desktop, 'Karte.png');

    expect(await library.adoptNoteImageFile(bookId, 'Fehlt', map)).toEqual({
      status: 'writeFailed',
    });
    await expect(stat(join(noteFolder, 'Fehlt'))).rejects.toThrow();

    await rm(noteFolder, { recursive: true });
    expect(await library.adoptNoteImageFile(bookId, '', map)).toEqual({ status: 'writeFailed' });
    await expect(stat(noteFolder)).rejects.toThrow();
  });

  it('never writes outside the note folder, however the folder leads there', async () => {
    const { library, libraryPath, noteFolder, desktop } = await readingZauberberg();
    const outside = join(libraryPath, 'draussen');
    await mkdir(outside);
    await symlink(outside, join(noteFolder, 'verweis'), 'dir');
    await mkdir(join(noteFolder, '.versteckt'));
    const map = await fileOfReader(desktop, 'Karte.png');
    const inOutside = await fileOfReader(outside, 'Karte.png');
    const before = await contentOf(libraryPath);

    for (const folder of ['..', 'Teil 1/../..', '/tmp', outside, '.versteckt', '..\\draussen']) {
      await expect(library.adoptNoteImageFile(bookId, folder, map)).rejects.toThrow();
    }
    expect(await library.adoptNoteImageFile(bookId, 'verweis', map)).toEqual({
      status: 'writeFailed',
    });
    // A file lying in the folder a link leads to is not in the note folder either.
    expect(await library.adoptNoteImageFile(bookId, 'verweis', inOutside)).toEqual({
      status: 'writeFailed',
    });
    expect(await contentOf(libraryPath)).toEqual(before);
  });

  it('works only for the book opened for reading', async () => {
    const { library, libraryPath, desktop } = await readingZauberberg();
    await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', verwandlung));
    const map = await fileOfReader(desktop, 'Karte.png');
    const before = await contentOf(libraryPath);

    await expect(library.adoptNoteImageFile(otherBookId, '', map)).rejects.toThrow();
    expect(await contentOf(libraryPath)).toEqual(before);

    await library.openBook(otherBookId);
    expect(await library.adoptNoteImageFile(otherBookId, '', map)).toEqual({
      status: 'created',
      path: 'Karte.png',
    });
    await expect(library.adoptNoteImageFile(bookId, '', map)).rejects.toThrow();
  });

  it('does not show the image in the note tree', async () => {
    const { library, desktop } = await readingZauberberg();

    await library.adoptNoteImageFile(bookId, '', await fileOfReader(desktop, 'Karte.png'));

    expect(await library.readNoteTree(bookId)).toEqual([]);
  });
});
