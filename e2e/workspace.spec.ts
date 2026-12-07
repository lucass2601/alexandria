import { rename, rm } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  changeOutside,
  closeDespiteLossWarning,
  createNote,
  editor,
  expectTextInEditor,
  lossWarning,
  noteFile,
  notePath,
  noteTree,
  openBook,
  readBook,
  readBookWithSavedNote,
  saveStatus,
  textInEditor,
} from './notes';
import {
  closeWindow,
  launchApp,
  removeTemporaryFolders,
  temporaryFolder,
  withEmptyClipboard,
} from './support';

test.afterEach(removeTemporaryFolders);

function conflictDialog(window: Page) {
  return window.getByRole('dialog', { name: 'Notiz von außen geändert' });
}

/** Lets more than the saving delay of about a second pass. */
function afterSavingDelay(window: Page): Promise<void> {
  return window.waitForTimeout(1500);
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
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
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
  await expect(saveStatus(window)).toHaveText('● Ungespeichert');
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
  await expect.poll(() => noteFile(libraryPath, 'Figuren', 'Gregor.md')).toBe('Handlungsreisender');

  await folder.click();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(tree.getByRole('button', { name: 'Gregor' })).toBeHidden();
  await folder.click();
  await expect(tree.getByRole('button', { name: 'Gregor' })).toBeVisible();

  await createNote(window, 'gregor');
  await expect(window.getByText('Dort gibt es schon ‚gregor‘')).toBeVisible();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill('Wer?');
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
  await expect(
    window.getByText('Ein Name darf keines dieser Zeichen enthalten: / \\ : * ? " < > |'),
  ).toBeVisible();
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
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
    await expect(conflictDialog(window)).toHaveCount(0);
    await app.close();
  });

  test('with unsaved input, the reader is asked which version counts, nothing is saved until then, and keeping their own overwrites the file', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Meine Fassung');
    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');

    await expect(conflictDialog(window)).toBeVisible();
    await expect(saveStatus(window)).toHaveText('⚠ Konflikt');
    await afterSavingDelay(window);
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Vom anderen Rechner');
    await expectTextInEditor(window, 'Meine Fassung');
    await expect(saveStatus(window)).toHaveText('⚠ Konflikt');

    await conflictDialog(window).getByRole('button', { name: 'Meine Fassung behalten' }).click();

    await expect(conflictDialog(window)).toHaveCount(0);
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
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
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
    await afterSavingDelay(window);
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Vom anderen Rechner');
    await app.close();
  });

  test('closing the app while the reader has not decided warns first, and closing anyway does not write the note', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');

    await editor(window).fill('Meine Fassung');
    await changeOutside(libraryPath, 'Gedanken.md', 'Vom anderen Rechner');
    await expect(conflictDialog(window)).toBeVisible();
    await closeWindow(app);

    await expect(lossWarning(window)).toContainText(
      'Deine Änderungen an ‚Gedanken‘ konnten nicht gespeichert werden.',
    );
    // The warning lies above the question which version counts, which stays open until decided.
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(lossWarning(window)).toHaveCount(0);
    await expect(conflictDialog(window)).toBeVisible();
    await expectTextInEditor(window, 'Meine Fassung');

    await closeWindow(app);
    await closeDespiteLossWarning(app, window);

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
    await closeWindow(app);
    // The input would get lost: the reader is asked first.
    await expect(lossWarning(window)).toContainText(
      'Deine Änderungen an ‚Gedanken‘ konnten nicht gespeichert werden.',
    );
    await closeDespiteLossWarning(app, window);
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
    await closeWindow(app);
    await closeDespiteLossWarning(app, window);
  });
});
