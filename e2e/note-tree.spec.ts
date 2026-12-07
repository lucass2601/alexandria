// The note tree like a file explorer: folders open and close and stay so, the entry clicked last is
// selected, and a right-click opens the menu of the system.
import { readdir, stat } from 'node:fs/promises';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import {
  editor,
  noteFile,
  notePath,
  noteTree,
  openBook,
  putIntoNoteFolder,
  readBook,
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

const noteTreeMenu = ['Neue Notiz', 'Neuer Ordner', '—', 'Im Datei-Explorer zeigen'];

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
  await expect.poll(() => contextMenuItems(app)).toEqual(noteTreeMenu);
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
