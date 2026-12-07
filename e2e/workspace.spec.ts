import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { writeEpub, type TestEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  bookInLibrary,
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
  await bookInLibrary(window, 'Die Verwandlung').click();
}

function noteTree(window: Page) {
  return window.getByRole('navigation', { name: 'Notizen' });
}

function editor(window: Page) {
  // Exact: the name input of a new note, „Name der neuen Notiz“, must never pass for the editor.
  return window.getByRole('textbox', { name: 'Notiz', exact: true });
}

function saveStatus(window: Page) {
  return window.getByRole('status', { name: 'Speicherstand' });
}

async function createNote(window: Page, name: string): Promise<void> {
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill(name);
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
}

function notePath(libraryPath: string, ...names: string[]): string {
  return join(libraryPath, 'notes', 'Die Verwandlung', ...names);
}

function noteFile(libraryPath: string, ...names: string[]): Promise<string> {
  return readFile(notePath(libraryPath, ...names), 'utf8');
}

/** Changes a note as another program or the sync client would. */
function changeOutside(libraryPath: string, name: string, content: string): Promise<void> {
  return writeFile(notePath(libraryPath, name), content);
}

function conflictDialog(window: Page) {
  return window.getByRole('dialog', { name: 'Notiz von außen geändert' });
}

/** Lets more than the saving delay of about a second pass. */
function afterSavingDelay(window: Page): Promise<void> {
  return window.waitForTimeout(1500);
}

/** Reads a book with the note `Gedanken.md` open, saved with the given content. */
async function readBookWithSavedNote(libraryPath: string, content: string) {
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await createNote(reading.window, 'Gedanken');
  await expect(editor(reading.window)).toBeFocused();
  await editor(reading.window).fill(content);
  await expect(saveStatus(reading.window)).toHaveText('gespeichert');
  return reading;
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

test.describe('changes outside Alexandria', () => {
  test('the note tree updates by itself when notes are created, renamed or deleted in the file explorer', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBook(await temporaryFolder(), libraryPath);
    const tree = noteTree(window);

    await changeOutside(libraryPath, 'Zitate.md', '');
    await expect(tree.getByRole('button', { name: 'Zitate' })).toBeVisible();
    await rename(notePath(libraryPath, 'Zitate.md'), notePath(libraryPath, 'Sprüche.md'));
    await expect(tree.getByRole('button', { name: 'Sprüche' })).toBeVisible();
    await expect(tree.getByRole('button', { name: 'Zitate' })).toHaveCount(0);
    await rm(notePath(libraryPath, 'Sprüche.md'));
    await expect(tree.getByRole('button', { name: 'Sprüche' })).toHaveCount(0);
    await app.close();
  });

  test('without unsaved input, the open note changed outside is reloaded silently', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Meine Gedanken');

    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');

    await expect(editor(window)).toHaveValue('Vom anderen Rechner');
    await expect(saveStatus(window)).toHaveText('gespeichert');
    await expect(conflictDialog(window)).toHaveCount(0);
    await app.close();
  });

  test('with unsaved input, the reader is asked which version counts, nothing is saved until then, and keeping their own overwrites the file', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Meine Fassung');
    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');

    await expect(conflictDialog(window)).toBeVisible();
    await afterSavingDelay(window);
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Vom anderen Rechner');
    await expect(editor(window)).toHaveValue('Meine Fassung');

    await conflictDialog(window).getByRole('button', { name: 'Meine Fassung behalten' }).click();

    await expect(conflictDialog(window)).toHaveCount(0);
    await expect(saveStatus(window)).toHaveText('gespeichert');
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Meine Fassung');
    await app.close();
  });

  test('with unsaved input, loading the file version shows the note as it is in the file', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Meine Fassung');
    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');
    await conflictDialog(window).getByRole('button', { name: 'Datei-Fassung laden' }).click();

    await expect(conflictDialog(window)).toHaveCount(0);
    await expect(editor(window)).toHaveValue('Vom anderen Rechner');
    await expect(saveStatus(window)).toHaveText('gespeichert');
    await afterSavingDelay(window);
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Vom anderen Rechner');
    await app.close();
  });

  test('closing the app while the reader has not decided does not write the note', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Meine Fassung');
    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');
    await expect(conflictDialog(window)).toBeVisible();
    await app.close();

    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Vom anderen Rechner');
  });

  test('the open note deleted outside: the hint appears, unsaved input stays visible, and the file is not created again', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Noch nicht gespeichert');
    await rm(notePath(libraryPath, 'Gedanken.md'));

    await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();
    await expect(editor(window)).toHaveValue('Noch nicht gespeichert');
    await expect(noteTree(window).getByRole('button', { name: 'Gedanken' })).toHaveCount(0);
    await afterSavingDelay(window);
    await app.close();
    await expect(noteFile(libraryPath, 'Gedanken.md')).rejects.toThrow();
  });
});
