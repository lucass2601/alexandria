import { rm } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { writeEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  launchApp,
  launchWithNewLibrary,
  libraryHeading,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

test('add a book: it is listed with title and author, also after the original is deleted', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  const bookFile = await writeEpub(await temporaryFolder(), 'zauberberg.epub', {
    identifier: 'urn:isbn:9783596294312',
    title: 'Der Zauberberg',
    creators: ['Thomas Mann'],
  });

  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();

  const books = window.getByRole('list', { name: 'Bücher' });
  await expect(books.getByRole('listitem')).toHaveCount(1);
  await expect(books.getByRole('listitem')).toContainText('Der Zauberberg');
  await expect(books.getByRole('listitem')).toContainText('Thomas Mann');
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toHaveCount(0);
  await app.close();
  await rm(bookFile);

  const nextStart = await launchApp(appDataPath);
  const nextWindow = await nextStart.firstWindow();

  await expect(libraryHeading(nextWindow)).toBeVisible();
  await expect(nextWindow.getByRole('list', { name: 'Bücher' })).toContainText('Der Zauberberg');
  await nextStart.close();
});

test('adding the same book again shows that it already exists', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  const bookFile = await writeEpub(await temporaryFolder(), 'faust.epub', {
    identifier: 'urn:isbn:9783150000014',
    title: 'Faust',
  });
  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await expect(window.getByRole('list', { name: 'Bücher' })).toContainText('Faust');

  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();

  await expect(window.getByRole('alert')).toHaveText('Dieses Buch existiert bereits');
  await expect(window.getByRole('list', { name: 'Bücher' }).getByRole('listitem')).toHaveCount(1);
  await app.close();
});
