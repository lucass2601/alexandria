import { chmod } from 'node:fs/promises';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  createNote,
  editor,
  noteFile,
  notePath,
  noteTree,
  readBook,
  readBookWithSavedNote,
  saveStatus,
} from './notes';
import { removeTemporaryFolders, temporaryFolder } from './support';

test.afterEach(removeTemporaryFolders);

const amber = 'rgb(194, 124, 14)';
const red = 'rgb(155, 44, 44)';

/** Shorter than the saving delay of about a second: only saving at once can be this quick. */
const quickerThanTheSavingDelay = { timeout: 700 };

/** The note in the note tree. */
function noteInTree(window: Page, name: string) {
  return noteTree(window).getByRole('button', { name });
}

/** The dot of a note not saved yet, as an unsaved tab in VS Code shows it. */
function unsavedDot(window: Page, name: string) {
  return noteInTree(window, name).getByText('●');
}

function saveStatusDot(window: Page) {
  return saveStatus(window).getByText('●');
}

/** Makes the note folder read-only: notes are written through a temporary file beside them. */
async function protectNoteFolder(libraryPath: string): Promise<void> {
  await chmod(notePath(libraryPath), 0o555);
}

async function unprotectNoteFolder(libraryPath: string): Promise<void> {
  await chmod(notePath(libraryPath), 0o755);
}

/** Reads a saved note, then types into it while its folder is read-only, until saving fails. */
async function failToSave(libraryPath: string, window: Page): Promise<void> {
  await protectNoteFolder(libraryPath);
  await editor(window).press('End');
  await editor(window).pressSequentially(' und mehr');
  await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');
}

/** The shortcut of „Speichern“ in the application menu; `undefined` without such an entry. */
function shortcutOfSaveInTheMenu(app: ElectronApplication) {
  return app.evaluate(
    ({ Menu }) =>
      Menu.getApplicationMenu()
        ?.items.flatMap((menu) => menu.submenu?.items ?? [])
        .find((entry) => entry.label === 'Speichern')?.accelerator,
  );
}

/** Chooses „Speichern“ in the application menu, as the reader would with the mouse. */
async function chooseSaveInTheMenu(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()
      ?.items.flatMap((menu) => menu.submenu?.items ?? [])
      .find((entry) => entry.label === 'Speichern')
      ?.click();
  });
}

test('the save state is shown beside the name of the open note: „● Ungespeichert“ while input is pending, then „✓ Gespeichert“ for good', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  await createNote(window, 'Gedanken');
  await expect(editor(window)).toBeFocused();
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  const name = window.getByText('Gedanken.md', { exact: true });
  const nameBox = await name.boundingBox();
  const statusBox = await saveStatus(window).boundingBox();
  const editorBox = await editor(window).boundingBox();
  expect(nameBox && statusBox && editorBox).toBeTruthy();
  if (nameBox && statusBox && editorBox) {
    // In the head of the editor, on the line of the name, to its right.
    expect(statusBox.y + statusBox.height).toBeLessThanOrEqual(editorBox.y);
    expect(statusBox.y).toBeLessThan(nameBox.y + nameBox.height);
    expect(nameBox.y).toBeLessThan(statusBox.y + statusBox.height);
    expect(statusBox.x).toBeGreaterThan(nameBox.x);
  }

  await editor(window).pressSequentially('Warum gerade ein Käfer?');

  await expect(saveStatus(window)).toHaveText('● Ungespeichert');
  await expect(saveStatusDot(window)).toHaveCSS('color', amber);
  await expect(unsavedDot(window, 'Gedanken')).toBeVisible();
  await expect(unsavedDot(window, 'Gedanken')).toHaveCSS('color', amber);

  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  await expect(unsavedDot(window, 'Gedanken')).toHaveCount(0);
  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Warum gerade ein Käfer?');
  // For good, not only shown for a moment.
  await window.waitForTimeout(3000);
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  await app.close();
});

test('Strg/Cmd+S saves at once, and „Speichern“ is in the menu with this shortcut', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
  expect(await shortcutOfSaveInTheMenu(app)).toBe('CmdOrCtrl+S');

  await editor(window).press('End');
  await editor(window).pressSequentially(', zweite Fassung');
  await window.keyboard.press('ControlOrMeta+s');

  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'), quickerThanTheSavingDelay)
    .toBe('Erste Fassung, zweite Fassung');
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert', quickerThanTheSavingDelay);
  // Strg/Cmd+S is not typed into the note.
  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung, zweite Fassung');

  await editor(window).pressSequentially(', dritte Fassung');
  await chooseSaveInTheMenu(app);

  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'), quickerThanTheSavingDelay)
    .toBe('Erste Fassung, zweite Fassung, dritte Fassung');
  await app.close();
});

test.describe('saving fails', () => {
  test('„⚠ Nicht gespeichert“ shows in red with the dot in the tree, and about 5 seconds later Alexandria tries again by itself', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);
      await expect(saveStatus(window)).toHaveCSS('color', red);
      await expect(unsavedDot(window, 'Gedanken')).toBeVisible();
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung');

      await unprotectNoteFolder(libraryPath);

      await expect(saveStatus(window)).toHaveText('✓ Gespeichert', { timeout: 8000 });
      await expect(unsavedDot(window, 'Gedanken')).toHaveCount(0);
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung und mehr');
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
    await app.close();
  });

  test('the next input tries again', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);
      await editor(window).pressSequentially(' und');
      // Still not saved: the last try failed.
      await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');
      await unprotectNoteFolder(libraryPath);

      await editor(window).pressSequentially(' noch mehr');

      // Well before the next try by itself, about 5 seconds after the failed one.
      await expect(saveStatus(window)).toHaveText('✓ Gespeichert', { timeout: 3000 });
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe(
        'Erste Fassung und mehr und noch mehr',
      );
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
    await app.close();
  });

  test('Strg/Cmd+S tries again at once', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);
      await unprotectNoteFolder(libraryPath);

      await window.keyboard.press('ControlOrMeta+s');

      await expect(saveStatus(window)).toHaveText('✓ Gespeichert', quickerThanTheSavingDelay);
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung und mehr');
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
    await app.close();
  });
});
