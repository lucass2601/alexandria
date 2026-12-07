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
 * `Gedanken.md`, the subfolder `Figuren` with the note `Hans Castorp.md`, an image and the
 * subfolder `Nebenfiguren`, and the subfolder `Orte`.
 */
async function machineWithNotes() {
  const library = await machine();
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await mkdir(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });
  await mkdir(join(noteFolder, 'Orte'));
  await writeFile(join(noteFolder, 'Gedanken.md'), 'Wie lange?');
  await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), 'Ein einfacher junger Mensch');
  await writeFile(join(noteFolder, 'Figuren', 'castorp.png'), 'Bild');
  await writeFile(join(noteFolder, 'Figuren', 'Nebenfiguren', 'Settembrini.md'), 'Humanist');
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

describe('move a note', () => {
  it('moves the note into another folder and keeps its content', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.moveNoteTreeEntry(bookId, 'Gedanken.md', 'Orte')).toEqual({
      status: 'moved',
      path: 'Orte/Gedanken.md',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Orte']);
    expect(await readFile(join(noteFolder, 'Orte', 'Gedanken.md'), 'utf8')).toBe('Wie lange?');
  });

  it('moves the note to the top of the note tree, into the note folder itself', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(
      await library.moveNoteTreeEntry(bookId, 'Figuren/Nebenfiguren/Settembrini.md', ''),
    ).toEqual({ status: 'moved', path: 'Settembrini.md' });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte', 'Settembrini.md']);
    expect(await namesIn(join(noteFolder, 'Figuren', 'Nebenfiguren'))).toEqual([]);
  });

  it('does nothing when the note is moved into the folder it lies in', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.moveNoteTreeEntry(bookId, 'Figuren/Hans Castorp.md', 'Figuren')).toEqual({
      status: 'moved',
      path: 'Figuren/Hans Castorp.md',
    });
    expect(await library.moveNoteTreeEntry(bookId, 'Gedanken.md', '')).toEqual({
      status: 'moved',
      path: 'Gedanken.md',
    });

    expect(await namesIn(join(noteFolder, 'Figuren'))).toEqual([
      'Hans Castorp.md',
      'Nebenfiguren',
      'castorp.png',
    ]);
    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte']);
  });
});

describe('move a folder', () => {
  it('moves the folder with everything in it, also files that are no notes and hidden ones', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await writeFile(join(noteFolder, 'Figuren', '.DS_Store'), '');

    expect(await library.moveNoteTreeEntry(bookId, 'Figuren', 'Orte')).toEqual({
      status: 'moved',
      path: 'Orte/Figuren',
    });

    expect(await namesIn(noteFolder)).toEqual(['Gedanken.md', 'Orte']);
    expect(await namesIn(join(noteFolder, 'Orte', 'Figuren'))).toEqual([
      '.DS_Store',
      'Hans Castorp.md',
      'Nebenfiguren',
      'castorp.png',
    ]);
    expect(await readFile(join(noteFolder, 'Orte', 'Figuren', 'castorp.png'), 'utf8')).toBe('Bild');
    expect(
      await readFile(join(noteFolder, 'Orte', 'Figuren', 'Nebenfiguren', 'Settembrini.md'), 'utf8'),
    ).toBe('Humanist');
  });

  it('moves a subfolder to the top of the note tree', async () => {
    const { library, noteFolder } = await machineWithNotes();

    expect(await library.moveNoteTreeEntry(bookId, 'Figuren/Nebenfiguren', '')).toEqual({
      status: 'moved',
      path: 'Nebenfiguren',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Nebenfiguren', 'Orte']);
    expect(await namesIn(join(noteFolder, 'Nebenfiguren'))).toEqual(['Settembrini.md']);
  });

  it('refuses to move a folder into itself or into one of its subfolders', async () => {
    const { library, noteFolder } = await machineWithNotes();

    for (const into of ['Figuren', 'Figuren/Nebenfiguren']) {
      expect(await library.moveNoteTreeEntry(bookId, 'Figuren', into)).toEqual({
        status: 'intoItself',
      });
    }

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte']);
    expect(await namesIn(join(noteFolder, 'Figuren', 'Nebenfiguren'))).toEqual(['Settembrini.md']);
  });

  it('moves a folder into a folder whose name starts the same', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, 'Figuren-Archiv'));

    expect(await library.moveNoteTreeEntry(bookId, 'Figuren', 'Figuren-Archiv')).toEqual({
      status: 'moved',
      path: 'Figuren-Archiv/Figuren',
    });
  });
});

describe('moving refuses', () => {
  it('a name taken in the folder, also in another letter case, and overwrites nothing', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await writeFile(join(noteFolder, 'Orte', 'GEDANKEN.md'), 'Andere Gedanken');
    await mkdir(join(noteFolder, 'Orte', 'figuren'));

    expect(await library.moveNoteTreeEntry(bookId, 'Gedanken.md', 'Orte')).toEqual({
      status: 'nameTaken',
    });
    expect(await library.moveNoteTreeEntry(bookId, 'Figuren', 'Orte')).toEqual({
      status: 'nameTaken',
    });

    expect(await namesIn(noteFolder)).toEqual(['Figuren', 'Gedanken.md', 'Orte']);
    expect(await namesIn(join(noteFolder, 'Orte'))).toEqual(['GEDANKEN.md', 'figuren']);
    expect(await readFile(join(noteFolder, 'Orte', 'GEDANKEN.md'), 'utf8')).toBe('Andere Gedanken');
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Wie lange?');
  });

  it('a name taken by a file that is no note', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, 'castorp.png'));

    expect(await library.moveNoteTreeEntry(bookId, 'castorp.png', 'Figuren')).toEqual({
      status: 'nameTaken',
    });
    expect(await isFolder(join(noteFolder, 'castorp.png'))).toBe(true);
  });

  it('an entry or a folder that is gone, or is no entry of the note tree', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, '.obsidian'));

    for (const [entry, into] of [
      ['Gibt es nicht.md', 'Orte'],
      ['Gibt es nicht', 'Orte'],
      ['Figuren/castorp.png', 'Orte'],
      ['Gedanken.md', 'Gibt es nicht'],
      ['Gedanken.md', 'Figuren/Hans Castorp.md'],
    ] as const) {
      expect(await library.moveNoteTreeEntry(bookId, entry, into)).toEqual({ status: 'notFound' });
    }
    await expect(library.moveNoteTreeEntry(bookId, '.obsidian', 'Orte')).rejects.toThrow();
    await expect(library.moveNoteTreeEntry(bookId, 'Gedanken.md', '.obsidian')).rejects.toThrow();
    await expect(library.moveNoteTreeEntry(bookId, '', 'Orte')).rejects.toThrow();
    await expect(library.moveNoteTreeEntry(bookId, 'Gedanken.md', '..')).rejects.toThrow();
    expect(await namesIn(noteFolder)).toEqual(['.obsidian', 'Figuren', 'Gedanken.md', 'Orte']);
    expect(await namesIn(join(noteFolder, '.obsidian'))).toEqual([]);
  });
});

describe('the open note when moving', () => {
  it('is the last open note at its new place, also when its folder is moved', async () => {
    const { library } = await machineWithNotes();
    await library.openNote(bookId, 'Figuren/Nebenfiguren/Settembrini.md');

    await library.moveNoteTreeEntry(bookId, 'Figuren/Nebenfiguren/Settembrini.md', 'Figuren');
    expect(await lastOpenNote(library)).toBe('Figuren/Settembrini.md');

    await library.moveNoteTreeEntry(bookId, 'Figuren', 'Orte');
    expect(await lastOpenNote(library)).toBe('Orte/Figuren/Settembrini.md');
  });

  it('stays the last open note when other entries are moved, also ones whose name starts the same', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await mkdir(join(noteFolder, 'Fig'));
    await library.openNote(bookId, 'Figuren/Hans Castorp.md');

    await library.moveNoteTreeEntry(bookId, 'Fig', 'Orte');
    await library.moveNoteTreeEntry(bookId, 'Gedanken.md', 'Orte');

    expect(await lastOpenNote(library)).toBe('Figuren/Hans Castorp.md');
  });

  it('is saved at its new place with the version it had', async () => {
    const { library, noteFolder } = await machineWithNotes();
    const { version } = await openedNote(library, 'Figuren/Hans Castorp.md');

    await library.moveNoteTreeEntry(bookId, 'Figuren', 'Orte');

    expect(
      (await library.saveNote(bookId, 'Orte/Figuren/Hans Castorp.md', 'Neu geschrieben', version))
        .status,
    ).toBe('saved');
    expect(await readFile(join(noteFolder, 'Orte', 'Figuren', 'Hans Castorp.md'), 'utf8')).toBe(
      'Neu geschrieben',
    );
  });
});
