import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { Library } from './library';
import { machine, temporaryFolder } from './test-support';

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

/** Adds a book from a file in a fresh folder, like a file in the reader's downloads. */
async function addBook(library: Library, book: TestEpub): Promise<void> {
  const result = await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', book));
  if (result.status !== 'added') throw new Error(`The book was not added: ${result.status}`);
}

/** The names of the entries in `notes/`, ordered. */
async function namesInNotes(libraryPath: string, ...subfolders: string[]): Promise<string[]> {
  return (await readdir(join(libraryPath, 'notes', ...subfolders))).sort();
}

/** The name of the note folder of the only book in the library. */
async function onlyNoteFolderName(libraryPath: string): Promise<string> {
  const [name, ...others] = await namesInNotes(libraryPath);
  expect(others).toEqual([]);
  return name ?? '';
}

describe('naming the note folder', () => {
  it('names the note folder exactly like the title of the book, umlauts included', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await addBook(library, { identifier: 'urn:isbn:1', title: 'Fräulein Else – Ölgemälde, Grüße' });

    expect(await onlyNoteFolderName(libraryPath)).toBe('Fräulein Else – Ölgemälde, Grüße');
  });

  it.each([
    ['characters Windows forbids', 'Was ist Aufklärung? / Essays', 'Was ist Aufklärung_ _ Essays'],
    ['every character Windows forbids', 'a<b>c:d"e/f\\g|h?i*j', 'a_b_c_d_e_f_g_h_i_j'],
    ['control characters', 'Zeile\u007fZwei\u009fDrei', 'Zeile_Zwei_Drei'],
    ['dots and spaces at the end', 'Und so weiter . . .', 'Und so weiter'],
    ['the name of a device Windows reserves', 'CON', 'CON_'],
    ['the name of a device Windows reserves, in other letter case', 'Com1', 'Com1_'],
  ])(
    'names the note folder by the rules of Windows when the title has %s',
    async (_, title, name) => {
      const { library, libraryPath } = await machineWithNewLibrary();

      await addBook(library, { identifier: 'urn:isbn:1', title });

      expect(await onlyNoteFolderName(libraryPath)).toBe(name);
    },
  );

  it('cuts a very long title to 100 characters', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const title = `Die ${'sehr '.repeat(40)}lange Geschichte`;

    await addBook(library, { identifier: 'urn:isbn:1', title });

    expect(await onlyNoteFolderName(libraryPath)).toBe(title.slice(0, 100));
  });

  it('cuts a long title of characters that take several bytes, so that macOS accepts the name', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await addBook(library, { identifier: 'urn:isbn:1', title: '書'.repeat(100) });

    const name = await onlyNoteFolderName(libraryPath);
    expect(name).toMatch(/^書+$/);
    expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(255);
  });

  it('never cuts a long title in the middle of a character', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const family = '👨‍👩‍👧';

    await addBook(library, { identifier: 'urn:isbn:1', title: family.repeat(100) });

    const name = await onlyNoteFolderName(libraryPath);
    expect(name.length).toBeGreaterThan(0);
    expect(name.replaceAll(family, '')).toBe('');
  });

  it('adds " – <author>" when the title is taken, and a running number when that is taken, too', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const gedichte = { title: 'Gedichte', creators: ['Rainer Maria Rilke'] };

    await addBook(library, { identifier: 'urn:isbn:1', ...gedichte });
    await addBook(library, { identifier: 'urn:isbn:2', ...gedichte });
    await addBook(library, { identifier: 'urn:isbn:3', ...gedichte });
    await addBook(library, { identifier: 'urn:isbn:4', ...gedichte });

    expect(await namesInNotes(libraryPath)).toEqual([
      'Gedichte',
      'Gedichte – Rainer Maria Rilke',
      'Gedichte – Rainer Maria Rilke (2)',
      'Gedichte – Rainer Maria Rilke (3)',
    ]);
  });

  it('adds a running number right away when the title is taken and the book has no author', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();

    await addBook(library, { identifier: 'urn:isbn:1', title: 'Gedichte' });
    await addBook(library, { identifier: 'urn:isbn:2', title: 'Gedichte' });

    expect(await namesInNotes(libraryPath)).toEqual(['Gedichte', 'Gedichte (2)']);
  });

  it('counts a name as taken in any letter case and Unicode form, as Windows and macOS do', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    // "Fräulein" with the umlaut written as "a" and a combining diaeresis, as macOS writes it.
    const takenByReader = 'FRÄULEIN ELSE';
    await mkdir(join(libraryPath, 'notes', takenByReader));

    await addBook(library, {
      identifier: 'urn:isbn:1',
      title: 'Fräulein Else',
      creators: ['Arthur Schnitzler'],
    });

    expect(await namesInNotes(libraryPath)).toEqual(
      [takenByReader, 'Fräulein Else – Arthur Schnitzler'].sort(),
    );
  });

  it('never renames a note folder, also not one the reader renamed and moved', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    await addBook(library, zauberberg);
    await mkdir(join(libraryPath, 'notes', 'Romane'));
    await rename(
      join(libraryPath, 'notes', 'Der Zauberberg'),
      join(libraryPath, 'notes', 'Romane', 'Mann – Zauberberg'),
    );

    await library.openBook(zauberberg.identifier ?? '');
    await library.createNote(zauberberg.identifier ?? '', '', 'Gedanken');
    const other = await machine();
    await other.openExistingLibrary(libraryPath);
    await other.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
    await other.openBook(zauberberg.identifier ?? '');

    expect(await namesInNotes(libraryPath)).toEqual(['Romane']);
    expect(await namesInNotes(libraryPath, 'Romane')).toEqual(['Mann – Zauberberg']);
  });
});

describe('finding the note folder', () => {
  const bookId = zauberberg.identifier ?? '';

  it('finds a note folder the reader renamed and moved into a subfolder of `notes/` by its identity file', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    await addBook(library, zauberberg);
    await library.createNote(bookId, '', 'Gedanken');
    await mkdir(join(libraryPath, 'notes', 'Romane', 'Klassiker'), { recursive: true });
    const moved = join(libraryPath, 'notes', 'Romane', 'Klassiker', 'Zauberberg (Mann)');
    await rename(join(libraryPath, 'notes', 'Der Zauberberg'), moved);
    // A machine that never saw the note folder before finds it, too.
    const other = await machine();
    await other.openExistingLibrary(libraryPath);

    for (const machineOfReader of [library, other]) {
      expect(await machineOfReader.readNoteTree(bookId)).toEqual([
        { kind: 'note', name: 'Gedanken.md', path: 'Gedanken.md' },
      ]);
    }
    await library.createNote(bookId, '', 'Zitate');
    expect((await readdir(moved)).sort()).toEqual(['.alexandria-book', 'Gedanken.md', 'Zitate.md']);
    expect(await namesInNotes(libraryPath)).toEqual(['Romane']);
  });

  it('silently creates a new, empty note folder when the book is opened after the reader deleted its note folder', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    await addBook(library, zauberberg);
    await library.createNote(bookId, '', 'Gedanken');
    await rm(join(libraryPath, 'notes', 'Der Zauberberg'), { recursive: true });

    expect(await library.openBook(bookId)).toMatchObject({ status: 'opened' });

    const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
    expect(await readdir(noteFolder)).toEqual(['.alexandria-book']);
    expect((await readFile(join(noteFolder, '.alexandria-book'), 'utf8')).trim()).toBe(bookId);
    expect(await library.readNoteTree(bookId)).toEqual([]);
  });
});
