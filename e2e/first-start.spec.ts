import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  answerOpenDialogWith,
  isFolder,
  launchApp,
  libraryHeading,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

test('first start: create a new library, then open it directly on the next start', async () => {
  const appDataPath = await temporaryFolder();
  const libraryPath = await temporaryFolder();

  const firstStart = await launchApp(appDataPath);
  await answerOpenDialogWith(firstStart, libraryPath);
  const window = await firstStart.firstWindow();

  await expect(window.getByRole('button', { name: 'Bestehende Bibliothek öffnen' })).toBeVisible();
  await window.getByRole('button', { name: 'Neue Bibliothek anlegen' }).click();

  await expect(libraryHeading(window)).toBeVisible();
  await expect(window.getByText('Noch keine Bücher in der Bibliothek.')).toBeVisible();
  expect(await isFolder(join(libraryPath, 'notes'))).toBe(true);
  expect(await isFolder(join(libraryPath, 'archive'))).toBe(true);
  expect(await isFolder(join(libraryPath, '.alexandria', 'books'))).toBe(true);
  await firstStart.close();

  const nextStart = await launchApp(appDataPath);
  const nextWindow = await nextStart.firstWindow();

  await expect(libraryHeading(nextWindow)).toBeVisible();
  await expect(nextWindow.getByRole('button', { name: 'Neue Bibliothek anlegen' })).toHaveCount(0);
  await nextStart.close();
});

test('unreachable library: the reader retries once the folder is back', async () => {
  const appDataPath = await temporaryFolder();
  const libraryPath = join(await temporaryFolder(), 'Bibliothek');

  const firstStart = await launchApp(appDataPath);
  await answerOpenDialogWith(firstStart, libraryPath);
  const firstWindow = await firstStart.firstWindow();
  await firstWindow.getByRole('button', { name: 'Neue Bibliothek anlegen' }).click();
  await expect(libraryHeading(firstWindow)).toBeVisible();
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

  await expect(libraryHeading(window)).toBeVisible();
  await app.close();
});
