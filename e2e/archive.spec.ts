import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { writeEpub, type TestEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  bookInLibrary,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

const faust: TestEpub = {
  identifier: 'urn:isbn:9783150000014',
  title: 'Faust',
  creators: ['Johann Wolfgang von Goethe'],
};

/**
 * Starts the app with a new library, adds Faust with a note, and removes it with its notes
 * archived. Gives the file of Faust, to add it again.
 */
async function appWithArchivedFaust(): Promise<{
  app: ElectronApplication;
  window: Page;
  libraryPath: string;
  bookFile: string;
}> {
  const libraryPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(await temporaryFolder(), libraryPath);
  const bookFile = await writeEpub(await temporaryFolder(), 'faust.epub', faust);
  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await expect(bookInLibrary(window, 'Faust')).toBeVisible();
  await expect(archiveLink(window)).toBeHidden();

  await window.getByRole('button', { name: 'Mehr zu „Faust“' }).click();
  await window.getByRole('menuitem', { name: 'Buch entfernen' }).click();
  await window.getByRole('button', { name: 'Notizen archivieren' }).click();
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  return { app, window, libraryPath, bookFile };
}

function archiveLink(window: Page) {
  return window.getByRole('button', { name: /^Archiv \(\d+\)$/ });
}

/** The archive entry of Faust in the archive view. */
function faustInArchive(window: Page) {
  return window
    .getByRole('list', { name: 'Archiv-Einträge' })
    .getByRole('listitem')
    .filter({ hasText: 'Faust' });
}

/** Replaces the system trash in the main process: items move into the given folder instead. */
async function replaceTrashWith(app: ElectronApplication, trashFolder: string): Promise<void> {
  await app.evaluate(({ shell }, folder) => {
    const fs = process.getBuiltinModule('node:fs');
    const path = process.getBuiltinModule('node:path');
    shell.trashItem = (item) => {
      fs.renameSync(item, path.join(folder, path.basename(item)));
      return Promise.resolve();
    };
  }, trashFolder);
}

test('the archive link shows the number of archive entries and leads to the archive view', async () => {
  const { app, window } = await appWithArchivedFaust();

  await expect(archiveLink(window)).toHaveText('Archiv (1)');
  await archiveLink(window).click();

  await expect(window.getByRole('heading', { name: 'Archiv', exact: true })).toBeVisible();
  const entry = faustInArchive(window);
  await expect(entry).toContainText('Johann Wolfgang von Goethe');
  const today = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' }).format(new Date());
  await expect(entry).toContainText(`archiviert am ${today}`);
  await app.close();
});

test('restoring an archive entry puts the book back, greyed out until its file is chosen', async () => {
  const { app, window, libraryPath } = await appWithArchivedFaust();
  await archiveLink(window).click();

  await faustInArchive(window).getByRole('button', { name: 'Wiederherstellen' }).click();

  await expect(window.getByRole('alert')).toHaveText('„Faust“ steht wieder in der Bibliothek');
  await expect(window.getByText('Das Archiv ist leer.')).toBeVisible();
  expect(await readdir(join(libraryPath, 'notes'))).toEqual(['Faust']);
  await window.getByRole('button', { name: '‹ Bibliothek' }).click();
  await expect(bookInLibrary(window, 'Faust')).toContainText(
    'Auf diesem Rechner nicht vorhanden – Datei auswählen',
  );
  await expect(archiveLink(window)).toBeHidden();
  await app.close();
});

test('deleting an archive entry for good asks first, then moves it to the trash', async () => {
  const { app, window, libraryPath } = await appWithArchivedFaust();
  const trashFolder = await temporaryFolder();
  await replaceTrashWith(app, trashFolder);
  await archiveLink(window).click();

  await faustInArchive(window).getByRole('button', { name: 'Endgültig löschen' }).click();
  const dialog = window.getByRole('dialog', { name: 'Notizen zu ‚Faust‘ endgültig löschen?' });
  await expect(dialog).toContainText('Das lässt sich in Alexandria nicht rückgängig machen.');
  // Canceling is preselected: a hasty Enter deletes nothing.
  await window.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(faustInArchive(window)).toBeVisible();

  await faustInArchive(window).getByRole('button', { name: 'Endgültig löschen' }).click();
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).click();

  await expect(window.getByText('Das Archiv ist leer.')).toBeVisible();
  expect(await readdir(join(libraryPath, 'archive'))).toEqual([]);
  expect(await readdir(trashFolder)).toEqual(['Faust']);
  await window.getByRole('button', { name: '‹ Bibliothek' }).click();
  await expect(archiveLink(window)).toBeHidden();
  await app.close();
});

test('adding an archived book restores its notes from the archive', async () => {
  const { app, window, libraryPath, bookFile } = await appWithArchivedFaust();

  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();

  await expect(window.getByRole('alert')).toHaveText('Notizen aus dem Archiv wiederhergestellt');
  await expect(bookInLibrary(window, 'Faust')).toBeEnabled();
  await expect(archiveLink(window)).toBeHidden();
  expect(await readFile(join(libraryPath, 'notes', 'Faust', '.alexandria-book'), 'utf8')).toBe(
    `${faust.identifier ?? ''}\n`,
  );
  await app.close();
});
