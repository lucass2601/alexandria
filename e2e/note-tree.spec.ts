// The note tree like a file explorer: folders open and close and stay so, the entry clicked last is
// selected, a right-click opens the menu of the system, and entries are renamed in place.
import { chmod, readdir, stat } from 'node:fs/promises';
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
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

const entryMenu = [
  'Neue Notiz',
  'Neuer Ordner',
  '—',
  'Umbenennen',
  '—',
  'Im Datei-Explorer zeigen',
];
// Nothing to rename there: the free area stands for the note folder itself.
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
