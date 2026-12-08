import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { TestEpub } from '../test-support/epub';
import {
  addBook,
  bookInLibrary,
  catchContextMenus,
  chooseInContextMenu,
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

function railButton(window: Page) {
  return window.getByRole('button', { name: 'Inhaltsverzeichnis ein-/ausblenden' });
}

function noteTreeButton(window: Page) {
  return window.getByRole('button', { name: 'Notizbaum ein-/ausblenden' });
}

function tableOfContents(window: Page) {
  return window.getByRole('navigation', { name: 'Inhaltsverzeichnis' });
}

function noteTree(window: Page) {
  return window.getByRole('navigation', { name: 'Notizen' });
}

function entry(window: Page, name: string) {
  return noteTree(window).getByRole('button', { name, exact: true });
}

function editor(window: Page) {
  return window.getByRole('textbox', { name: 'Notiz', exact: true });
}

async function createNote(window: Page, name: string): Promise<void> {
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).fill(name);
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Enter');
  await expect(entry(window, name)).toBeVisible();
}

async function expectBothButtons(window: Page): Promise<void> {
  for (const [button, label] of [
    [railButton(window), 'Inhaltsverzeichnis ein-/ausblenden'],
    [noteTreeButton(window), 'Notizbaum ein-/ausblenden'],
  ] as const) {
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('title', label);
  }
}

test('the reader collapses rail and note tree in a wide window; book text and editor take their room, for every book and after a restart', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  await addBook(app, window, verwandlung);
  await addBook(app, window, zauberberg);
  await openBook(window, 'Die Verwandlung');
  await createNote(window, 'Gedanken');
  await expectBothButtons(window);
  await expect(railButton(window)).toHaveAttribute('aria-expanded', 'true');
  const bookTextWidth = await widthOf(bookText(window));
  const editorWidth = await widthOf(editor(window));

  await railButton(window).click();

  await expect(tableOfContents(window)).toBeHidden();
  await expect(window.getByRole('button', { name: '‹ Bibliothek' })).toBeHidden();
  await expect(railButton(window)).toHaveAttribute('aria-expanded', 'false');
  expect((await bookText(window).boundingBox())?.x).toBe(0);
  expect(await widthOf(bookText(window))).toBeCloseTo(bookTextWidth + 200, -1);

  await noteTreeButton(window).click();

  await expect(noteTree(window)).toBeHidden();
  await expect(noteTreeButton(window)).toHaveAttribute('aria-expanded', 'false');
  expect(await widthOf(editor(window))).toBeCloseTo(editorWidth + 150, -1);
  await expectBothButtons(window);

  // The divider still sets the width of the workspace.
  const workspaceWidth = await widthOf(workspace(window));
  await dragDivider(window, -100);
  expect(await widthOf(workspace(window))).toBeCloseTo(workspaceWidth + 100, -1);

  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await backToLibrary(window);
  await openBook(window, 'Der Zauberberg');
  await expect(tableOfContents(window)).toBeVisible();
  await expect(noteTree(window)).toBeHidden();

  await app.close();
  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await openBook(restartedWindow, 'Die Verwandlung');
  await expect(tableOfContents(restartedWindow)).toBeVisible();
  await expect(noteTree(restartedWindow)).toBeHidden();
  await expect(editor(restartedWindow)).toBeVisible();
  await restarted.close();
});

test('in a window narrower than 1000 px, rail and note tree are collapsed and lie over the text as drawers when the reader asks', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  await createNote(window, 'Gedanken');
  await createNote(window, 'Fragen');
  await expect(editor(window)).toBeVisible();
  // In the wide window, the reader collapsed the note tree.
  await noteTreeButton(window).click();
  await expect(noteTree(window)).toBeHidden();

  await resizeWindow(app, window, 999);

  await expect(tableOfContents(window)).toBeHidden();
  await expect(window.getByRole('progressbar', { name: 'Lesefortschritt' })).toBeHidden();
  await expect(noteTree(window)).toBeHidden();
  await expect(bookText(window)).toBeVisible();
  await expect(editor(window)).toBeVisible();
  await expectBothButtons(window);
  expect((await bookText(window).boundingBox())?.x).toBe(0);
  const workspaceWidth = await widthOf(workspace(window));

  // The rail lies over the book text and goes once the reader chose a chapter …
  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await expect(window.getByRole('button', { name: '‹ Bibliothek' })).toBeVisible();
  await expect(railButton(window)).toHaveAttribute('aria-expanded', 'true');
  expect((await bookText(window).boundingBox())?.x).toBe(0);
  await tableOfContents(window).getByRole('button', { name: 'Erstes Kapitel' }).click();
  await expect(tableOfContents(window)).toBeHidden();
  await expect(railButton(window)).toHaveAttribute('aria-expanded', 'false');
  // … pressed Escape …
  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(tableOfContents(window)).toBeHidden();
  // … or clicked beside it, also into the book text.
  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await window.locator('iframe').first().contentFrame().getByText('Als Gregor Samsa').click();
  await expect(tableOfContents(window)).toBeHidden();

  // The note tree lies over the editor; the reader can do there what they do in the tree.
  await noteTreeButton(window).click();
  await expect(noteTree(window)).toBeVisible();
  expect(await widthOf(workspace(window))).toBe(workspaceWidth);
  await createNote(window, 'Orte');
  await expect(noteTree(window)).toBeVisible();
  await window.getByRole('button', { name: 'Neuer Ordner' }).click();
  await window.getByRole('textbox', { name: 'Name des neuen Ordners' }).fill('Figuren');
  await window.getByRole('textbox', { name: 'Name des neuen Ordners' }).press('Enter');
  await expect(entry(window, 'Figuren')).toBeVisible();
  await catchContextMenus(app);
  await entry(window, 'Orte').click({ button: 'right' });
  await chooseInContextMenu(app, 'Umbenennen');
  // Escape in the field cancels the new name; the drawer stays.
  await window.getByRole('textbox', { name: 'Neuer Name für ‚Orte‘' }).press('Escape');
  await expect(window.getByRole('textbox', { name: 'Neuer Name für ‚Orte‘' })).toBeHidden();
  await expect(noteTree(window)).toBeVisible();
  await expect(noteTreeButton(window)).toHaveAttribute('aria-expanded', 'true');
  // Choosing a note closes it …
  await entry(window, 'Gedanken').click();
  await expect(noteTree(window)).toBeHidden();
  await expect(window.getByText('Gedanken.md', { exact: true })).toBeVisible();
  // … so do Escape …
  await noteTreeButton(window).click();
  await expect(noteTree(window)).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(noteTree(window)).toBeHidden();
  // … and a click beside it.
  await noteTreeButton(window).click();
  await expect(noteTree(window)).toBeVisible();
  // The drawer covers the left of the editor.
  const editorWidth = await widthOf(editor(window));
  await editor(window).click({ position: { x: editorWidth - 10, y: 10 } });
  await expect(noteTree(window)).toBeHidden();

  // What the reader opened in the narrow window is not kept, neither in the wide window …
  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await resizeWindow(app, window, 1000);
  await expect(tableOfContents(window)).toBeVisible();
  await expect(noteTree(window)).toBeHidden();
  await expect(divider(window)).toBeVisible();
  await resizeWindow(app, window, 999);
  await expect(tableOfContents(window)).toBeHidden();
  await noteTreeButton(window).click();
  await expect(noteTree(window)).toBeVisible();

  // … nor after a restart.
  await app.close();
  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await openBook(restartedWindow, 'Die Verwandlung');
  await expect(tableOfContents(restartedWindow)).toBeVisible();
  await expect(noteTree(restartedWindow)).toBeHidden();
  await restarted.close();
});

function backButton(window: Page) {
  return window.getByRole('button', { name: 'Zurück zur Bibliothek' });
}

/** The way back to the library: only one of the two buttons is there at a time. */
async function expectWayBack(window: Page, button: 'in the rail' | 'beside the toggle') {
  const inRail = window.getByRole('button', { name: '‹ Bibliothek' });
  if (button === 'in the rail') {
    await expect(inRail).toBeVisible();
    await expect(backButton(window)).toHaveCount(0);
  } else {
    await expect(backButton(window)).toBeVisible();
    await expect(backButton(window)).toHaveAttribute('title', 'Zurück zur Bibliothek');
    await expect(inRail).toBeHidden();
  }
}

test('with the rail out of sight, a back button beside its toggle leads to the library', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  await expectWayBack(window, 'in the rail');

  // Wide window: the rail collapsed.
  await railButton(window).click();
  await expectWayBack(window, 'beside the toggle');
  const toggle = await railButton(window).boundingBox();
  const back = await backButton(window).boundingBox();
  if (toggle === null || back === null) throw new Error('buttons not shown');
  expect(back.x).toBeGreaterThan(toggle.x + toggle.width - 1);
  expect(back.x).toBeLessThan(toggle.x + toggle.width + 10);
  expect(back.y).toBeCloseTo(toggle.y, 0);
  expect(back.height).toBeCloseTo(toggle.height, 0);
  await railButton(window).click();
  await expectWayBack(window, 'in the rail');

  // Narrow window: the drawer closed or open.
  await resizeWindow(app, window, 999);
  await expectWayBack(window, 'beside the toggle');
  await railButton(window).click();
  await expect(tableOfContents(window)).toBeVisible();
  await expectWayBack(window, 'in the rail');
  await window.keyboard.press('Escape');
  await expect(tableOfContents(window)).toBeHidden();
  await expectWayBack(window, 'beside the toggle');

  await backButton(window).click();

  await expect(bookInLibrary(window, 'Die Verwandlung')).toBeVisible();
  await app.close();
});
