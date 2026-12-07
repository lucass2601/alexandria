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
  withEmptyClipboard,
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

/** The text the editor shows, line by line as the reader sees it. */
async function textInEditor(window: Page): Promise<string> {
  const lines = await editor(window).locator('.cm-line').allTextContents();
  return lines.join('\n');
}

async function expectTextInEditor(window: Page, text: string): Promise<void> {
  await expect.poll(() => textInEditor(window)).toBe(text);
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

test.describe('the editor', () => {
  test('shows the note in the interface font, and typed text lands in the file character for character', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBook(await temporaryFolder(), libraryPath);
    await createNote(window, 'Gedanken');
    await expect(editor(window)).toBeFocused();
    await expect(editor(window)).toHaveCSS('font-family', /^"Inter Variable"/);

    // Enter neither continues the list nor indents: only what the reader types.
    const typed = '- eins\n  - zwei  \n\n1. drei\n> Zitat mit **fett**, _schräg_ und `Code`\n';
    await editor(window).pressSequentially(typed);

    await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe(typed);
    await expectTextInEditor(window, typed);
    await app.close();
  });

  test('a note formatted by another program stays as it is, except where the reader types', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBook(await temporaryFolder(), libraryPath);
    const foreign = [
      '* Sternchen',
      '+ Plus',
      '',
      '',
      '',
      'Zeilenumbruch mit zwei Leerzeichen  ',
      '| Spalte | Mitte |',
      '|--------|:-----:|',
      '| 1      | 2     |',
      '\tmit Tabulator',
      '***',
      '__fett__ und *schräg* \\* kein Punkt',
      'Zeile aus Windows\r',
      '',
    ].join('\n');
    await changeOutside(libraryPath, 'Fremd.md', foreign);
    await noteTree(window).getByRole('button', { name: 'Fremd' }).click();
    await expect(editor(window)).toContainText('Sternchen');

    await editor(window).click();
    await editor(window).press('ControlOrMeta+Home');
    await editor(window).pressSequentially('# Oben\n');
    await editor(window).press('ControlOrMeta+End');
    await editor(window).pressSequentially('Unten');

    await expect.poll(() => noteFile(libraryPath, 'Fremd.md')).toBe(`# Oben\n${foreign}Unten`);
    await app.close();
  });

  test('undo and redo work with the usual shortcuts, and are saved like any input', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBook(await temporaryFolder(), libraryPath);
    await createNote(window, 'Gedanken');
    await expect(editor(window)).toBeFocused();
    await editor(window).pressSequentially('Erster Gedanke.');
    // A pause ends one step of undo, as in other editors.
    await window.waitForTimeout(800);
    await editor(window).pressSequentially(' Zweiter Gedanke.');
    await expect
      .poll(() => noteFile(libraryPath, 'Gedanken.md'))
      .toBe('Erster Gedanke. Zweiter Gedanke.');

    await editor(window).press('ControlOrMeta+z');

    await expectTextInEditor(window, 'Erster Gedanke.');
    await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe('Erster Gedanke.');

    await editor(window).press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y');

    await expectTextInEditor(window, 'Erster Gedanke. Zweiter Gedanke.');
    await expect
      .poll(() => noteFile(libraryPath, 'Gedanken.md'))
      .toBe('Erster Gedanke. Zweiter Gedanke.');
    await app.close();
  });

  test('undo never reaches into the note open before', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Notiz');
    await changeOutside(libraryPath, 'Zweite.md', 'Zweite Notiz');
    await noteTree(window).getByRole('button', { name: 'Zweite' }).click();
    await expectTextInEditor(window, 'Zweite Notiz');

    await editor(window).click();
    await editor(window).press('ControlOrMeta+z');

    await afterSavingDelay(window);
    expect(await textInEditor(window)).toBe('Zweite Notiz');
    expect(await noteFile(libraryPath, 'Zweite.md')).toBe('Zweite Notiz');
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Notiz');
    await app.close();
  });

  test('formatted text pasted into the note arrives as plain text', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBook(await temporaryFolder(), libraryPath);
    await createNote(window, 'Gedanken');
    await expect(editor(window)).toBeFocused();

    await withEmptyClipboard(app, async () => {
      await app.evaluate(({ clipboard, ClipboardItem }) =>
        clipboard.write([
          new ClipboardItem({
            'text/plain': 'Fett und schräg',
            'text/html': '<p><b>Fett</b> und <i>schräg</i></p>',
          }),
        ]),
      );
      await editor(window).press('ControlOrMeta+v');
    });

    await expectTextInEditor(window, 'Fett und schräg');
    await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe('Fett und schräg');
    await app.close();
  });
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
  await expectTextInEditor(restartedWindow, 'Kurz vor dem Schließen');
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

    await expectTextInEditor(window, 'Vom anderen Rechner');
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
    await expectTextInEditor(window, 'Meine Fassung');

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
    await expectTextInEditor(window, 'Vom anderen Rechner');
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
    await expectTextInEditor(window, 'Noch nicht gespeichert');
    await expect(noteTree(window).getByRole('button', { name: 'Gedanken' })).toHaveCount(0);
    await afterSavingDelay(window);
    await app.close();
    await expect(noteFile(libraryPath, 'Gedanken.md')).rejects.toThrow();
  });

  test('the unsaved input of a note deleted outside can be copied, but not edited', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    await editor(window).fill('Noch nicht gespeichert');
    await rm(notePath(libraryPath, 'Gedanken.md'));
    await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();

    await editor(window).click();
    await editor(window).press('End');
    await editor(window).pressSequentially(' und mehr');
    await expectTextInEditor(window, 'Noch nicht gespeichert');

    await withEmptyClipboard(app, async () => {
      await editor(window).press('ControlOrMeta+a');
      await editor(window).press('ControlOrMeta+c');
      await expect
        .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
        .toBe('Noch nicht gespeichert');
    });
    await app.close();
  });
});
