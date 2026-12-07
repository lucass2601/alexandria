import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { isFolder, machine, temporaryFolder } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };

/** A machine with a new library that holds the Zauberberg, and the book's note folder. */
async function machineWithBook() {
  const library = await machine();
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  return { library, libraryPath, noteFolder };
}

/** Opens a note that must be there and gives its content and version. */
async function openedNote(library: Library, note: string) {
  const opening = await library.openNote(bookId, note);
  if (opening.status !== 'opened') throw new Error(`The note did not open: ${note}`);
  return opening;
}

async function lastOpenNote(library: Library): Promise<string | undefined> {
  const opening = await library.openBook(bookId);
  if (opening.status !== 'opened') throw new Error('The book did not open.');
  return opening.lastOpenNote;
}

describe('note tree', () => {
  it('of a new book is empty', async () => {
    const { library } = await machineWithBook();

    expect(await library.readNoteTree(bookId)).toEqual([]);
  });

  it('shows the subfolders and notes of the note folder, folders first, each ordered by name', async () => {
    const { library, noteFolder } = await machineWithBook();
    await mkdir(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });
    await mkdir(join(noteFolder, 'Orte'));
    await writeFile(join(noteFolder, 'Zitate.md'), '');
    await writeFile(join(noteFolder, 'Gedanken.md'), '');
    await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), '');
    await writeFile(join(noteFolder, 'Figuren', 'Nebenfiguren', 'Settembrini.md'), '');

    expect(await library.readNoteTree(bookId)).toEqual([
      {
        kind: 'folder',
        name: 'Figuren',
        path: 'Figuren',
        entries: [
          {
            kind: 'folder',
            name: 'Nebenfiguren',
            path: 'Figuren/Nebenfiguren',
            entries: [
              {
                kind: 'note',
                name: 'Settembrini.md',
                path: 'Figuren/Nebenfiguren/Settembrini.md',
              },
            ],
          },
          { kind: 'note', name: 'Hans Castorp.md', path: 'Figuren/Hans Castorp.md' },
        ],
      },
      { kind: 'folder', name: 'Orte', path: 'Orte', entries: [] },
      { kind: 'note', name: 'Gedanken.md', path: 'Gedanken.md' },
      { kind: 'note', name: 'Zitate.md', path: 'Zitate.md' },
    ]);
  });

  it('leaves out entries starting with a dot, like the identity file, and files that are no notes, and never touches them', async () => {
    const { library, noteFolder } = await machineWithBook();
    await mkdir(join(noteFolder, '.obsidian'));
    await writeFile(join(noteFolder, '.versteckt.md'), 'versteckt');
    await writeFile(join(noteFolder, 'Karte.png'), 'png');
    await writeFile(join(noteFolder, 'Notiz.md'), '');
    const before = await readdir(noteFolder);

    expect(await library.readNoteTree(bookId)).toEqual([
      { kind: 'note', name: 'Notiz.md', path: 'Notiz.md' },
    ]);
    expect((await readdir(noteFolder)).sort()).toEqual(before.sort());
    expect(await readFile(join(noteFolder, 'Karte.png'), 'utf8')).toBe('png');
  });
});

describe('create note', () => {
  it('creates an empty note in the note folder and adds ".md" to its name', async () => {
    const { library, noteFolder } = await machineWithBook();

    const result = await library.createNote(bookId, '', 'Gedanken');

    expect(result).toEqual({ status: 'created', path: 'Gedanken.md' });
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('');
    expect(await library.readNoteTree(bookId)).toEqual([
      { kind: 'note', name: 'Gedanken.md', path: 'Gedanken.md' },
    ]);
  });

  it('keeps ".md" when the reader typed it, and spaces around the name go', async () => {
    const { library, noteFolder } = await machineWithBook();

    const result = await library.createNote(bookId, '', '  Gedanken.md ');

    expect(result).toEqual({ status: 'created', path: 'Gedanken.md' });
    expect(await readdir(noteFolder)).toContain('Gedanken.md');
  });

  it('creates the note in the given subfolder', async () => {
    const { library, noteFolder } = await machineWithBook();
    await mkdir(join(noteFolder, 'Figuren', 'Nebenfiguren'), { recursive: true });

    const result = await library.createNote(bookId, 'Figuren/Nebenfiguren', 'Settembrini');

    expect(result).toEqual({ status: 'created', path: 'Figuren/Nebenfiguren/Settembrini.md' });
    expect(await readdir(join(noteFolder, 'Figuren', 'Nebenfiguren'))).toEqual(['Settembrini.md']);
  });

  it.each([
    ['empty', '   '],
    ['with a slash', 'Kapitel 1/2'],
    ['with a backslash', 'a\\b'],
    ['with a character Windows forbids', 'Frage?'],
    ['with a control character', 'Zeile\nZeile'],
    ['starting with a dot, so it would be hidden', '.Gedanken'],
    ['reserved on Windows', 'CON'],
    ['reserved on Windows, with extension', 'nul.md'],
    ['too long', 'x'.repeat(300)],
  ])('rejects a name that is %s', async (_, name) => {
    const { library, noteFolder } = await machineWithBook();

    expect(await library.createNote(bookId, '', name)).toEqual({ status: 'invalidName' });
    expect(await library.readNoteTree(bookId)).toEqual([]);
    expect(await readdir(noteFolder)).toEqual(['.alexandria-book']);
  });

  it('rejects a name that is taken, also when only the letter case differs, and keeps the note', async () => {
    const { library, noteFolder } = await machineWithBook();
    await writeFile(join(noteFolder, 'Gedanken.md'), 'Meine Gedanken');

    expect(await library.createNote(bookId, '', 'Gedanken')).toEqual({ status: 'nameTaken' });
    expect(await library.createNote(bookId, '', 'gedanken.md')).toEqual({ status: 'nameTaken' });
    expect(await readdir(noteFolder)).toEqual(['.alexandria-book', 'Gedanken.md']);
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Meine Gedanken');
  });

  it('rejects a name taken by a subfolder', async () => {
    const { library, noteFolder } = await machineWithBook();
    await mkdir(join(noteFolder, 'Skizze.md'));

    expect(await library.createNote(bookId, '', 'Skizze')).toEqual({ status: 'nameTaken' });
  });

  it('never reaches outside the note folder', async () => {
    const { library, libraryPath } = await machineWithBook();

    await expect(library.createNote(bookId, '..', 'Gedanken')).rejects.toThrow();
    await expect(library.createNote(bookId, '../..', 'Gedanken')).rejects.toThrow();
    expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Der Zauberberg']);
  });
});

describe('create subfolder', () => {
  it('creates an empty subfolder, without extension, in the given folder', async () => {
    const { library, noteFolder } = await machineWithBook();

    expect(await library.createNoteSubfolder(bookId, '', 'Figuren')).toEqual({
      status: 'created',
      path: 'Figuren',
    });
    expect(await library.createNoteSubfolder(bookId, 'Figuren', 'Nebenfiguren')).toEqual({
      status: 'created',
      path: 'Figuren/Nebenfiguren',
    });

    expect(await isFolder(join(noteFolder, 'Figuren', 'Nebenfiguren'))).toBe(true);
    expect(await library.readNoteTree(bookId)).toEqual([
      {
        kind: 'folder',
        name: 'Figuren',
        path: 'Figuren',
        entries: [
          { kind: 'folder', name: 'Nebenfiguren', path: 'Figuren/Nebenfiguren', entries: [] },
        ],
      },
    ]);
  });

  it('rejects invalid names and names that are taken', async () => {
    const { library, noteFolder } = await machineWithBook();
    await writeFile(join(noteFolder, 'Figuren'), '');

    expect(await library.createNoteSubfolder(bookId, '', 'Orte.')).toEqual({
      status: 'invalidName',
    });
    expect(await library.createNoteSubfolder(bookId, '', 'a:b')).toEqual({
      status: 'invalidName',
    });
    expect(await library.createNoteSubfolder(bookId, '', 'FIGUREN')).toEqual({
      status: 'nameTaken',
    });
    expect((await readdir(noteFolder)).sort()).toEqual(['.alexandria-book', 'Figuren']);
  });
});

describe('notes', () => {
  it('a saved note is given when opened again, and lies in the note folder as Markdown file', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');

    expect(await library.saveNote(bookId, 'Gedanken.md', '# Zeit\n\nWie lange?', version)).toEqual({
      status: 'saved',
      version: expect.any(String) as string,
    });

    expect((await openedNote(library, 'Gedanken.md')).content).toBe('# Zeit\n\nWie lange?');
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('# Zeit\n\nWie lange?');
  });

  it('a note removed outside Alexandria is not found, and saving never creates it again', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');
    await rm(join(noteFolder, 'Gedanken.md'));

    expect(await library.openNote(bookId, 'Gedanken.md')).toEqual({ status: 'notFound' });
    expect(await library.saveNote(bookId, 'Gedanken.md', 'Text', version)).toEqual({
      status: 'notFound',
    });
    expect(await readdir(noteFolder)).toEqual(['.alexandria-book']);
  });

  it('only notes in the note folder are read and written, never other files', async () => {
    const { library, noteFolder } = await machineWithBook();
    await writeFile(join(noteFolder, 'Karte.png'), 'png');

    await expect(library.saveNote(bookId, '.alexandria-book', 'x', 'v')).rejects.toThrow();
    await expect(library.saveNote(bookId, 'Karte.png', 'x', 'v')).rejects.toThrow();
    await expect(library.openNote(bookId, '../../.alexandria/books')).rejects.toThrow();
    await expect(library.saveNote(bookId, '../Anderes Buch.md', 'x', 'v')).rejects.toThrow();
    expect(await readFile(join(noteFolder, '.alexandria-book'), 'utf8')).toBe(`${bookId}\n`);
    expect(await readFile(join(noteFolder, 'Karte.png'), 'utf8')).toBe('png');
  });
});

describe('note version', () => {
  it('saving with the version that was read writes the note and gives the new version for the next save', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const opened = await openedNote(library, 'Gedanken.md');

    const first = await library.saveNote(bookId, 'Gedanken.md', 'Erste Fassung', opened.version);
    if (first.status !== 'saved') throw new Error('The first save failed.');
    const second = await library.saveNote(bookId, 'Gedanken.md', 'Zweite Fassung', first.version);

    expect(second.status).toBe('saved');
    expect(first.version).not.toBe(opened.version);
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Zweite Fassung');
    expect(await openedNote(library, 'Gedanken.md')).toEqual({
      status: 'opened',
      content: 'Zweite Fassung',
      version: second.status === 'saved' ? second.version : undefined,
    });
  });

  it('saving with an outdated version writes nothing and reports a conflict with the content and version of the file', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');
    await writeFile(join(noteFolder, 'Gedanken.md'), 'Vom anderen Rechner');

    const saving = await library.saveNote(bookId, 'Gedanken.md', 'Meine Fassung', version);

    expect(saving).toEqual({
      status: 'conflict',
      content: 'Vom anderen Rechner',
      version: (await openedNote(library, 'Gedanken.md')).version,
    });
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Vom anderen Rechner');
  });

  it('saving with the version of the file reported in a conflict overwrites the file with the own version', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');
    await writeFile(join(noteFolder, 'Gedanken.md'), 'Vom anderen Rechner');
    const conflict = await library.saveNote(bookId, 'Gedanken.md', 'Meine Fassung', version);
    if (conflict.status !== 'conflict') throw new Error('No conflict was reported.');

    const saving = await library.saveNote(bookId, 'Gedanken.md', 'Meine Fassung', conflict.version);

    expect(saving.status).toBe('saved');
    expect(await readFile(join(noteFolder, 'Gedanken.md'), 'utf8')).toBe('Meine Fassung');
  });

  it('is the same for the same content, so a note written back unchanged is no conflict', async () => {
    const { library, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');
    await writeFile(join(noteFolder, 'Gedanken.md'), 'Kurz anders');
    await writeFile(join(noteFolder, 'Gedanken.md'), '');

    expect((await library.saveNote(bookId, 'Gedanken.md', 'Meins', version)).status).toBe('saved');
  });
});

describe('last open note', () => {
  it('is none for a book whose notes were never opened', async () => {
    const { library } = await machineWithBook();

    expect(await lastOpenNote(library)).toBeUndefined();
  });

  it('is the note opened last, given when the book is opened again, also on another machine', async () => {
    const { library, libraryPath } = await machineWithBook();
    await library.createNoteSubfolder(bookId, '', 'Figuren');
    await library.createNote(bookId, '', 'Gedanken');
    await library.createNote(bookId, 'Figuren', 'Hans Castorp');
    await library.openNote(bookId, 'Gedanken.md');
    await library.openNote(bookId, 'Figuren/Hans Castorp.md');

    expect(await lastOpenNote(library)).toBe('Figuren/Hans Castorp.md');

    const other = await machine();
    await other.openExistingLibrary(libraryPath);
    await other.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
    expect(await lastOpenNote(other)).toBe('Figuren/Hans Castorp.md');
  });

  it('is kept relative to the note folder, so it is found after the reader renamed and moved the note folder', async () => {
    const { library, libraryPath, noteFolder } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    const { version } = await openedNote(library, 'Gedanken.md');
    await library.saveNote(bookId, 'Gedanken.md', 'Wie lange?', version);

    await mkdir(join(libraryPath, 'notes', 'Romane'));
    await rename(noteFolder, join(libraryPath, 'notes', 'Romane', 'Zauberberg'));

    const note = await lastOpenNote(library);
    expect(note).toBe('Gedanken.md');
    expect((await openedNote(library, note ?? '')).content).toBe('Wie lange?');
  });

  it('is not changed by a note that cannot be found', async () => {
    const { library } = await machineWithBook();
    await library.createNote(bookId, '', 'Gedanken');
    await library.openNote(bookId, 'Gedanken.md');

    await library.openNote(bookId, 'Gibt es nicht.md');

    expect(await lastOpenNote(library)).toBe('Gedanken.md');
  });
});

describe('place of a note tree entry, for showing it in the file explorer', () => {
  it('is where its note, its subfolder or the note folder itself lies on this machine', async () => {
    const { library, noteFolder } = await machineWithBook();
    await mkdir(join(noteFolder, 'Figuren'));
    await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), '');

    expect(await library.locateNoteTreeEntry(bookId, 'Figuren/Hans Castorp.md')).toBe(
      join(noteFolder, 'Figuren', 'Hans Castorp.md'),
    );
    expect(await library.locateNoteTreeEntry(bookId, 'Figuren')).toBe(join(noteFolder, 'Figuren'));
    expect(await library.locateNoteTreeEntry(bookId, '')).toBe(noteFolder);
  });

  it('follows the note folder where the reader moved it', async () => {
    const { library, libraryPath, noteFolder } = await machineWithBook();
    await library.readNoteTree(bookId);
    const moved = join(libraryPath, 'notes', 'Gelesen', 'Zauberberg');
    await mkdir(join(libraryPath, 'notes', 'Gelesen'));
    await rename(noteFolder, moved);

    expect(await library.locateNoteTreeEntry(bookId, '')).toBe(moved);
  });

  it('is unknown for entries that are gone or are no part of the note tree', async () => {
    const { library, noteFolder } = await machineWithBook();
    await writeFile(join(noteFolder, 'karte.png'), '');
    await mkdir(join(noteFolder, '.versteckt'));

    for (const entry of ['Gibt es nicht.md', 'karte.png', '.versteckt', '..', '../..']) {
      expect(await library.locateNoteTreeEntry(bookId, entry)).toBeUndefined();
    }
  });

  it('is unknown when the reader deleted the note folder, which is not created again', async () => {
    const { library, noteFolder } = await machineWithBook();
    await rm(noteFolder, { recursive: true });

    expect(await library.locateNoteTreeEntry(bookId, '')).toBeUndefined();
    expect(await isFolder(noteFolder)).toBe(false);
  });
});
