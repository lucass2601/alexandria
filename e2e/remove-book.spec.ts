import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { writeEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  isFolder,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/** Starts the app with a new library that holds Faust. */
async function appWithFaust(): Promise<{
  app: ElectronApplication;
  window: Page;
  libraryPath: string;
}> {
  const libraryPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(await temporaryFolder(), libraryPath);
  const bookFile = await writeEpub(await temporaryFolder(), 'faust.epub', {
    identifier: 'urn:isbn:9783150000014',
    title: 'Faust',
    creators: ['Johann Wolfgang von Goethe'],
  });
  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await expect(window.getByRole('list', { name: 'Bücher' })).toContainText('Faust');
  return { app, window, libraryPath };
}

async function askToRemoveFaust(window: Page) {
  await window.getByRole('button', { name: 'Mehr zu „Faust“' }).click();
  await window.getByRole('menuitem', { name: 'Buch entfernen' }).click();
  const dialog = window.getByRole('dialog', { name: '„Faust“ entfernen?' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('remove a book: warns that it goes on every machine and archives the notes by default', async () => {
  const { app, window, libraryPath } = await appWithFaust();

  const dialog = await askToRemoveFaust(window);

  await expect(dialog).toContainText('auf allen deinen Rechnern');
  await expect(dialog.getByRole('button', { name: 'Notizen archivieren' })).toBeFocused();
  await window.keyboard.press('Enter');

  await expect(dialog).toBeHidden();
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  expect(await readdir(join(libraryPath, 'notes'))).toEqual([]);
  expect((await readdir(join(libraryPath, 'archive', 'Faust'))).sort()).toEqual([
    'book.json',
    'notes',
  ]);
  await app.close();
});

test('canceling the removal changes nothing', async () => {
  const { app, window, libraryPath } = await appWithFaust();

  const dialog = await askToRemoveFaust(window);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();

  await expect(dialog).toBeHidden();
  await expect(window.getByRole('list', { name: 'Bücher' }).getByRole('listitem')).toHaveCount(1);
  expect(await isFolder(join(libraryPath, 'notes', 'Faust'))).toBe(true);
  expect(await readdir(join(libraryPath, 'archive'))).toEqual([]);
  await app.close();
});

test('the book menu closes with Escape without doing anything', async () => {
  const { app, window } = await appWithFaust();

  await window.getByRole('button', { name: 'Mehr zu „Faust“' }).click();
  await expect(window.getByRole('menuitem', { name: 'Buch entfernen' })).toBeFocused();
  await window.keyboard.press('Escape');

  await expect(window.getByRole('menu')).toBeHidden();
  await expect(window.getByRole('button', { name: 'Mehr zu „Faust“' })).toBeFocused();
  await app.close();
});
