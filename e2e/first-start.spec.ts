import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

const temporaryFolders: string[] = [];

async function temporaryFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'alexandria-e2e-'));
  temporaryFolders.push(folder);
  return folder;
}

test.afterEach(async () => {
  await Promise.all(
    temporaryFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

/** Starts the built app with its own app data folder, as if on a fresh machine. */
function launchApp(appDataPath: string): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.'],
    env: { ...process.env, ALEXANDRIA_APP_DATA_DIR: appDataPath },
  });
}

/** Replaces the system folder dialog in the main process: it answers with the given folder. */
async function answerFolderDialogWith(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, chosenFolder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosenFolder] });
  }, folder);
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

test('first start: create a new library, then open it directly on the next start', async () => {
  const appDataPath = await temporaryFolder();
  const libraryPath = await temporaryFolder();

  const firstStart = await launchApp(appDataPath);
  await answerFolderDialogWith(firstStart, libraryPath);
  const window = await firstStart.firstWindow();

  await expect(window.getByRole('button', { name: 'Bestehende Bibliothek öffnen' })).toBeVisible();
  await window.getByRole('button', { name: 'Neue Bibliothek anlegen' }).click();

  await expect(window.getByRole('heading', { name: 'Bibliothek', exact: true })).toBeVisible();
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  expect(await isFolder(join(libraryPath, 'notes'))).toBe(true);
  expect(await isFolder(join(libraryPath, 'archive'))).toBe(true);
  expect(await isFolder(join(libraryPath, '.alexandria', 'books'))).toBe(true);
  await firstStart.close();

  const nextStart = await launchApp(appDataPath);
  const nextWindow = await nextStart.firstWindow();

  await expect(nextWindow.getByRole('heading', { name: 'Bibliothek', exact: true })).toBeVisible();
  await expect(nextWindow.getByRole('button', { name: 'Neue Bibliothek anlegen' })).toHaveCount(0);
  await nextStart.close();
});

test('unreachable library: the reader retries once the folder is back', async () => {
  const appDataPath = await temporaryFolder();
  const libraryPath = join(await temporaryFolder(), 'Bibliothek');

  const firstStart = await launchApp(appDataPath);
  await answerFolderDialogWith(firstStart, libraryPath);
  const firstWindow = await firstStart.firstWindow();
  await firstWindow.getByRole('button', { name: 'Neue Bibliothek anlegen' }).click();
  await expect(firstWindow.getByRole('heading', { name: 'Bibliothek', exact: true })).toBeVisible();
  await firstStart.close();
  await rm(libraryPath, { recursive: true });

  const app = await launchApp(appDataPath);
  const window = await app.firstWindow();

  await expect(
    window.getByRole('heading', { name: `Bibliothek nicht gefunden: ${libraryPath}` }),
  ).toBeVisible();
  await expect(window.getByRole('button', { name: 'Andere Bibliothek wählen' })).toBeVisible();
  await window.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(
    window.getByRole('heading', { name: `Bibliothek nicht gefunden: ${libraryPath}` }),
  ).toBeVisible();
  expect(await isFolder(libraryPath)).toBe(false);

  await mkdir(join(libraryPath, '.alexandria', 'books'), { recursive: true });
  await window.getByRole('button', { name: 'Erneut versuchen' }).click();

  await expect(window.getByRole('heading', { name: 'Bibliothek', exact: true })).toBeVisible();
  await app.close();
});
