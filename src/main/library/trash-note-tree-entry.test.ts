import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { isFolder, machine, temporaryFolder, testTrash } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };

/**
 * A machine with a system trash and a new library that holds the Zauberberg, whose note folder has
 * the note `Gedanken.md`, the subfolder `Figuren` with the note `Hans Castorp.md`, an image and
 * the subfolder `Nebenfiguren` with the note `Settembrini.md`, and the empty subfolder `Orte`.
 */
async function machineWithNotes() {
  const trash = await testTrash();
  const library = await machine({ trash });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await mkdir(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });
  await mkdir(join(noteFolder, 'Orte'));
  await writeFile(join(noteFolder, 'Gedanken.md'), 'Wie lange?');
  await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), 'Ein einfacher junger Mensch');
  await writeFile(join(noteFolder, 'Figuren', 'castorp.png'), 'Bild');
  await writeFile(join(noteFolder, 'Figuren', 'Nebenfiguren', 'Settembrini.md'), 'Ein Humanist');
  return { library, libraryPath, noteFolder, trash };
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

describe('count the files in a folder of the note tree', () => {
  it('counts all files in all its subfolders, also those that are no notes', async () => {
    const { library } = await machineWithNotes();

    expect(await library.countFilesInNoteTreeFolder(bookId, 'Figuren')).toBe(3);
    expect(await library.countFilesInNoteTreeFolder(bookId, 'Figuren/Nebenfiguren')).toBe(1);
    expect(await library.countFilesInNoteTreeFolder(bookId, 'Orte')).toBe(0);
  });

  it('does not count hidden files, nor files in hidden folders', async () => {
    const { library, noteFolder } = await machineWithNotes();
    await writeFile(join(noteFolder, 'Figuren', '.DS_Store'), '');
    await mkdir(join(noteFolder, 'Figuren', '.obsidian'));
    await writeFile(join(noteFolder, 'Figuren', '.obsidian', 'workspace.json'), '{}');

    expect(await library.countFilesInNoteTreeFolder(bookId, 'Figuren')).toBe(3);
  });

  it('gives nothing for a folder that is gone, or is no folder of the note tree', async () => {
    const { library } = await machineWithNotes();

    expect(await library.countFilesInNoteTreeFolder(bookId, 'Gibt es nicht')).toBeUndefined();
    expect(await library.countFilesInNoteTreeFolder(bookId, 'Gedanken.md')).toBeUndefined();
    await expect(library.countFilesInNoteTreeFolder(bookId, '..')).rejects.toThrow();
  });
});

describe('move an entry of the note tree to the trash', () => {
  it('moves a note to the system trash', async () => {
    const { library, noteFolder, trash } = await machineWithNotes();

    expect(await library.trashNoteTreeEntry(bookId, 'Figuren/Hans Castorp.md')).toEqual({
      status: 'trashed',
    });

    expect(await namesIn(join(noteFolder, 'Figuren'))).toEqual(['Nebenfiguren', 'castorp.png']);
    const inTrash = trash.items.get(join(noteFolder, 'Figuren', 'Hans Castorp.md'));
    expect(inTrash).toBeDefined();
    expect(await readFile(inTrash ?? '', 'utf8')).toBe('Ein einfacher junger Mensch');
  });

  it('moves a folder to the system trash with everything in it, also files that are no notes', async () => {
    const { library, noteFolder, trash } = await machineWithNotes();

    expect(await library.trashNoteTreeEntry(bookId, 'Figuren')).toEqual({ status: 'trashed' });

    expect(await namesIn(noteFolder)).toEqual(['Gedanken.md', 'Orte']);
    const inTrash = trash.items.get(join(noteFolder, 'Figuren'));
    expect(inTrash).toBeDefined();
    expect(await namesIn(inTrash ?? '')).toEqual([
      'Hans Castorp.md',
      'Nebenfiguren',
      'castorp.png',
    ]);
    expect(await namesIn(join(inTrash ?? '', 'Nebenfiguren'))).toEqual(['Settembrini.md']);
  });

  it('reports an entry that is gone, or is no entry of the note tree, and moves nothing', async () => {
    const { library, noteFolder, trash } = await machineWithNotes();
    await mkdir(join(noteFolder, '.obsidian'));

    for (const entry of ['Gibt es nicht.md', 'Gibt es nicht', 'Figuren/castorp.png']) {
      expect(await library.trashNoteTreeEntry(bookId, entry)).toEqual({ status: 'notFound' });
    }
    await expect(library.trashNoteTreeEntry(bookId, '.obsidian')).rejects.toThrow();
    await expect(library.trashNoteTreeEntry(bookId, '')).rejects.toThrow();
    await expect(library.trashNoteTreeEntry(bookId, '..')).rejects.toThrow();
    expect(trash.items.size).toBe(0);
    expect(await isFolder(noteFolder)).toBe(true);
    expect(await isFolder(join(noteFolder, '.obsidian'))).toBe(true);
  });
});

describe('the last open note when moving an entry to the trash', () => {
  it('is no longer the last open note when it is moved to the trash', async () => {
    const { library } = await machineWithNotes();
    await library.openNote(bookId, 'Gedanken.md');

    await library.trashNoteTreeEntry(bookId, 'Gedanken.md');

    expect(await lastOpenNote(library)).toBeUndefined();
  });

  it('is no longer the last open note when a folder it lies in is moved to the trash', async () => {
    const { library } = await machineWithNotes();
    await library.openNote(bookId, 'Figuren/Nebenfiguren/Settembrini.md');

    await library.trashNoteTreeEntry(bookId, 'Figuren');

    expect(await lastOpenNote(library)).toBeUndefined();
  });

  it('stays the last open note when other entries go, also ones whose name starts the same', async () => {
    const { library } = await machineWithNotes();
    await library.createNoteSubfolder(bookId, '', 'Fig');
    await library.openNote(bookId, 'Figuren/Hans Castorp.md');

    await library.trashNoteTreeEntry(bookId, 'Fig');
    await library.trashNoteTreeEntry(bookId, 'Gedanken.md');
    await library.trashNoteTreeEntry(bookId, 'Figuren/Nebenfiguren');

    expect(await lastOpenNote(library)).toBe('Figuren/Hans Castorp.md');
  });
});
