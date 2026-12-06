import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { writeEpub, type TestEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  launchApp,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

const verwandlung: TestEpub = {
  identifier: 'urn:isbn:9783150099001',
  title: 'Die Verwandlung',
  creators: ['Franz Kafka'],
  chapters: [{ title: 'Erstes Kapitel', paragraphs: ['Als Gregor Samsa eines Morgens …'] }],
};

/** Starts a fresh machine with a new library holding the book, and opens it for reading. */
async function readBook(appDataPath: string, libraryPath: string) {
  const { app, window } = await launchWithNewLibrary(appDataPath, libraryPath);
  await answerOpenDialogWith(
    app,
    await writeEpub(await temporaryFolder(), 'buch.epub', verwandlung),
  );
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await openBook(window);
  return { app, window };
}

async function openBook(window: Page): Promise<void> {
  await window
    .getByRole('list', { name: 'Bücher' })
    .getByRole('button', { name: 'Die Verwandlung' })
    .click();
}

function noteTree(window: Page) {
  return window.getByRole('navigation', { name: 'Notizen' });
}

function editor(window: Page) {
  return window.getByRole('textbox', { name: 'Notiz' });
}

function saveStatus(window: Page) {
  return window.getByRole('status', { name: 'Speicherstand' });
}

async function createNote(window: Page, name: string): Promise<void> {
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill(name);
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
}

function noteFile(libraryPath: string, ...names: string[]): Promise<string> {
  return readFile(join(libraryPath, 'notes', 'Die Verwandlung', ...names), 'utf8');
}

test('a new note is named in the note tree, opens in the editor and is saved about a second after the last input', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();
  await expect(editor(window)).toHaveCount(0);

  await createNote(window, 'Gedanken');

  await expect(noteTree(window).getByRole('button', { name: 'Gedanken' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(editor(window)).toBeFocused();
  await editor(window).pressSequentially('# Käfer\n\nWarum gerade ein Käfer?');
  await expect(saveStatus(window)).toHaveText('gespeichert');
  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('# Käfer\n\nWarum gerade ein Käfer?');
  await app.close();
});

test('closing the app saves the open note at once, and the book opens with it again', async () => {
  const appDataPath = await temporaryFolder();
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(appDataPath, libraryPath);
  await createNote(window, 'Gedanken');
  await expect(editor(window)).toBeFocused();

  await editor(window).fill('Kurz vor dem Schließen');
  await expect(saveStatus(window)).not.toHaveText('gespeichert');
  await app.close();

  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Kurz vor dem Schließen');
  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await openBook(restartedWindow);
  await expect(editor(restartedWindow)).toHaveValue('Kurz vor dem Schließen');
  await expect(noteTree(restartedWindow).getByRole('button', { name: 'Gedanken' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await restarted.close();
});

test('subfolders: a new entry goes into the selected folder, folders open and close, taken or invalid names are rejected', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  const tree = noteTree(window);

  await window.getByRole('button', { name: 'Neuer Ordner' }).click();
  await window.getByRole('textbox', { name: 'Name des neuen Ordners' }).fill('Figuren');
  await window.getByRole('textbox', { name: 'Name des neuen Ordners' }).press('Enter');
  const folder = tree.getByRole('button', { name: 'Figuren' });
  await expect(folder).toHaveAttribute('aria-expanded', 'true');

  await createNote(window, 'Gregor');
  await expect(tree.getByRole('button', { name: 'Gregor' })).toBeVisible();
  await editor(window).fill('Handlungsreisender');
  await expect(saveStatus(window)).toHaveText('gespeichert');
  expect(await noteFile(libraryPath, 'Figuren', 'Gregor.md')).toBe('Handlungsreisender');

  await folder.click();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(tree.getByRole('button', { name: 'Gregor' })).toBeHidden();
  await folder.click();
  await expect(tree.getByRole('button', { name: 'Gregor' })).toBeVisible();

  await createNote(window, 'gregor');
  await expect(window.getByText('Diesen Namen gibt es hier schon')).toBeVisible();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill('Wer?');
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
  await expect(window.getByText('Dieser Name geht nicht')).toBeVisible();
  await app.close();
});
