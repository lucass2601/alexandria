// Helpers for the end-to-end tests (Seam 2): the built app with a temporary app data folder and
// the system dialogs replaced in the main process.
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { writeEpub, type TestEpub } from '../test-support/epub';

const temporaryFolders: string[] = [];

/** A fresh, empty folder. Call {@link removeTemporaryFolders} after each test. */
export async function temporaryFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'alexandria-e2e-'));
  temporaryFolders.push(folder);
  return folder;
}

export async function removeTemporaryFolders(): Promise<void> {
  await Promise.all(
    temporaryFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
}

/** Starts the built app with its own app data folder, as if on a fresh machine. */
export function launchApp(appDataPath: string): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.'],
    env: { ...process.env, ALEXANDRIA_APP_DATA_DIR: appDataPath },
  });
}

/** Replaces the system open dialog in the main process: it answers with the given path. */
export async function answerOpenDialogWith(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, chosenPath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosenPath] });
  }, path);
}

/** Starts the app on a fresh machine and creates a new library there. */
export async function launchWithNewLibrary(
  appDataPath: string,
  libraryPath: string,
): Promise<{ app: ElectronApplication; window: Page }> {
  const app = await launchApp(appDataPath);
  await answerOpenDialogWith(app, libraryPath);
  const window = await app.firstWindow();
  await window.getByRole('button', { name: 'Neue Bibliothek anlegen' }).click();
  await expect(libraryHeading(window)).toBeVisible();
  return { app, window };
}

/** Adds a book through „Buch hinzufügen“, as the reader would, and waits until it is listed. */
export async function addBook(
  app: ElectronApplication,
  window: Page,
  book: TestEpub,
): Promise<void> {
  const bookFile = await writeEpub(await temporaryFolder(), 'buch.epub', book);
  await answerOpenDialogWith(app, bookFile);
  await window.getByRole('button', { name: 'Buch hinzufügen' }).click();
  await expect(window.getByRole('list', { name: 'Bücher' })).toContainText(book.title ?? '');
}

export function libraryHeading(window: Page) {
  return window.getByRole('heading', { name: 'Bibliothek', exact: true });
}

/**
 * The button in the library view that opens the book with this title. Its name starts with the
 * title (author and progress follow), unlike the book's menu button „Mehr zu „<Titel>““.
 */
export function bookInLibrary(window: Page, title: string) {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startsWithTitle = new RegExp(`^${escapedTitle}`);
  return window
    .getByRole('list', { name: 'Bücher' })
    .getByRole('button', { name: startsWithTitle });
}

export async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Runs a test step with an empty clipboard and gives the reader's clipboard back afterwards. */
export async function withEmptyClipboard(app: ElectronApplication, step: () => Promise<void>) {
  const before = await app.evaluate(({ clipboard }) => clipboard.readText());
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  try {
    await step();
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before);
  }
}

/**
 * Closes the window as the reader does with its close button, without waiting for it to go: the
 * app may still ask the reader first. {@link appGoneAfter} waits until the app is gone.
 */
export async function closeWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close();
  });
}

/**
 * Does the last step that lets the window close, and waits until the app is gone. On Windows and
 * Linux the app quits with its window. On macOS it stays without one, as apps do there: the
 * reader quits it.
 */
export async function appGoneAfter(
  app: ElectronApplication,
  window: Page,
  lastStep: () => Promise<void>,
): Promise<void> {
  const staysWithoutWindow = process.platform === 'darwin';
  const closed = staysWithoutWindow ? window.waitForEvent('close') : app.waitForEvent('close');
  await lastStep();
  await closed;
  if (staysWithoutWindow) await app.close();
}

/** Replaces opening links in the system's browser: the main process only records them. */
export async function recordLinksOpenedInBrowser(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { linksOpenedInBrowser: opened });
    shell.openExternal = (url) => {
      opened.push(url);
      return Promise.resolve();
    };
  });
}

/** The links opened in the system's browser since {@link recordLinksOpenedInBrowser}. */
export function linksOpenedInBrowser(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(
    () => (globalThis as unknown as { linksOpenedInBrowser: string[] }).linksOpenedInBrowser,
  );
}

/**
 * Takes the context menus of the system instead of showing them: Playwright cannot click them.
 * The menu shown last is kept in the main process for {@link contextMenuItems} and
 * {@link chooseInContextMenu}.
 */
export async function catchContextMenus(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (this: Electron.Menu) {
      Object.assign(globalThis, { shownContextMenu: this });
    };
  });
}

/** The labels of the context menu shown last; a separator is `—`. Empty while none was shown. */
export function contextMenuItems(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(
    () =>
      (globalThis as unknown as { shownContextMenu?: Electron.Menu }).shownContextMenu?.items.map(
        (item) => (item.type === 'separator' ? '—' : item.label),
      ) ?? [],
  );
}

/** Forgets the context menu shown last, so that the next one is known to be new. */
export async function forgetContextMenu(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    Object.assign(globalThis, { shownContextMenu: undefined });
  });
}

/** Chooses an item of the context menu shown last, as the reader would by clicking it. */
export async function chooseInContextMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate((_electron, chosen) => {
    const menu = (globalThis as unknown as { shownContextMenu?: Electron.Menu }).shownContextMenu;
    const item = menu?.items.find((candidate) => candidate.label === chosen);
    if (item === undefined) throw new Error(`No item in the context menu: ${chosen}`);
    // Typed as `Function` by Electron.
    (item.click as () => void)();
  }, label);
}

/** Replaces the system trash in the main process: items move into the given folder instead. */
export async function replaceTrashWith(
  app: ElectronApplication,
  trashFolder: string,
): Promise<void> {
  await app.evaluate(({ shell }, folder) => {
    const fs = process.getBuiltinModule('node:fs');
    const path = process.getBuiltinModule('node:path');
    shell.trashItem = (item) => {
      fs.renameSync(item, path.join(folder, path.basename(item)));
      return Promise.resolve();
    };
  }, trashFolder);
}

/** The menu item that shows a file in the system's file manager, named as the system names it. */
export const showInFileManager =
  process.platform === 'darwin' ? 'Im Finder zeigen' : 'Im Datei-Explorer zeigen';

/** Replaces showing files in the system's file manager: the main process only records them. */
export async function recordItemsShownInFileManager(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { itemsShownInFileManager: shown });
    shell.showItemInFolder = (path) => {
      shown.push(path);
    };
  });
}

/** The paths shown in the system's file manager since {@link recordItemsShownInFileManager}. */
export function itemsShownInFileManager(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(
    () => (globalThis as unknown as { itemsShownInFileManager: string[] }).itemsShownInFileManager,
  );
}
