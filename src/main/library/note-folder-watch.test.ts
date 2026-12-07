import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeEpub, type TestEpub } from '../../../test-support/epub';
import type { NoteFolderChange } from '../../shared/api';
import { machine, temporaryFolder, testTrash } from './test-support';

const bookId = 'urn:isbn:9783596294312';
const zauberberg: TestEpub = { identifier: bookId, title: 'Der Zauberberg', creators: ['Mann'] };

const stopWatching: (() => void)[] = [];

afterEach(() => {
  for (const stop of stopWatching.splice(0)) stop();
});

/**
 * A machine with a new library that holds the Zauberberg, the book's note folder with the note
 * `Gedanken.md` open, and the changes reported while the note folder is watched.
 */
async function watchedBookWithOpenNote() {
  const library = await machine({ trash: await testTrash() });
  const libraryPath = await temporaryFolder();
  await library.createNewLibrary(libraryPath);
  await library.addBook(await writeEpub(await temporaryFolder(), 'buch.epub', zauberberg));
  const noteFolder = join(libraryPath, 'notes', 'Der Zauberberg');
  await library.createNote(bookId, '', 'Gedanken');
  const opening = await library.openNote(bookId, 'Gedanken.md');
  if (opening.status !== 'opened') throw new Error('The note did not open.');
  const changes: NoteFolderChange[] = [];
  stopWatching.push(
    await library.watchNoteFolder(bookId, (change) => {
      changes.push(change);
    }),
  );
  await untilWatchReports(noteFolder, changes);
  return { library, noteFolder, changes, version: opening.version };
}

/**
 * Waits until the watch reports changes, then forgets what it reported. On macOS, a watch starts
 * FSEvents in the background, and changes made before that are never reported, especially under
 * load: the tests check the library, not how fast FSEvents starts.
 */
async function untilWatchReports(noteFolder: string, changes: NoteFolderChange[]): Promise<void> {
  const probe = join(noteFolder, '.probe');
  await vi.waitFor(
    async () => {
      await writeFile(probe, String(Date.now()));
      expect(changes).toContainEqual(noteTreeChanged);
    },
    { timeout: 5000, interval: 200 },
  );
  await rm(probe);
  changes.splice(0);
  await reported(changes, noteTreeChanged);
  changes.splice(0);
}

/** Waits until a change was reported: a {@link NoteFolderChange}, or an asymmetric matcher. */
async function reported(changes: NoteFolderChange[], expected: unknown): Promise<void> {
  await vi.waitFor(
    () => {
      expect(changes).toContainEqual(expected);
    },
    { timeout: 5000, interval: 20 },
  );
}

const noteTreeChanged: NoteFolderChange = { kind: 'noteTreeChanged', bookId };

describe('watching the note folder', () => {
  it('reports that the note tree changed when a note is created, renamed or removed outside Alexandria, also in subfolders', async () => {
    const { noteFolder, changes } = await watchedBookWithOpenNote();

    await mkdir(join(noteFolder, 'Figuren'));
    await reported(changes, noteTreeChanged);
    changes.splice(0);
    await writeFile(join(noteFolder, 'Figuren', 'Hans Castorp.md'), '');
    await reported(changes, noteTreeChanged);
    changes.splice(0);
    await rename(
      join(noteFolder, 'Figuren', 'Hans Castorp.md'),
      join(noteFolder, 'Figuren', 'Castorp.md'),
    );
    await reported(changes, noteTreeChanged);
    changes.splice(0);
    await rm(join(noteFolder, 'Figuren'), { recursive: true });
    await reported(changes, noteTreeChanged);
  });

  it('bundles a burst of changes', async () => {
    const { noteFolder, changes } = await watchedBookWithOpenNote();

    for (let number = 1; number <= 20; number++) {
      await writeFile(join(noteFolder, `Notiz ${String(number)}.md`), '');
    }

    await reported(changes, noteTreeChanged);
    expect(changes.length).toBeLessThan(20);
  });

  it('reports a change of the open note outside Alexandria with the new content and version', async () => {
    const { library, noteFolder, changes } = await watchedBookWithOpenNote();

    await writeFile(join(noteFolder, 'Gedanken.md'), 'Vom anderen Rechner');

    await reported(
      changes,
      expect.objectContaining({
        kind: 'noteChangedOutside',
        bookId,
        note: 'Gedanken.md',
        content: 'Vom anderen Rechner',
      }),
    );
    // The reported version is the file's: saving with it overwrites the file.
    const change = changes.find((reportedChange) => reportedChange.kind === 'noteChangedOutside');
    if (change?.kind !== 'noteChangedOutside') throw new Error('No change of the note reported.');
    expect((await library.saveNote(bookId, 'Gedanken.md', 'Meins', change.version)).status).toBe(
      'saved',
    );
  });

  it('does not report the open note when Alexandria saved it itself, only the change outside after it', async () => {
    const { library, noteFolder, changes, version } = await watchedBookWithOpenNote();

    const saving = await library.saveNote(bookId, 'Gedanken.md', 'Meine Fassung', version);
    expect(saving.status).toBe('saved');
    // Saving changed the folder too; once that is reported, the change outside comes on its own.
    await reported(changes, noteTreeChanged);
    await writeFile(join(noteFolder, 'Gedanken.md'), 'Danach von außen');

    await reported(changes, expect.objectContaining({ content: 'Danach von außen' }));
    expect(changes.filter((change) => change.kind === 'noteChangedOutside')).toHaveLength(1);
  });

  it('reports the open note as removed when it is deleted or moved outside Alexandria, and never creates it again', async () => {
    const { noteFolder, changes } = await watchedBookWithOpenNote();
    await mkdir(join(noteFolder, 'Archiv'));

    await rename(join(noteFolder, 'Gedanken.md'), join(noteFolder, 'Archiv', 'Gedanken.md'));

    await reported(changes, { kind: 'noteRemovedOutside', bookId, note: 'Gedanken.md' });
    await writeFile(join(noteFolder, 'Anderes.md'), '');
    await reported(changes, noteTreeChanged);
    expect(changes.filter((change) => change.kind === 'noteRemovedOutside')).toHaveLength(1);
  });

  it('does not report the open note as removed when Alexandria renamed it or its folder, and follows it to its new name', async () => {
    const { library, noteFolder, changes } = await watchedBookWithOpenNote();
    await library.createNoteSubfolder(bookId, '', 'Ideen');
    await library.createNote(bookId, 'Ideen', 'Gedanken');
    await library.openNote(bookId, 'Ideen/Gedanken.md');
    await reported(changes, noteTreeChanged);
    changes.splice(0);

    await library.renameNoteTreeEntry(bookId, 'Ideen/Gedanken.md', 'Fragen');
    await reported(changes, noteTreeChanged);
    await library.renameNoteTreeEntry(bookId, 'Ideen', 'Einfälle');
    await reported(changes, noteTreeChanged);
    await writeFile(join(noteFolder, 'Einfälle', 'Fragen.md'), 'Von außen');

    await reported(
      changes,
      expect.objectContaining({ note: 'Einfälle/Fragen.md', content: 'Von außen' }),
    );
    expect(changes).not.toContainEqual(expect.objectContaining({ kind: 'noteRemovedOutside' }));
  });

  it('does not report the open note as removed when Alexandria moved it or its folder, and follows it to its new place', async () => {
    const { library, noteFolder, changes } = await watchedBookWithOpenNote();
    await library.createNoteSubfolder(bookId, '', 'Ideen');
    await library.createNoteSubfolder(bookId, '', 'Archiv');
    await reported(changes, noteTreeChanged);
    changes.splice(0);

    await library.moveNoteTreeEntry(bookId, 'Gedanken.md', 'Ideen');
    await reported(changes, noteTreeChanged);
    await library.moveNoteTreeEntry(bookId, 'Ideen', 'Archiv');
    await reported(changes, noteTreeChanged);
    await writeFile(join(noteFolder, 'Archiv', 'Ideen', 'Gedanken.md'), 'Von außen');

    await reported(
      changes,
      expect.objectContaining({ note: 'Archiv/Ideen/Gedanken.md', content: 'Von außen' }),
    );
    expect(changes).not.toContainEqual(expect.objectContaining({ kind: 'noteRemovedOutside' }));
  });

  it('does not report the open note as removed when Alexandria moved it or its folder to the trash', async () => {
    const { library, changes } = await watchedBookWithOpenNote();
    await library.createNoteSubfolder(bookId, '', 'Ideen');
    await library.createNote(bookId, 'Ideen', 'Fragen');

    await library.trashNoteTreeEntry(bookId, 'Gedanken.md');
    await reported(changes, noteTreeChanged);
    await library.openNote(bookId, 'Ideen/Fragen.md');
    await library.trashNoteTreeEntry(bookId, 'Ideen');
    await reported(changes, noteTreeChanged);
    changes.splice(0);
    await library.createNote(bookId, '', 'Danach');

    await reported(changes, noteTreeChanged);
    expect(changes).not.toContainEqual(expect.objectContaining({ kind: 'noteRemovedOutside' }));
  });

  it('reports only changes of the note opened last', async () => {
    const { library, noteFolder, changes } = await watchedBookWithOpenNote();
    await library.createNote(bookId, '', 'Zitate');
    await library.openNote(bookId, 'Zitate.md');

    await writeFile(join(noteFolder, 'Gedanken.md'), 'Nicht mehr offen');
    await writeFile(join(noteFolder, 'Zitate.md'), 'Offen');

    await reported(changes, expect.objectContaining({ note: 'Zitate.md', content: 'Offen' }));
    expect(changes).not.toContainEqual(expect.objectContaining({ note: 'Gedanken.md' }));
  });

  it('reports nothing once watching stopped', async () => {
    const { noteFolder, changes } = await watchedBookWithOpenNote();
    const stop = stopWatching.splice(0)[0];
    stop?.();

    await writeFile(join(noteFolder, 'Gedanken.md'), 'Von außen');
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(changes).toEqual([]);
  });
});
