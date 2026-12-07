import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { isFolder, machine, temporaryFolder } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };

/**
 * A machine with a new library that holds the Zauberberg, whose note folder has the note
 * `Gedanken.md`, the subfolder `Figuren` with the note `Hans Castorp.md` and an image, and the
 * subfolder `Orte`.
 */
async function machineWithNotes() {
  const library = await machine();
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await mkdir(join(noteFolder, 'Figuren'));
  await mkdir(join(noteFolder, 'Orte'));
  await writeFile(join(noteFolder, 'Gedanken.md'), 'Wie lange?');
  await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), 'Ein einfacher junger Mensch');
  await writeFile(join(noteFolder, 'Figuren', 'castorp.png'), 'Bild');
  return { library, libraryPath, noteFolder };
}

/** The names in a folder, ordered, without the identity file of the note folder. */
async function namesIn(folder: string): Promise<string[]> {
  return (await readdir(folder)).filter((name) => name !== '.alexandria-book').sort();
}

async function lastOpenNote(library: Library): Promise<string | undefined> {
  const opening = await library.openBook(bookId);
  if (opening.status !== 'opened') throw new Error('The book did not open.');
  return opening.lastOpenNote;
}

/** Opens a note that must be there and gives its version. */
async function openedNote(library: Library, note: string) {
  const opening = await library.openNote(bookId, note);
  if (opening.status !== 'opened') throw new Error(`The note did not open: ${note}`);
  return opening;
}

describe('rename a note', () => {
  it('renames the note file, adding ".md" to the typed name, and keeps its content', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Gedanken.md', 'Fragen')).toEqual({
      status: 'renamed',
      path: 'Fragen.md',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Fragen.md', 'Orte']);
    expect(await readFile(join(noteFolder, 'Fragen.md'), 'utf8')).toBe('Wie lange?');
  });

  it('does not double ".md" when the reader typed it, and spaces around the name go', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(
      await library.renameNoteTreeEntry(bookId, 'Figuren/Hans Castorp.md', '  Castorp.md '),
    ).toEqual({ status: 'renamed', path: 'Figuren/Castorp.md' });

    expect(await namesIn(join(noteFolder, 'Figuren'))).toEqual(['Castorp.md', 'castorp.png']);
  });

  it('keeps the spelling of the extension of a note created outside Alexandria', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await writeFile(join(noteFolder, 'Zitate.MD'), '');

    expect(await library.renameNoteTreeEntry(bookId, 'Zitate.MD', 'Sprüche')).toEqual({
      status: 'renamed',
      path: 'Sprüche.MD',
    });
  });

  it('changes only the letter case, through a name in between', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Gedanken.md', 'GEDANKEN')).toEqual({
      status: 'renamed',
      path: 'GEDANKEN.md',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'GEDANKEN.md', 'Orte']);
    expect(await readFile(join(noteFolder, 'GEDANKEN.md'), 'utf8')).toBe('Wie lange?');
  });

  it('changes nothing for the same name', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Gedanken.md', 'Gedanken')).toEqual({
      status: 'renamed',
      path: 'Gedanken.md',
    });
    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte']);
  });
});

describe('rename a subfolder', () => {
  it('renames the folder with everything in it, also files that are no notes', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Figuren', ' Personen ')).toEqual({
      status: 'renamed',
      path: 'Personen',
    });

    expect(await namesIn(noteFolder)).toEqual(['Gedanken.md', 'Orte', 'Personen']);
    expect(await namesIn(join(noteFolder, 'Personen'))).toEqual(['Hans Castorp.md', 'castorp.png']);
  });

  it('keeps a name ending in ".md" as it is', async () => {
    const { library } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Orte', 'Skizzen.md')).toEqual({
      status: 'renamed',
      path: 'Skizzen.md',
    });
  });

  it('changes only the letter case, through a name in between', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Figuren', 'figuren')).toEqual({
      status: 'renamed',
      path: 'figuren',
    });

    expect(await namesIn(noteFolder)).toEqual(['Gedanken.md', 'Orte', 'figuren']);
    expect(await namesIn(join(noteFolder, 'figuren'))).toEqual(['Hans Castorp.md', 'castorp.png']);
  });
});

describe('renaming refuses', () => {
  it.each([
    ['empty', '  '],
    ['only the extension', '.md'],
    ['with a slash', 'Kapitel 1/2'],
    ['with a backslash', 'a\\b'],
    ['with a character Windows forbids', 'Frage?'],
    ['with a control character', 'Zeile\tZeile'],
    ['starting with a dot, so it would be hidden', '.Gedanken'],
    ['ending in a dot', 'Gedanken.'],
    ['reserved on Windows', 'nul'],
    ['too long', 'x'.repeat(300)],
  ])('a name that is %s, and changes nothing', async (_, name) => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.renameNoteTreeEntry(bookId, 'Gedanken.md', name)).toEqual({
      status: 'invalidName',
    });
    expect(await library.renameNoteTreeEntry(bookId, 'Orte', name)).toEqual({
      status: 'invalidName',
    });
    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte']);
  });

  it('a name taken in the same folder, also in another letter case, and overwrites nothing', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await writeFile(join(noteFolder, 'Zitate.md'), 'Zitate');

    expect(await library.renameNoteTreeEntry(bookId, 'Gedanken.md', 'zitate')).toEqual({
      status: 'nameTaken',
    });
    expect(await library.renameNoteTreeEntry(bookId, 'Orte', 'FIGUREN')).toEqual({
      status: 'nameTaken',
    });
    // A note and a folder take a name from each other, too.
    expect(await library.renameNoteTreeEntry(bookId, 'Orte', 'Zitate.md')).toEqual({
      status: 'nameTaken',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte', 'Zitate.md']);
    expect(await readFile(join(noteFolder, 'Zitate.md'), 'utf8')).toBe('Zitate');
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Wie lange?');
  });

  it('a name taken by a file that is no note', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, 'Figuren', 'Bilder'));

    expect(await library.renameNoteTreeEntry(bookId, 'Figuren/Bilder', 'Castorp.PNG')).toEqual({
      status: 'nameTaken',
    });
  });

  it('an entry that is gone, or is no entry of the note tree', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, '.obsidian'));

    for (const entry of ['Gibt es nicht.md', 'Gibt es nicht', 'Figuren/castorp.png']) {
      expect(await library.renameNoteTreeEntry(bookId, entry, 'Neu')).toEqual({
        status: 'notFound',
      });
    }
    await expect(library.renameNoteTreeEntry(bookId, '.obsidian', 'Neu')).rejects.toThrow();
    await expect(library.renameNoteTreeEntry(bookId, '', 'Neu')).rejects.toThrow();
    await expect(library.renameNoteTreeEntry(bookId, '..', 'Neu')).rejects.toThrow();
    expect(await namesIn(noteFolder)).toEqual(['.obsidian', 'Figuren', 'Gedanken.md', 'Orte']);
    expect(await isFolder(join(noteFolder, '.obsidian'))).toBe(true);
  });
});

describe('the open note when renaming', () => {
  it('is the last open note under its new name, also when its folder is renamed', async () => {
    const { library } = await machineWithNotes();
    await library.openNote(bookId, 'Figuren/Hans Castorp.md');

    await library.renameNoteTreeEntry(bookId, 'Figuren/Hans Castorp.md', 'Castorp');
    expect(await lastOpenNote(library)).toBe('Figuren/Castorp.md');

    await library.renameNoteTreeEntry(bookId, 'Figuren', 'Personen');
    expect(await lastOpenNote(library)).toBe('Personen/Castorp.md');
  });

  it('stays the last open note when other entries are renamed, also ones whose name starts the same', async () => {
    const { library } = await machineWithNotes();
    await library.createNoteSubfolder(bookId, '', 'Fig');
    await library.openNote(bookId, 'Figuren/Hans Castorp.md');

    await library.renameNoteTreeEntry(bookId, 'Fig', 'Skizzen');
    await library.renameNoteTreeEntry(bookId, 'Gedanken.md', 'Fragen');

    expect(await lastOpenNote(library)).toBe('Figuren/Hans Castorp.md');
  });

  it('is saved under its new name with the version it had', async () => {
    const { library, noteFolder } = await machineWithNotes();
    const { version } = await openedNote(library, 'Figuren/Hans Castorp.md');

    await library.renameNoteTreeEntry(bookId, 'Figuren', 'Personen');

    expect(
      (await library.saveNote(bookId, 'Personen/Hans Castorp.md', 'Neu geschrieben', version))
        .status,
    ).toBe('saved');
    expect(await readFile(join(noteFolder, 'Personen', 'Hans Castorp.md'), 'utf8')).toBe(
      'Neu geschrieben',
    );
  });
});
