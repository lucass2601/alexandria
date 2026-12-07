// The note tree like a file explorer: folders open and close and stay so, the entry clicked last is
// selected, a right-click opens the menu of the system, entries are renamed in place and deleted
// into the system trash.
import { chmod, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import {
  editor,
  expectTextInEditor,
  lossWarning,
  noteFile,
  notePath,
  noteTree,
  openBook,
  putIntoNoteFolder,
  readBook,
  saveStatus,
} from './notes';
import {
  catchContextMenus,
  chooseInContextMenu,
  contextMenuItems,
  forgetContextMenu,
  itemsShownInFileManager,
  launchApp,
  recordItemsShownInFileManager,
  removeTemporaryFolders,
  replaceTrashWith,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

const entryMenu = [
  'Neue Notiz',
  'Neuer Ordner',
  '—',
  'Umbenennen',
  'Löschen',
  '—',
  'Im Datei-Explorer zeigen',
];
// Nothing to rename or delete there: the free area stands for the note folder itself.
const freeAreaMenu = ['Neue Notiz', 'Neuer Ordner', '—', 'Im Datei-Explorer zeigen'];

/** Reads the book with the folders `Figuren` (holding the note `Gregor`) and `Orte` in its tree. */
async function readBookWithFolders(appDataPath?: string) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(appDataPath ?? (await temporaryFolder()), libraryPath);
  await putIntoNoteFolder(libraryPath, 'Figuren/Gregor.md', '');
  await putIntoNoteFolder(libraryPath, 'Orte/Prag.md', '');
  await expect(entry(reading.window, 'Gregor')).toBeVisible();
  await expect(entry(reading.window, 'Prag')).toBeVisible();
  return { ...reading, libraryPath };
}

function entry(window: Page, name: string): Locator {
  return noteTree(window).getByRole('button', { name, exact: true });
}

/** The names of the entries the tree highlights as selected. */
function highlightedEntries(window: Page): Promise<string[]> {
  return noteTree(window).getByRole('button').evaluateAll(highlightedNamesOf);
}

/** Runs in the page; the e2e tests know no DOM types. */
function highlightedNamesOf(elements: unknown[]): string[] {
  interface Element {
    textContent: string | null;
    ownerDocument: {
      defaultView: { getComputedStyle: (element: Element) => { boxShadow: string } };
    };
  }
  return (elements as Element[])
    .filter(
      (element) => element.ownerDocument.defaultView.getComputedStyle(element).boxShadow !== 'none',
    )
    .map((element) => (element.textContent ?? '').replace(/[▸▾●]/g, '').trim());
}

/** Clicks the free area of the tree, below its entries and buttons. */
async function clickFreeArea(window: Page, button: 'left' | 'right' = 'left'): Promise<void> {
  const box = await noteTree(window).boundingBox();
  if (box === null) throw new Error('The note tree is not shown.');
  await noteTree(window).click({ button, position: { x: box.width / 2, y: box.height - 10 } });
}

async function nameNewEntry(window: Page, kind: 'note' | 'folder', name: string): Promise<void> {
  const field = window.getByRole('textbox', {
    name: kind === 'note' ? 'Name der neuen Notiz' : 'Name des neuen Ordners',
  });
  await field.fill(name);
  await field.press('Enter');
}

async function isFolderAt(path: string): Promise<boolean> {
  return (await stat(path)).isDirectory();
}

async function rightClickAndExpectMenu(app: ElectronApplication, clicked: Locator | Page) {
  await forgetContextMenu(app);
  if ('keyboard' in clicked) await clickFreeArea(clicked, 'right');
  else await clicked.click({ button: 'right' });
  await expect
    .poll(() => contextMenuItems(app))
    .toEqual('keyboard' in clicked ? freeAreaMenu : entryMenu);
}

test('a click opens and closes a folder, shown by ▸ and ▾', async () => {
  const { app, window } = await readBookWithFolders();
  const figuren = entry(window, 'Figuren');
  await expect(figuren).toHaveAttribute('aria-expanded', 'true');
  await expect(figuren).toContainText('▾');

  await figuren.click();

  await expect(figuren).toHaveAttribute('aria-expanded', 'false');
  await expect(figuren).toContainText('▸');
  await expect(entry(window, 'Gregor')).toBeHidden();
  await figuren.click();
  await expect(figuren).toContainText('▾');
  await expect(entry(window, 'Gregor')).toBeVisible();
  await app.close();
});

test('the entry clicked last is selected, and new entries go into its folder or else to the top', async () => {
  const { app, window, libraryPath } = await readBookWithFolders();

  await entry(window, 'Figuren').click();
  await expect.poll(() => highlightedEntries(window)).toEqual(['Figuren']);
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await nameNewEntry(window, 'note', 'Grete');
  await expect.poll(() => noteFile(libraryPath, 'Figuren', 'Grete.md')).toBe('');

  // A note clicked in another folder: new entries go into the folder of that note.
  await entry(window, 'Prag').click();
  await expect.poll(() => highlightedEntries(window)).toEqual(['Prag']);
  await expect(editor(window)).toBeVisible();
  await window.getByRole('button', { name: 'Neuer Ordner' }).click();
  await nameNewEntry(window, 'folder', 'Altstadt');
  await expect.poll(() => isFolderAt(notePath(libraryPath, 'Orte', 'Altstadt'))).toBe(true);
  await expect.poll(() => highlightedEntries(window)).toEqual(['Altstadt']);

  // Nothing selected after a click on the free area: new entries go to the top.
  await clickFreeArea(window);
  await expect.poll(() => highlightedEntries(window)).toEqual([]);
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await nameNewEntry(window, 'note', 'Übersicht');
  await expect.poll(() => noteFile(libraryPath, 'Übersicht.md')).toBe('');
  await app.close();
});

test('a right-click on a folder, a note or the free area shows the menu of the note tree, and new entries go where the reader right-clicked', async () => {
  const { app, window, libraryPath } = await readBookWithFolders();
  await catchContextMenus(app);

  await rightClickAndExpectMenu(app, entry(window, 'Figuren'));
  await chooseInContextMenu(app, 'Neue Notiz');
  await nameNewEntry(window, 'note', 'Grete');
  await expect.poll(() => noteFile(libraryPath, 'Figuren', 'Grete.md')).toBe('');

  await rightClickAndExpectMenu(app, entry(window, 'Prag'));
  await chooseInContextMenu(app, 'Neuer Ordner');
  await nameNewEntry(window, 'folder', 'Altstadt');
  await expect.poll(() => isFolderAt(notePath(libraryPath, 'Orte', 'Altstadt'))).toBe(true);

  // A folder selected before does not count: the free area stands for the top.
  await entry(window, 'Orte').click();
  await rightClickAndExpectMenu(app, window);
  await chooseInContextMenu(app, 'Neue Notiz');
  await nameNewEntry(window, 'note', 'Übersicht');
  await expect.poll(() => noteFile(libraryPath, 'Übersicht.md')).toBe('');
  await rightClickAndExpectMenu(app, window);
  await chooseInContextMenu(app, 'Neuer Ordner');
  await nameNewEntry(window, 'folder', 'Themen');
  await expect.poll(() => isFolderAt(notePath(libraryPath, 'Themen'))).toBe(true);
  expect((await readdir(notePath(libraryPath, 'Orte'))).sort()).toEqual(['Altstadt', 'Prag.md']);
  await app.close();
});

test('„Im Datei-Explorer zeigen“ shows the folder, the note, or from the free area the note folder itself', async () => {
  const { app, window, libraryPath } = await readBookWithFolders();
  await catchContextMenus(app);
  await recordItemsShownInFileManager(app);

  await rightClickAndExpectMenu(app, entry(window, 'Figuren'));
  await chooseInContextMenu(app, 'Im Datei-Explorer zeigen');
  await rightClickAndExpectMenu(app, entry(window, 'Gregor'));
  await chooseInContextMenu(app, 'Im Datei-Explorer zeigen');
  await rightClickAndExpectMenu(app, window);
  await chooseInContextMenu(app, 'Im Datei-Explorer zeigen');

  await expect
    .poll(() => itemsShownInFileManager(app))
    .toEqual([
      notePath(libraryPath, 'Figuren'),
      notePath(libraryPath, 'Figuren', 'Gregor.md'),
      notePath(libraryPath),
    ]);
  await app.close();
});

test('collapsed folders stay collapsed after a restart, except the folder of the open note, which opens whenever a note in it opens', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window, libraryPath } = await readBookWithFolders(appDataPath);
  await putIntoNoteFolder(libraryPath, 'Übersicht.md', 'Siehe [Prag](Orte/Prag.md)');
  await entry(window, 'Gregor').click();
  await expect(editor(window)).toBeVisible();
  await entry(window, 'Figuren').click();
  await entry(window, 'Orte').click();
  await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'false');
  await app.close();

  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await openBook(restartedWindow);

  await expect(entry(restartedWindow, 'Gregor')).toHaveAttribute('aria-current', 'true');
  await expect(entry(restartedWindow, 'Figuren')).toHaveAttribute('aria-expanded', 'true');
  await expect(entry(restartedWindow, 'Orte')).toHaveAttribute('aria-expanded', 'false');
  await expect(entry(restartedWindow, 'Prag')).toBeHidden();

  // Opening a note through a link opens its folder as well.
  await entry(restartedWindow, 'Übersicht').click();
  await editor(restartedWindow)
    .getByText('Prag', { exact: true })
    .click({ modifiers: ['ControlOrMeta'] });
  await expect(entry(restartedWindow, 'Prag')).toHaveAttribute('aria-current', 'true');
  await expect(entry(restartedWindow, 'Orte')).toHaveAttribute('aria-expanded', 'true');
  await restarted.close();
});

/** The field in which the reader renames the entry of that name. */
function renameField(window: Page, name: string): Locator {
  return window.getByRole('textbox', { name: `Neuer Name für ‚${name}‘` });
}

/** Renames an entry through its menu: right-click, „Umbenennen“, a new name, Enter. */
async function renameThroughMenu(
  app: ElectronApplication,
  window: Page,
  name: string,
  newName: string,
): Promise<void> {
  await rightClickAndExpectMenu(app, entry(window, name));
  await chooseInContextMenu(app, 'Umbenennen');
  await renameField(window, name).fill(newName);
  await renameField(window, name).press('Enter');
}

/** The part of the text in a field that is selected. */
function selectedText(field: Locator): Promise<string> {
  return field.evaluate(selectedTextOf);
}

/** Runs in the page; the e2e tests know no DOM types. */
function selectedTextOf(element: unknown): string {
  const { value, selectionStart, selectionEnd } = element as {
    value: string;
    selectionStart: number;
    selectionEnd: number;
  };
  return value.slice(selectionStart, selectionEnd);
}

test.describe('renaming', () => {
  test('an entry is renamed through the menu or with F2, in a field with its name selected: Enter and a click elsewhere confirm, Escape cancels', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await catchContextMenus(app);

    // Through the menu: the name shows without `.md`, and typing `.md` does not double it.
    await rightClickAndExpectMenu(app, entry(window, 'Gregor'));
    await chooseInContextMenu(app, 'Umbenennen');
    const gregor = renameField(window, 'Gregor');
    await expect(gregor).toBeFocused();
    await expect(gregor).toHaveValue('Gregor');
    expect(await selectedText(gregor)).toBe('Gregor');
    await gregor.pressSequentially('Grete.md');
    await gregor.press('Enter');
    await expect(entry(window, 'Grete')).toBeVisible();
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['Grete.md']);

    // With F2 on the selected folder, which is collapsed and stays so; Escape changes nothing.
    await entry(window, 'Orte').click();
    await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'false');
    await entry(window, 'Orte').press('F2');
    await renameField(window, 'Orte').pressSequentially('Städte');
    await renameField(window, 'Orte').press('Escape');
    await expect(entry(window, 'Orte')).toBeVisible();
    await entry(window, 'Orte').press('F2');
    await renameField(window, 'Orte').pressSequentially('Städte');
    await clickFreeArea(window);
    await expect(entry(window, 'Städte')).toHaveAttribute('aria-expanded', 'false');
    expect(await readdir(notePath(libraryPath, 'Städte'))).toEqual(['Prag.md']);

    // Only the letter case.
    await entry(window, 'Grete').click();
    await entry(window, 'Grete').press('F2');
    await renameField(window, 'Grete').fill('grete');
    await renameField(window, 'Grete').press('Enter');
    await expect(entry(window, 'grete')).toBeVisible();
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['grete.md']);
    await app.close();
  });

  test('a name taken in the same folder, also in another letter case, or one Windows forbids is refused while typing, when renaming and when creating; nothing is overwritten', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await putIntoNoteFolder(libraryPath, 'Figuren/Grete.md', 'Schwester');
    await expect(entry(window, 'Grete')).toBeVisible();
    const notice = noteTree(window).getByRole('alert');

    await entry(window, 'Gregor').click();
    await entry(window, 'Gregor').press('F2');
    const field = renameField(window, 'Gregor');
    await field.fill('grete');
    await expect(notice).toHaveText('Dort gibt es schon ‚grete‘');
    await field.press('Enter');
    await expect(field).toBeVisible();
    await field.fill('Akte: Gregor');
    await expect(notice).toHaveText(
      'Ein Name darf keines dieser Zeichen enthalten: / \\ : * ? " < > |',
    );
    await field.fill('.Gregor');
    await expect(notice).toHaveText('Ein Name darf nicht mit einem Punkt beginnen.');
    await field.fill('CON');
    await expect(notice).toHaveText('‚CON‘ ist unter Windows ein reservierter Name.');
    await field.fill('');
    await expect(notice).toHaveText('Bitte gib einen Namen ein.');
    // A click elsewhere cancels a name that cannot be given.
    await field.fill('grete');
    await clickFreeArea(window);
    await expect(field).toBeHidden();
    expect((await readdir(notePath(libraryPath, 'Figuren'))).sort()).toEqual([
      'Gregor.md',
      'Grete.md',
    ]);
    expect(await noteFile(libraryPath, 'Figuren', 'Grete.md')).toBe('Schwester');

    // Creating follows the same rules.
    await entry(window, 'Gregor').click();
    await window.getByRole('button', { name: 'Neue Notiz' }).click();
    const newNote = window.getByRole('textbox', { name: 'Name der neuen Notiz' });
    await newNote.fill('GREGOR');
    await expect(notice).toHaveText('Dort gibt es schon ‚GREGOR‘');
    await newNote.fill('Gregor.');
    await expect(notice).toHaveText('Ein Name darf nicht auf einen Punkt enden.');
    await newNote.press('Escape');
    expect((await readdir(notePath(libraryPath, 'Figuren'))).sort()).toEqual([
      'Gregor.md',
      'Grete.md',
    ]);
    await app.close();
  });

  test('the open note stays open with its input when it or its folder is renamed, and opens under its new name after a restart', async () => {
    const appDataPath = await temporaryFolder();
    const { app, window, libraryPath } = await readBookWithFolders(appDataPath);
    await catchContextMenus(app);
    await entry(window, 'Gregor').click();
    await editor(window).fill('Handlungsreisender');

    // Right away, while the input is not saved yet.
    await entry(window, 'Gregor').press('F2');
    await renameField(window, 'Gregor').fill('Samsa');
    await renameField(window, 'Gregor').press('Enter');
    await expect(entry(window, 'Samsa')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(window, 'Handlungsreisender');
    await expect
      .poll(() => noteFile(libraryPath, 'Figuren', 'Samsa.md'))
      .toBe('Handlungsreisender');

    await renameThroughMenu(app, window, 'Figuren', 'Personen');
    await expect(entry(window, 'Samsa')).toHaveAttribute('aria-current', 'true');
    await expect(window.getByText('Noch keine Notiz')).toBeHidden();
    await editor(window).press('End');
    await editor(window).pressSequentially(' Samsa');
    await expect
      .poll(() => noteFile(libraryPath, 'Personen', 'Samsa.md'))
      .toBe('Handlungsreisender Samsa');
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
    await app.close();

    const restarted = await launchApp(appDataPath);
    const restartedWindow = await restarted.firstWindow();
    await openBook(restartedWindow);
    await expect(entry(restartedWindow, 'Samsa')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(restartedWindow, 'Handlungsreisender Samsa');
    await restarted.close();
  });

  test('when saving the open note failed, renaming its folder warns first: „Abbrechen“ keeps the name, „Trotzdem umbenennen“ renames and keeps the input', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await catchContextMenus(app);
    await entry(window, 'Gregor').click();
    await editor(window).fill('Handlungsreisender');
    await expect
      .poll(() => noteFile(libraryPath, 'Figuren', 'Gregor.md'))
      .toBe('Handlungsreisender');
    // Only the folder of the note is read-only: the note folder lets it be renamed.
    await chmod(notePath(libraryPath, 'Figuren'), 0o555);
    await editor(window).press('End');
    await editor(window).pressSequentially(' und mehr');
    await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');

    await renameThroughMenu(app, window, 'Figuren', 'Personen');
    await expect(lossWarning(window)).toBeVisible();
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(lossWarning(window)).toBeHidden();
    await expect(entry(window, 'Figuren')).toBeVisible();
    expect(await stat(notePath(libraryPath, 'Figuren', 'Gregor.md'))).toBeTruthy();

    await renameThroughMenu(app, window, 'Figuren', 'Personen');
    await lossWarning(window).getByRole('button', { name: 'Trotzdem umbenennen' }).click();
    await expect(entry(window, 'Personen')).toBeVisible();
    await expect(entry(window, 'Gregor')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(window, 'Handlungsreisender und mehr');
    // Saving works again: the input is saved under the new name.
    await chmod(notePath(libraryPath, 'Personen'), 0o755);
    await expect
      .poll(() => noteFile(libraryPath, 'Personen', 'Gregor.md'), { timeout: 10_000 })
      .toBe('Handlungsreisender und mehr');
    await app.close();
  });
});

test.describe('deleting', () => {
  /** The question whether an entry goes to the trash. */
  function trashQuestion(window: Page, question: string): Locator {
    return window.getByRole('dialog', { name: question });
  }

  /** Reads the book with folders, and the system trash replaced by a folder of the test. */
  async function readBookWithFoldersAndTrash(appDataPath?: string) {
    const reading = await readBookWithFolders(appDataPath);
    const trashFolder = await temporaryFolder();
    await replaceTrashWith(reading.app, trashFolder);
    await catchContextMenus(reading.app);
    return { ...reading, trashFolder };
  }

  test('a note goes to the trash through the menu, after asking; „Abbrechen“ deletes nothing', async () => {
    const { app, window, libraryPath, trashFolder } = await readBookWithFoldersAndTrash();
    const question = trashQuestion(window, '‚Gregor‘ in den Papierkorb legen?');

    await rightClickAndExpectMenu(app, entry(window, 'Gregor'));
    await chooseInContextMenu(app, 'Löschen');
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(question).toBeHidden();
    await expect(entry(window, 'Gregor')).toBeVisible();
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['Gregor.md']);
    expect(await readdir(trashFolder)).toEqual([]);

    await rightClickAndExpectMenu(app, entry(window, 'Gregor'));
    await chooseInContextMenu(app, 'Löschen');
    await question.getByRole('button', { name: 'In den Papierkorb' }).click();

    await expect(entry(window, 'Gregor')).toBeHidden();
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual([]);
    expect(await readdir(trashFolder)).toEqual(['Gregor.md']);
    await app.close();
  });

  test('a folder goes to the trash with Entf with everything in it, and the question counts all its files but hidden ones', async () => {
    const { window, app, libraryPath, trashFolder } = await readBookWithFoldersAndTrash();
    await putIntoNoteFolder(libraryPath, 'Orte/karte.png', 'Bild');
    await putIntoNoteFolder(libraryPath, 'Orte/Wien/Stephansdom.md', '');
    await putIntoNoteFolder(libraryPath, 'Orte/.DS_Store', '');
    await expect(entry(window, 'Stephansdom')).toBeVisible();
    const question = trashQuestion(window, 'Ordner ‚Orte‘ mit 3 Dateien in den Papierkorb legen?');

    // Selected by a click, which also collapses it.
    await entry(window, 'Orte').click();
    await entry(window, 'Orte').press('Delete');
    await expect(question).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(question).toBeHidden();
    await expect(entry(window, 'Orte')).toBeVisible();

    await entry(window, 'Orte').press('Delete');
    // „In den Papierkorb“ has the focus: Enter confirms, as in a file explorer.
    await expect(question.getByRole('button', { name: 'In den Papierkorb' })).toBeFocused();
    await window.keyboard.press('Enter');

    await expect(entry(window, 'Orte')).toBeHidden();
    expect(await readdir(trashFolder)).toEqual(['Orte']);
    expect((await readdir(join(trashFolder, 'Orte'))).sort()).toEqual([
      '.DS_Store',
      'Prag.md',
      'Wien',
      'karte.png',
    ]);

    // An empty folder says so.
    await putIntoNoteFolder(libraryPath, 'Leer/.gitkeep', '');
    await expect(entry(window, 'Leer')).toBeVisible();
    await entry(window, 'Leer').click();
    await entry(window, 'Leer').press('Delete');
    await expect(
      trashQuestion(window, 'Leeren Ordner ‚Leer‘ in den Papierkorb legen?'),
    ).toBeVisible();
    await app.close();
  });

  test('when the open note goes to the trash, also with its folder, its input is saved first, the editor shows the notice, and the book opens without it next time', async () => {
    const appDataPath = await temporaryFolder();
    const { app, window, trashFolder } = await readBookWithFoldersAndTrash(appDataPath);

    await entry(window, 'Prag').click();
    await entry(window, 'Prag').press('Delete');
    await trashQuestion(window, '‚Prag‘ in den Papierkorb legen?')
      .getByRole('button', { name: 'In den Papierkorb' })
      .click();
    await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();

    await entry(window, 'Gregor').click();
    // Right away, while the input is not saved yet.
    await editor(window).fill('Handlungsreisender');
    await rightClickAndExpectMenu(app, entry(window, 'Figuren'));
    await chooseInContextMenu(app, 'Löschen');
    await trashQuestion(window, 'Ordner ‚Figuren‘ mit 1 Datei in den Papierkorb legen?')
      .getByRole('button', { name: 'In den Papierkorb' })
      .click();

    await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();
    await expect(editor(window)).toBeHidden();
    expect(await noteFileIn(trashFolder, 'Figuren', 'Gregor.md')).toBe('Handlungsreisender');
    await app.close();

    const restarted = await launchApp(appDataPath);
    const restartedWindow = await restarted.firstWindow();
    await openBook(restartedWindow);
    await expect(restartedWindow.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();
    await expect(entry(restartedWindow, 'Orte')).toBeVisible();
    await restarted.close();
  });

  test('when saving the open note failed, deleting it warns first: „Abbrechen“ keeps it, „Trotzdem löschen“ goes on to the question', async () => {
    const { app, window, libraryPath, trashFolder } = await readBookWithFoldersAndTrash();
    await entry(window, 'Gregor').click();
    await editor(window).fill('Handlungsreisender');
    await expect
      .poll(() => noteFile(libraryPath, 'Figuren', 'Gregor.md'))
      .toBe('Handlungsreisender');
    await chmod(notePath(libraryPath, 'Figuren'), 0o555);
    await editor(window).press('End');
    await editor(window).pressSequentially(' und mehr');
    await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');
    const question = trashQuestion(window, '‚Gregor‘ in den Papierkorb legen?');

    await entry(window, 'Gregor').press('Delete');
    await expect(lossWarning(window)).toBeVisible();
    await expect(question).toBeHidden();
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(lossWarning(window)).toBeHidden();
    await expect(question).toBeHidden();
    await expectTextInEditor(window, 'Handlungsreisender und mehr');

    await entry(window, 'Gregor').press('Delete');
    // The trash could not take a note out of a read-only folder either.
    await chmod(notePath(libraryPath, 'Figuren'), 0o755);
    await lossWarning(window).getByRole('button', { name: 'Trotzdem löschen' }).click();
    await question.getByRole('button', { name: 'In den Papierkorb' }).click();

    await expect(window.getByText('Noch keine Notiz – lege links eine an')).toBeVisible();
    expect(await readdir(trashFolder)).toEqual(['Gregor.md']);
    await app.close();
  });
});

/** The content of a file that went to the test's trash. */
function noteFileIn(trashFolder: string, ...names: string[]): Promise<string> {
  return readFile(join(trashFolder, ...names), 'utf8');
}

test.describe('moving', () => {
  /** The list item of a folder: the folder with everything in it, highlighted as a drag target. */
  function folderItem(window: Page, name: string): Locator {
    // The innermost item with the folder's button: the items of the folders it lies in have it too.
    return noteTree(window)
      .getByRole('listitem')
      .filter({ has: window.getByRole('button', { name, exact: true }) })
      .last();
  }

  /** The entry of that name in a folder of the tree. */
  function entryIn(window: Page, folder: string, name: string): Locator {
    return folderItem(window, folder).getByRole('button', { name, exact: true });
  }

  /** The background of an element; the tree highlights the target of a drag with it. */
  function backgroundOf(element: Locator): Promise<string> {
    return element.evaluate(backgroundColorOf);
  }

  /** Runs in the page; the e2e tests know no DOM types. */
  function backgroundColorOf(element: unknown): string {
    interface Element {
      ownerDocument: {
        defaultView: { getComputedStyle: (element: Element) => { backgroundColor: string } };
      };
    }
    const shown = element as Element;
    return shown.ownerDocument.defaultView.getComputedStyle(shown).backgroundColor;
  }

  /** Where in an element the pointer holds a dragged entry. */
  interface Position {
    x: number;
    y: number;
  }

  /** Starts dragging an entry and holds it over an element, by default near its left edge. */
  async function dragOver(
    window: Page,
    dragged: Locator,
    over: Locator,
    position: Position = { x: 20, y: 5 },
  ): Promise<void> {
    await dragged.hover();
    await window.mouse.down();
    // Two moves: the first starts the drag, the second reaches the target.
    await over.hover({ position });
    await over.hover({ position: { x: position.x + 2, y: position.y + 1 } });
  }

  /** Drags an entry onto an element and drops it there. */
  async function drag(window: Page, dragged: Locator, onto: Locator): Promise<void> {
    await dragOver(window, dragged, onto);
    await window.mouse.up();
  }

  /** The free area of the tree, below its entries and buttons. */
  async function freeArea(window: Page): Promise<Position> {
    const box = await noteTree(window).boundingBox();
    if (box === null) throw new Error('The note tree is not shown.');
    return { x: box.width / 2, y: box.height - 12 };
  }

  test('a note is dragged into another folder, which is highlighted and opens after a moment when collapsed', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await entry(window, 'Orte').click();
    await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'false');
    const notHighlighted = await backgroundOf(folderItem(window, 'Orte'));

    await dragOver(window, entry(window, 'Gregor'), entry(window, 'Orte'));
    await expect.poll(() => backgroundOf(folderItem(window, 'Orte'))).not.toBe(notHighlighted);
    await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'true');
    await window.mouse.up();

    await expect(entryIn(window, 'Orte', 'Gregor')).toBeVisible();
    expect((await readdir(notePath(libraryPath, 'Orte'))).sort()).toEqual(['Gregor.md', 'Prag.md']);
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual([]);
    expect(await backgroundOf(folderItem(window, 'Orte'))).toBe(notHighlighted);
    await app.close();
  });

  test('a folder is dragged to the top with everything in it and stays collapsed; to where it lies, into itself and from outside nothing moves', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await putIntoNoteFolder(libraryPath, 'Orte/Böhmen/Karlsbad.md', 'Kurort');
    await putIntoNoteFolder(libraryPath, 'Orte/Böhmen/karlsbad.jpg', 'Bild');
    await entry(window, 'Böhmen').click();
    await expect(entry(window, 'Böhmen')).toHaveAttribute('aria-expanded', 'false');
    const notHighlighted = await backgroundOf(folderItem(window, 'Orte'));

    // Into the folder it lies in, and a folder into itself or its subfolder: nothing is highlighted.
    const refused = [
      ['Prag', 'Orte'],
      ['Orte', 'Prag'],
      ['Orte', 'Böhmen'],
    ] as const;
    for (const [dragged, onto] of refused) {
      await dragOver(window, entry(window, dragged), entry(window, onto));
      // Longer than a collapsed folder takes to open.
      await window.waitForTimeout(700);
      expect(await backgroundOf(folderItem(window, 'Orte'))).toBe(notHighlighted);
      expect(await backgroundOf(folderItem(window, 'Böhmen'))).toBe(notHighlighted);
      await window.mouse.up();
    }
    await expect(entry(window, 'Böhmen')).toHaveAttribute('aria-expanded', 'false');

    // A file from the file explorer of the system is not taken.
    const fromOutside = await window.evaluateHandle(dataTransferWithFile);
    await entry(window, 'Figuren').dispatchEvent('dragover', { dataTransfer: fromOutside });
    await entry(window, 'Figuren').dispatchEvent('drop', { dataTransfer: fromOutside });

    const normalTree = await backgroundOf(noteTree(window));
    await dragOver(window, entry(window, 'Böhmen'), noteTree(window), await freeArea(window));
    await expect.poll(() => backgroundOf(noteTree(window))).not.toBe(normalTree);
    await window.mouse.up();

    await expect(entryIn(window, 'Orte', 'Böhmen')).toBeHidden();
    await expect(entry(window, 'Böhmen')).toHaveAttribute('aria-expanded', 'false');
    expect((await readdir(notePath(libraryPath, 'Böhmen'))).sort()).toEqual([
      'Karlsbad.md',
      'karlsbad.jpg',
    ]);
    expect(await noteFile(libraryPath, 'Böhmen', 'Karlsbad.md')).toBe('Kurort');
    expect(await readdir(notePath(libraryPath, 'Orte'))).toEqual(['Prag.md']);
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['Gregor.md']);
    await app.close();
  });

  test('a name taken in the folder, also in another letter case, moves nothing and tells the reader', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await putIntoNoteFolder(libraryPath, 'Orte/GREGOR.md', 'Ein anderer');
    await expect(entry(window, 'GREGOR')).toBeVisible();

    await drag(window, entry(window, 'Gregor'), entry(window, 'Orte'));

    await expect(noteTree(window).getByRole('status')).toHaveText('Dort gibt es schon ‚Gregor‘');
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['Gregor.md']);
    expect((await readdir(notePath(libraryPath, 'Orte'))).sort()).toEqual(['GREGOR.md', 'Prag.md']);
    expect(await noteFile(libraryPath, 'Orte', 'GREGOR.md')).toBe('Ein anderer');
    await app.close();
  });

  test('the open note stays open with its input when it or its folder is moved, and opens at its new place after a restart', async () => {
    const appDataPath = await temporaryFolder();
    const { app, window, libraryPath } = await readBookWithFolders(appDataPath);
    await entry(window, 'Gregor').click();
    await editor(window).fill('Handlungsreisender');

    // Right away, while the input is not saved yet.
    await drag(window, entry(window, 'Gregor'), entry(window, 'Orte'));
    await expect(entryIn(window, 'Orte', 'Gregor')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(window, 'Handlungsreisender');
    await expect.poll(() => noteFile(libraryPath, 'Orte', 'Gregor.md')).toBe('Handlungsreisender');

    await entry(window, 'Orte').click();
    await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'false');
    await drag(window, entry(window, 'Orte'), entry(window, 'Figuren'));
    await expect(entryIn(window, 'Figuren', 'Orte')).toBeVisible();
    // A collapsed folder stays collapsed, also with the open note in it.
    await expect(entry(window, 'Orte')).toHaveAttribute('aria-expanded', 'false');
    await expect(window.getByText('Noch keine Notiz')).toBeHidden();
    await editor(window).press('End');
    await editor(window).pressSequentially(' Samsa');
    await expect
      .poll(() => noteFile(libraryPath, 'Figuren', 'Orte', 'Gregor.md'))
      .toBe('Handlungsreisender Samsa');
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
    await app.close();

    const restarted = await launchApp(appDataPath);
    const restartedWindow = await restarted.firstWindow();
    await openBook(restartedWindow);
    await expect(entry(restartedWindow, 'Gregor')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(restartedWindow, 'Handlungsreisender Samsa');
    await restarted.close();
  });

  test('when saving the open note failed, moving it warns first: „Abbrechen“ keeps it where it is, „Trotzdem verschieben“ moves it and keeps the input', async () => {
    const { app, window, libraryPath } = await readBookWithFolders();
    await entry(window, 'Gregor').click();
    await editor(window).fill('Handlungsreisender');
    await expect
      .poll(() => noteFile(libraryPath, 'Figuren', 'Gregor.md'))
      .toBe('Handlungsreisender');
    await chmod(notePath(libraryPath, 'Figuren'), 0o555);
    await editor(window).press('End');
    await editor(window).pressSequentially(' und mehr');
    await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');

    await drag(window, entry(window, 'Gregor'), entry(window, 'Orte'));
    await expect(lossWarning(window)).toBeVisible();
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(lossWarning(window)).toBeHidden();
    await expect(entryIn(window, 'Figuren', 'Gregor')).toBeVisible();
    expect(await readdir(notePath(libraryPath, 'Figuren'))).toEqual(['Gregor.md']);
    await expectTextInEditor(window, 'Handlungsreisender und mehr');

    await drag(window, entry(window, 'Gregor'), entry(window, 'Orte'));
    await expect(lossWarning(window)).toBeVisible();
    // A note cannot be moved out of a read-only folder either.
    await chmod(notePath(libraryPath, 'Figuren'), 0o755);
    await lossWarning(window).getByRole('button', { name: 'Trotzdem verschieben' }).click();
    await expect(entryIn(window, 'Orte', 'Gregor')).toHaveAttribute('aria-current', 'true');
    await expectTextInEditor(window, 'Handlungsreisender und mehr');
    // Saving works again: the input is saved at the new place.
    await expect
      .poll(() => noteFile(libraryPath, 'Orte', 'Gregor.md'), { timeout: 10_000 })
      .toBe('Handlungsreisender und mehr');
    await app.close();
  });
});

/**
 * A drag of a file from the file explorer of the system, made in the page. A string: the e2e tests
 * know no DOM types.
 */
const dataTransferWithFile = `(() => {
  const transfer = new DataTransfer();
  transfer.items.add(new File(['Von außen'], 'Fremd.md'));
  return transfer;
})()`;
