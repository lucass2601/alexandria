import { mkdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import { machine, temporaryFolder } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };
const otherBookId = 'urn:isbn:9783150099001';
const verwandlung: TestEpub = {
  identifier: otherBookId,
  title: 'Die Verwandlung',
  creators: ['Kafka'],
};

/** Stands in for the bytes of an image: the library never looks into them. */
const imageBytes = Buffer.from('not really a picture, but the library serves bytes as they are');

/** A machine with a new library that holds the Zauberberg, opened for reading. */
async function readingZauberberg() {
  const library = await machine();
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  await library.openBook(bookId);
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  return { library, libraryPath, noteFolder };
}

describe('images in the note folder', () => {
  it('are given with the type of their file, also from subfolders', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'bilder', 'karten'), { recursive: true });
    await writeFile(join(noteFolder, 'karte.png'), imageBytes);
    await writeFile(join(noteFolder, 'bilder', 'karten', 'Davos 1907.JPG'), imageBytes);

    expect(await library.readNoteImage(bookId, 'karte.png')).toEqual({
      content: imageBytes,
      type: 'image/png',
    });
    expect(await library.readNoteImage(bookId, 'bilder/karten/Davos 1907.JPG')).toEqual({
      content: imageBytes,
      type: 'image/jpeg',
    });
  });

  it('are given for every image type a note can show', async () => {
    const { library, noteFolder } = await readingZauberberg();
    const types = {
      'a.png': 'image/png',
      'b.jpg': 'image/jpeg',
      'c.jpeg': 'image/jpeg',
      'd.gif': 'image/gif',
      'e.webp': 'image/webp',
      'f.svg': 'image/svg+xml',
      'g.avif': 'image/avif',
    };
    for (const name of Object.keys(types)) await writeFile(join(noteFolder, name), imageBytes);

    for (const [name, type] of Object.entries(types)) {
      expect(await library.readNoteImage(bookId, name)).toEqual({ content: imageBytes, type });
    }
  });

  it('are not given if the file is missing', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'bilder'));

    expect(await library.readNoteImage(bookId, 'bilder/karte.png')).toBeUndefined();
    expect(await library.readNoteImage(bookId, 'fehlt/karte.png')).toBeUndefined();
  });

  it('never include other files of the note folder: notes, text, web pages, the identity file', async () => {
    const { library, noteFolder } = await readingZauberberg();
    for (const name of ['Gedanken.md', 'liste.txt', 'seite.html', 'ohne-endung']) {
      await writeFile(join(noteFolder, name), imageBytes);
    }

    for (const name of ['Gedanken.md', 'liste.txt', 'seite.html', 'ohne-endung']) {
      expect(await library.readNoteImage(bookId, name)).toBeUndefined();
    }
    expect(await library.readNoteImage(bookId, '.alexandria-book')).toBeUndefined();
  });

  it('never include hidden entries', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, '.versteckt'));
    await writeFile(join(noteFolder, '.versteckt', 'karte.png'), imageBytes);
    await writeFile(join(noteFolder, '.karte.png'), imageBytes);

    expect(await library.readNoteImage(bookId, '.versteckt/karte.png')).toBeUndefined();
    expect(await library.readNoteImage(bookId, '.karte.png')).toBeUndefined();
  });

  it('never include images outside the note folder, however the path leads there', async () => {
    const { library, libraryPath, noteFolder } = await readingZauberberg();
    await writeFile(join(libraryPath, 'notes', 'draussen.png'), imageBytes);
    await mkdir(join(noteFolder, 'bilder'));

    for (const path of [
      '../draussen.png',
      'bilder/../../draussen.png',
      join(libraryPath, 'notes', 'draussen.png'),
      '/../draussen.png',
      'bilder//../../draussen.png',
      '..\\draussen.png',
    ]) {
      expect(await library.readNoteImage(bookId, path)).toBeUndefined();
    }
  });

  it('never include images that a link in the note folder leads to outside of it', async () => {
    const { library, libraryPath, noteFolder } = await readingZauberberg();
    const outside = join(libraryPath, 'draussen');
    await mkdir(outside);
    await writeFile(join(outside, 'geheim.png'), imageBytes);
    await symlink(join(outside, 'geheim.png'), join(noteFolder, 'verweis.png'));
    await symlink(outside, join(noteFolder, 'ordner'), 'dir');

    expect(await library.readNoteImage(bookId, 'verweis.png')).toBeUndefined();
    expect(await library.readNoteImage(bookId, 'ordner/geheim.png')).toBeUndefined();
  });

  it('include images that a link leads to within the note folder, but only image files', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await mkdir(join(noteFolder, 'bilder'));
    await writeFile(join(noteFolder, 'bilder', 'karte.png'), imageBytes);
    await writeFile(join(noteFolder, 'Gedanken.md'), 'nur Text');
    await symlink(join(noteFolder, 'bilder', 'karte.png'), join(noteFolder, 'verweis.png'));
    await symlink(join(noteFolder, 'Gedanken.md'), join(noteFolder, 'gedanken.png'));

    expect(await library.readNoteImage(bookId, 'verweis.png')).toEqual({
      content: imageBytes,
      type: 'image/png',
    });
    expect(await library.readNoteImage(bookId, 'gedanken.png')).toBeUndefined();
  });

  it('are found in the note folder wherever the reader moved it within the library', async () => {
    const { library, libraryPath, noteFolder } = await readingZauberberg();
    await writeFile(join(noteFolder, 'karte.png'), imageBytes);
    const moved = join(libraryPath, 'notes', 'Romane', 'Zauberberg');
    await mkdir(join(libraryPath, 'notes', 'Romane'));
    await rename(noteFolder, moved);

    expect(await library.readNoteImage(bookId, 'karte.png')).toEqual({
      content: imageBytes,
      type: 'image/png',
    });
  });

  it('are only given for the book opened for reading', async () => {
    const { library, libraryPath, noteFolder } = await readingZauberberg();
    await writeFile(join(noteFolder, 'karte.png'), imageBytes);
    await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', verwandlung));
    await writeFile(join(libraryPath, 'notes', 'Die Verwandlung', 'zimmer.png'), imageBytes);

    expect(await library.readNoteImage(otherBookId, 'zimmer.png')).toBeUndefined();

    await library.openBook(otherBookId);
    expect(await library.readNoteImage(otherBookId, 'zimmer.png')).toEqual({
      content: imageBytes,
      type: 'image/png',
    });
    expect(await library.readNoteImage(bookId, 'karte.png')).toBeUndefined();
  });

  it('are not given before a book is opened, nor after it was removed', async () => {
    const library = await machine();
    const libraryPath = await temporaryFolder();
    await library.createNewLibrary(libraryPath);
    await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
    const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
    await writeFile(join(noteFolder, 'karte.png'), imageBytes);

    expect(await library.readNoteImage(bookId, 'karte.png')).toBeUndefined();

    await library.openBook(bookId);
    await library.removeBook(bookId, 'archiveNotes');
    expect(await library.readNoteImage(bookId, 'karte.png')).toBeUndefined();
  });

  it('do not bring back a note folder the reader deleted', async () => {
    const { library, noteFolder } = await readingZauberberg();
    await rm(noteFolder, { recursive: true });

    expect(await library.readNoteImage(bookId, 'karte.png')).toBeUndefined();
    await expect(stat(noteFolder)).rejects.toThrow();
  });
});
