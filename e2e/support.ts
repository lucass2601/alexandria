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
 * app may still ask the reader first. `app.waitForEvent('close')` waits until the app is gone.
 */
export async function closeWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close();
  });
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
