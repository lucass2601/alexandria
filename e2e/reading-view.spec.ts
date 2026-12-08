import { expect, test, type Page } from '@playwright/test';
import type { TestChapter, TestEpub } from '../test-support/epub';
import {
  addBook,
  bookInLibrary,
  launchApp,
  launchWithNewLibrary,
  libraryHeading,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/** A chapter long enough that the next one starts well below the visible area. */
function longChapter(title: string): TestChapter {
  return {
    title,
    paragraphs: Array.from(
      { length: 40 },
      (_, index) => `${title}, Absatz ${String(index + 1)}: Es war einmal ein langer Text.`,
    ),
  };
}

const verwandlung: TestEpub = {
  identifier: 'urn:isbn:9783150099001',
  title: 'Die Verwandlung',
  creators: ['Franz Kafka'],
  chapters: [
    longChapter('Erstes Kapitel'),
    longChapter('Zweites Kapitel'),
    longChapter('Drittes Kapitel'),
  ],
};

async function openBook(window: Page, title: string): Promise<void> {
  await bookInLibrary(window, title).click();
}

function tableOfContents(window: Page) {
  return window.getByRole('navigation', { name: 'Inhaltsverzeichnis' });
}

function readingProgress(window: Page) {
  return window.getByRole('progressbar', { name: 'Lesefortschritt' });
}

/** The heading of a chapter in the book text; `position` counts the book's files from 0. */
function chapterHeading(window: Page, position: number, title: string) {
  return window
    .locator('iframe')
    .nth(position)
    .contentFrame()
    .getByRole('heading', { name: title });
}

/** The reading progress in the rail, also while the rail is collapsed. */
async function shownPercent(window: Page): Promise<number> {
  const progress = window.getByRole('progressbar', {
    name: 'Lesefortschritt',
    includeHidden: true,
  });
  return Number(await progress.getAttribute('aria-valuenow'));
}

/** Scrolls the book text by the given number of pixels, as the mouse wheel would. */
async function scrollBookText(window: Page, pixels: number): Promise<void> {
  await window.getByRole('region', { name: 'Buchtext' }).hover();
  await window.mouse.wheel(0, pixels);
}

test('open a book: the reading view shows its text with title, author, table of contents and reading progress', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);

  await openBook(window, 'Die Verwandlung');

  await expect(window.getByRole('button', { name: '‹ Bibliothek' })).toBeVisible();
  await expect(window.getByRole('heading', { name: 'Die Verwandlung' })).toBeVisible();
  await expect(window.getByText('Franz Kafka')).toBeVisible();
  await expect(tableOfContents(window).getByRole('button')).toHaveText([
    'Erstes Kapitel',
    'Zweites Kapitel',
    'Drittes Kapitel',
  ]);
  await expect(readingProgress(window)).toHaveAttribute('aria-valuenow', '0');
  await expect(window.getByText('0 %')).toBeVisible();
  await expect(chapterHeading(window, 0, 'Erstes Kapitel')).toBeInViewport();
  await app.close();
});

test('scripts in the book are not run', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, {
    identifier: 'urn:uuid:5c1b6a0e-3f0e-4d0a-9d6b-3f7c1e2a9b10',
    title: 'Buch mit Skript',
    chapters: [
      {
        title: 'Kapitel mit Skript',
        paragraphs: ['Kein Skript ist gelaufen.'],
        script:
          "document.querySelector('p').textContent = 'Das Skript ist gelaufen.'; parent.document.title = 'Skript';",
      },
    ],
  });

  await openBook(window, 'Buch mit Skript');

  await expect(chapterHeading(window, 0, 'Kapitel mit Skript')).toBeVisible();
  await expect(
    window.locator('iframe').first().contentFrame().getByText('Kein Skript ist gelaufen.'),
  ).toBeVisible();
  await expect(window).toHaveTitle('Alexandria');
  await app.close();
});

test('the book text scrolls on across chapter ends, and the current chapter follows', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  const toc = tableOfContents(window);
  await expect(toc.getByRole('button', { name: 'Erstes Kapitel' })).toHaveAttribute(
    'aria-current',
    'location',
  );

  // Scroll with the mouse wheel, as a reader would, until the second chapter comes into view.
  await expect(async () => {
    await scrollBookText(window, 200);
    await expect(chapterHeading(window, 1, 'Zweites Kapitel')).toBeInViewport({ timeout: 100 });
  }).toPass({ intervals: [100] });
  // Seamless: the end of the first chapter is still visible right above the second.
  await expect(
    window.locator('iframe').first().contentFrame().getByText('Erstes Kapitel, Absatz 40:'),
  ).toBeInViewport();

  // Scrolling on, the second chapter becomes the current one.
  await expect(async () => {
    await scrollBookText(window, 200);
    await expect(toc.getByRole('button', { name: 'Zweites Kapitel' })).toHaveAttribute(
      'aria-current',
      'location',
      { timeout: 100 },
    );
  }).toPass({ intervals: [100] });
  await expect(toc.getByRole('button', { name: 'Erstes Kapitel' })).not.toHaveAttribute(
    'aria-current',
  );
  const percent = Number(await readingProgress(window).getAttribute('aria-valuenow'));
  expect(percent).toBeGreaterThan(20);
  expect(percent).toBeLessThan(70);
  await app.close();
});

test('a click in the table of contents jumps to the chapter', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  const toc = tableOfContents(window);

  await toc.getByRole('button', { name: 'Drittes Kapitel' }).click();

  await expect(chapterHeading(window, 2, 'Drittes Kapitel')).toBeInViewport();
  await expect(chapterHeading(window, 0, 'Erstes Kapitel')).not.toBeInViewport();
  await expect(toc.getByRole('button', { name: 'Drittes Kapitel' })).toHaveAttribute(
    'aria-current',
    'location',
  );
  expect(Number(await readingProgress(window).getAttribute('aria-valuenow'))).toBeGreaterThan(60);
  await app.close();
});

test('“‹ Bibliothek” returns to the library view, where the opened book now comes first', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, {
    identifier: 'urn:isbn:9783150000014',
    title: 'Anna Karenina',
  });
  await addBook(app, window, { identifier: 'urn:isbn:9783150000021', title: 'Zazie' });
  const books = window.getByRole('list', { name: 'Bücher' }).getByRole('listitem');
  await expect(books).toHaveText([/Anna Karenina/, /Zazie/]);

  await openBook(window, 'Zazie');
  await expect(window.getByRole('heading', { name: 'Zazie' })).toBeVisible();
  await window.getByRole('button', { name: '‹ Bibliothek' }).click();

  await expect(libraryHeading(window)).toBeVisible();
  await expect(books).toHaveText([/Zazie/, /Anna Karenina/]);
  await app.close();
});

test('after a restart, the book opens where the reader left off', async () => {
  const appDataPath = await temporaryFolder();
  const { app, window } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  await addBook(app, window, verwandlung);
  await openBook(window, 'Die Verwandlung');
  const toc = tableOfContents(window);
  await toc.getByRole('button', { name: 'Zweites Kapitel' }).click();
  const percentAtChapterStart = await shownPercent(window);
  // Read on a little, then close the app right away: no time for saving while reading.
  await scrollBookText(window, 500);
  await expect.poll(() => shownPercent(window)).toBeGreaterThan(percentAtChapterStart);
  const percent = await shownPercent(window);
  await app.close();

  const restarted = await launchApp(appDataPath);
  const restartedWindow = await restarted.firstWindow();
  await expect(restartedWindow.getByRole('list', { name: 'Bücher' })).toContainText(
    `${String(percent)} %`,
  );
  await openBook(restartedWindow, 'Die Verwandlung');

  await expect(
    tableOfContents(restartedWindow).getByRole('button', { name: 'Zweites Kapitel' }),
  ).toHaveAttribute('aria-current', 'location');
  await expect(chapterHeading(restartedWindow, 1, 'Zweites Kapitel')).not.toBeInViewport();
  await expect.poll(() => shownPercent(restartedWindow)).toBeGreaterThanOrEqual(percent - 1);
  expect(await shownPercent(restartedWindow)).toBeLessThanOrEqual(percent + 1);
  await restarted.close();
});

for (const { wayBack, railCollapsed } of [
  { wayBack: '‹ Bibliothek', railCollapsed: false },
  { wayBack: 'Zurück zur Bibliothek', railCollapsed: true },
]) {
  test(`“${wayBack}” saves the reading progress at once, and the library view shows it in percent`, async () => {
    const { app, window } = await launchWithNewLibrary(
      await temporaryFolder(),
      await temporaryFolder(),
    );
    await addBook(app, window, verwandlung);
    const book = window.getByRole('list', { name: 'Bücher' }).getByRole('listitem');
    await expect(book).toContainText('0 %');
    await openBook(window, 'Die Verwandlung');
    await tableOfContents(window).getByRole('button', { name: 'Drittes Kapitel' }).click();
    // The third of three equally long chapters starts at two thirds of the book.
    await expect.poll(() => shownPercent(window)).toBeGreaterThanOrEqual(66);
    const percentAtChapterStart = await shownPercent(window);
    if (railCollapsed) {
      await window.getByRole('button', { name: 'Inhaltsverzeichnis ein-/ausblenden' }).click();
      await expect(tableOfContents(window)).toBeHidden();
    }
    await scrollBookText(window, 300);
    await expect.poll(() => shownPercent(window)).toBeGreaterThan(percentAtChapterStart);
    const percent = await shownPercent(window);

    await window.getByRole('button', { name: wayBack }).click();

    await expect(libraryHeading(window)).toBeVisible();
    await expect(book).toContainText(`${String(percent)} %`);
    await app.close();
  });
}
