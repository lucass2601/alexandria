import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { TestEpub } from '../test-support/epub';
import {
  addBook,
  bookInLibrary,
  launchApp,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

const verwandlung: TestEpub = {
  identifier: 'urn:isbn:9783150099001',
  title: 'Die Verwandlung',
  creators: ['Franz Kafka'],
  chapters: [{ title: 'Erstes Kapitel', paragraphs: ['Als Gregor Samsa eines Morgens …'] }],
};

const zauberberg: TestEpub = {
  identifier: 'urn:isbn:9783596294336',
  title: 'Der Zauberberg',
  creators: ['Thomas Mann'],
  chapters: [{ title: 'Vorsatz', paragraphs: ['Die Geschichte Hans Castorps …'] }],
};

function divider(window: Page) {
  return window.getByRole('separator', { name: 'Breite des Arbeitsbereichs' });
}

function workspace(window: Page) {
  return window.getByRole('region', { name: 'Arbeitsbereich' });
}

function bookText(window: Page) {
  return window.getByRole('region', { name: 'Buchtext' });
}

async function widthOf(element: ReturnType<Page['getByRole']>): Promise<number> {
  const box = await element.boundingBox();
  if (box === null) throw new Error('not shown');
  return box.width;
}

/** Drags the divider horizontally by the given distance; negative is to the left. */
async function dragDivider(window: Page, distance: number): Promise<void> {
  const box = await divider(window).boundingBox();
  if (box === null) throw new Error('divider not shown');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + distance / 2, y, { steps: 5 });
  await window.mouse.move(x + distance, y, { steps: 5 });
  await window.mouse.up();
}

async function openBook(window: Page, title: string): Promise<void> {
  await bookInLibrary(window, title).click();
  await expect(workspace(window)).toBeVisible();
}

async function backToLibrary(window: Page): Promise<void> {
  await window.getByRole('button', { name: '‹ Bibliothek' }).click();
  await expect(bookInLibrary(window, verwandlung.title ?? '')).toBeVisible();
}

/** Sets the size of the window's content, as the reader would by dragging its edge. */
async function resizeWindow(app: ElectronApplication, window: Page, width: number): Promise<void> {
  const browserWindow = await app.browserWindow(window);
  await browserWindow.evaluate((shown: Electron.BrowserWindow, contentWidth) => {
    shown.setContentSize(contentWidth, 760);
  }, width);
  await expect
    .poll(() => window.evaluate<number>('innerWidth'), { message: 'window width' })
    .toBe(width);
}

test('the reader drags the divider, and the workspace keeps its width for every book and after a restart', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  await addBook(app, window, verwandlung);
  await addBook(app, window, zauberberg);
  await openBook(window, 'Die Verwandlung');
  const usualWidth = await widthOf(workspace(window));

  await dragDivider(window, -100);

  const draggedWidth = await widthOf(workspace(window));
  expect(draggedWidth).toBeCloseTo(usualWidth + 100, -1);

  await backToLibrary(window);
  await openBook(window, 'Der Zauberberg');
  expect(await widthOf(workspace(window))).toBeCloseTo(draggedWidth, 0);

  await app.close();
  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await openBook(restartedWindow, 'Die Verwandlung');
  expect(await widthOf(workspace(restartedWindow))).toBeCloseTo(draggedWidth, 0);
  await restarted.close();
});

test('the divider leaves room for both the book text and the workspace', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);
  await resizeWindow(app, window, 1280);
  await openBook(window, 'Die Verwandlung');

  await dragDivider(window, -2000);
  expect(await widthOf(bookText(window))).toBeGreaterThanOrEqual(400);

  await dragDivider(window, 2000);
  expect(await widthOf(workspace(window))).toBeGreaterThanOrEqual(300);
  expect(await widthOf(workspace(window))).toBeLessThan(310);

  // The book text never shrinks away, also when the window gets narrower after dragging.
  await dragDivider(window, -2000);
  await resizeWindow(app, window, 1040);
  expect(await widthOf(bookText(window))).toBeGreaterThanOrEqual(400);
  await app.close();
});

test('in a window narrower than 1000 px, rail and note tree give way to book text and editor', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill('Gedanken');
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
  const editor = window.getByRole('textbox', { name: 'Notiz', exact: true });
  await expect(editor).toBeVisible();

  await resizeWindow(app, window, 999);

  await expect(window.getByRole('navigation', { name: 'Inhaltsverzeichnis' })).toBeHidden();
  await expect(window.getByRole('progressbar', { name: 'Lesefortschritt' })).toBeHidden();
  await expect(window.getByRole('navigation', { name: 'Notizen' })).toBeHidden();
  await expect(bookText(window)).toBeVisible();
  await expect(editor).toBeVisible();
  const bookTextBox = await bookText(window).boundingBox();
  expect(bookTextBox?.x).toBe(0);

  await resizeWindow(app, window, 1000);

  await expect(window.getByRole('navigation', { name: 'Inhaltsverzeichnis' })).toBeVisible();
  await expect(window.getByRole('navigation', { name: 'Notizen' })).toBeVisible();
  await expect(divider(window)).toBeVisible();
  await app.close();
});
