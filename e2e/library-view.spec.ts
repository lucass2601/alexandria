import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { writeEpub, writeEpubFolder } from '../test-support/epub';
import {
  addBook,
  answerOpenDialogWith,
  bookInLibrary,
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

test('an EPUB that is a folder, as Apple Books keeps them, can be added and read', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  const bookFolder = await writeEpubFolder(await temporaryFolder(), 'faust.epub', {
    identifier: 'urn:isbn:9783150000014',
    title: 'Faust',
    chapters: [{ title: 'Nacht', paragraphs: ['Habe nun, ach! Philosophie'] }],
  });
  await answerOpenDialogWith(app, bookFolder);

  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await bookInLibrary(window, 'Faust').click();

  await expect(
    window.locator('iframe').first().contentFrame().getByText('Habe nun, ach! Philosophie'),
  ).toBeVisible();
  await app.close();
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

test('a file that is no EPUB shows that the format is not supported', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  const file = join(await temporaryFolder(), 'notizen.pdf');
  await writeFile(file, '%PDF-1.7');
  await answerOpenDialogWith(app, file);

  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();

  await expect(window.getByRole('alert')).toHaveText(
    'Format nicht unterstützt – Alexandria liest nur EPUB',
  );
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  await app.close();
});

test('a copy-protected EPUB shows that it cannot be opened', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  const bookFile = await writeEpub(await temporaryFolder(), 'geschuetzt.epub', {
    identifier: 'urn:isbn:9783150000014',
    title: 'Faust',
    zipEntries: { 'META-INF/rights.xml': '<rights xmlns="http://ns.adobe.com/adept"/>' },
  });
  await answerOpenDialogWith(app, bookFile);

  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();

  await expect(window.getByRole('alert')).toHaveText(
    'Dieses Buch ist kopiergeschützt (DRM) und kann nicht geöffnet werden',
  );
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  await app.close();
});

test('another file with the same book ID replaces the book after asking', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  const zauberberg = {
    identifier: 'urn:isbn:9783596294312',
    title: 'Der Zauberberg',
    creators: ['Thomas Mann'],
  };
  await addBook(app, window, zauberberg);
  const corrected = await writeEpub(await temporaryFolder(), 'korrigiert.epub', {
    ...zauberberg,
    text: 'Korrigierte Fassung.',
  });
  await answerOpenDialogWith(app, corrected);
  const addButton = window.getByRole('button', { name: 'Buch hinzufügen' });
  const question = window.getByRole('dialog', { name: '„Der Zauberberg“ ersetzen?' });

  await addButton.click();
  await expect(question).toBeVisible();
  await expect(question).toContainText('Notizen und dein Lesefortschritt bleiben erhalten');
  await window.keyboard.press('Escape');

  await expect(question).toHaveCount(0);
  await expect(window.getByRole('alert')).toHaveCount(0);

  await addButton.click();
  await expect(question.getByRole('button', { name: 'Ersetzen' })).toBeFocused();
  await window.keyboard.press('Enter');

  await expect(question).toHaveCount(0);
  await expect(window.getByRole('alert')).toHaveText(
    'Die Datei von „Der Zauberberg“ wurde ersetzt',
  );
  await expect(window.getByRole('list', { name: 'Bücher' }).getByRole('listitem')).toHaveCount(1);

  await addButton.click();
  await expect(window.getByRole('alert')).toHaveText('Dieses Buch existiert bereits');
  await app.close();
});
