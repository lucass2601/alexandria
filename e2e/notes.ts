// Helpers for the end-to-end tests of the workspace: a book with its note folder, the note tree
// and the editor of the open note.
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { writeEpub, type TestEpub } from '../test-support/epub';
import {
  answerOpenDialogWith,
  appGoneAfter,
  bookInLibrary,
  launchWithNewLibrary,
  temporaryFolder,
} from './support';

const verwandlung: TestEpub = {
  identifier: 'urn:isbn:9783150099001',
  title: 'Die Verwandlung',
  creators: ['Franz Kafka'],
  chapters: [{ title: 'Erstes Kapitel', paragraphs: ['Als Gregor Samsa eines Morgens …'] }],
};

/** Starts a fresh machine with a new library holding the book, and opens it for reading. */
export async function readBook(appDataPath: string, libraryPath: string) {
  const { app, window } = await launchWithNewLibrary(appDataPath, libraryPath);
  await answerOpenDialogWith(
    app,
    await writeEpub(await temporaryFolder(), 'buch.epub', verwandlung),
  );
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await openBook(window);
  return { app, window };
}

export async function openBook(window: Page): Promise<void> {
  await bookInLibrary(window, 'Die Verwandlung').click();
}

/** Reads a book with the note `Gedanken.md` open, saved with the given content. */
export async function readBookWithSavedNote(libraryPath: string, content: string) {
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await createNote(reading.window, 'Gedanken');
  await expect(editor(reading.window)).toBeFocused();
  await editor(reading.window).fill(content);
  // A new note shows „✓ Gespeichert“ already: the file tells when the content is saved.
  await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe(content);
  await expect(saveStatus(reading.window)).toHaveText('✓ Gespeichert');
  return reading;
}

export function noteTree(window: Page) {
  return window.getByRole('navigation', { name: 'Notizen' });
}

export function editor(window: Page) {
  // Exact: the name input of a new note, „Name der neuen Notiz“, must never pass for the editor.
  return window.getByRole('textbox', { name: 'Notiz', exact: true });
}

/** The lines of the open note as the editor shows them. */
export function linesInEditor(window: Page): Locator {
  return editor(window).locator('.cm-line');
}

/** The text the editor shows, line by line as the reader sees it. */
export async function textInEditor(window: Page): Promise<string> {
  return (await linesInEditor(window).allTextContents()).join('\n');
}

export async function expectTextInEditor(window: Page, text: string): Promise<void> {
  await expect.poll(() => textInEditor(window)).toBe(text);
}

export function saveStatus(window: Page) {
  return window.getByRole('status', { name: 'Speicherstand' });
}

export async function createNote(window: Page, name: string): Promise<void> {
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill(name);
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
}

export function notePath(libraryPath: string, ...names: string[]): string {
  return join(libraryPath, 'notes', 'Die Verwandlung', ...names);
}

/**
 * The content of a note's file; `undefined` while there is none. It does not throw then, because
 * `expect.poll` gives up on an error instead of trying again.
 */
export async function noteFile(
  libraryPath: string,
  ...names: string[]
): Promise<string | undefined> {
  try {
    return await readFile(notePath(libraryPath, ...names), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Changes a note as another program or the sync client would. */
export function changeOutside(libraryPath: string, name: string, content: string): Promise<void> {
  return writeFile(notePath(libraryPath, name), content);
}

/** Puts a file into the note folder of the book, as the reader would in the file explorer. */
export async function putIntoNoteFolder(
  libraryPath: string,
  path: string,
  content: Buffer | string,
) {
  const names = path.split('/');
  await mkdir(notePath(libraryPath, ...names.slice(0, -1)), { recursive: true });
  await writeFile(notePath(libraryPath, ...names), content);
}

/** Makes the note folder read-only: notes are written through a temporary file beside them. */
export async function protectNoteFolder(libraryPath: string): Promise<void> {
  await chmod(notePath(libraryPath), 0o555);
}

export async function unprotectNoteFolder(libraryPath: string): Promise<void> {
  await chmod(notePath(libraryPath), 0o755);
}

/** Reads a saved note, then types into it while its folder is read-only, until saving fails. */
export async function failToSave(libraryPath: string, window: Page): Promise<void> {
  await protectNoteFolder(libraryPath);
  await editor(window).press('End');
  await editor(window).pressSequentially(' und mehr');
  await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');
}

/** The warning that the reader's input in the open note would get lost. */
export function lossWarning(window: Page) {
  return window.getByRole('dialog', { name: 'Nicht gespeichert' });
}

/**
 * Answers the warning that input would get lost with „Trotzdem schließen“ and waits until the app
 * is gone.
 */
export async function closeDespiteLossWarning(
  app: ElectronApplication,
  window: Page,
): Promise<void> {
  await appGoneAfter(app, window, () =>
    // A click through the mouse would wait for the window to take the mouse button's release, but
    // the window is gone by then.
    lossWarning(window).getByRole('button', { name: 'Trotzdem schließen' }).dispatchEvent('click'),
  );
}
