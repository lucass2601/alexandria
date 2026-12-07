import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { writeEpub, type TestChapter, type TestEpub } from '../test-support/epub';
import {
  addBook,
  answerOpenDialogWith,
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

const missingHint = 'Auf diesem Rechner nicht vorhanden – Datei auswählen';

function tableOfContents(window: Page) {
  return window.getByRole('navigation', { name: 'Inhaltsverzeichnis' });
}

function readingProgress(window: Page) {
  return window.getByRole('progressbar', { name: 'Lesefortschritt' });
}

/**
 * On the first machine, the reader adds Die Verwandlung to a new library and reads up to the
 * third chapter. Then the second machine opens that library: it has no copy of the book.
 */
async function secondMachineAfterReadingOnFirst(): Promise<{
  app: ElectronApplication;
  window: Page;
}> {
  const libraryPath = await temporaryFolder();
  const first = await launchWithNewLibrary(await temporaryFolder(), libraryPath);
  await addBook(first.app, first.window, verwandlung);
  await bookInLibrary(first.window, 'Die Verwandlung').click();
  await tableOfContents(first.window).getByRole('button', { name: 'Drittes Kapitel' }).click();
  // The third of three equally long chapters starts at two thirds of the book.
  await expect
    .poll(async () => Number(await readingProgress(first.window).getAttribute('aria-valuenow')))
    .toBeGreaterThanOrEqual(66);
  await first.window.getByRole('button', { name: '‹ Bibliothek' }).click();
  await expect(libraryHeading(first.window)).toBeVisible();
  await first.app.close();

  const app = await launchApp(await temporaryFolder());
  await answerOpenDialogWith(app, libraryPath);
  const window = await app.firstWindow();
  await window.getByRole('button', { name: 'Bestehende Bibliothek öffnen' }).click();
  await expect(libraryHeading(window)).toBeVisible();
  return { app, window };
}

test('a book from the other machine is greyed out until its file is chosen, then opens where the reader left off', async () => {
  const { app, window } = await secondMachineAfterReadingOnFirst();
  const book = bookInLibrary(window, 'Die Verwandlung');
  await expect(book).toContainText(missingHint);
  await expect(book).toHaveClass(/\bmissing\b/);

  await answerOpenDialogWith(
    app,
    await writeEpub(await temporaryFolder(), 'verwandlung.epub', verwandlung),
  );
  await book.click();

  await expect(window.getByRole('heading', { name: 'Die Verwandlung' })).toBeVisible();
  await expect(
    tableOfContents(window).getByRole('button', { name: 'Drittes Kapitel' }),
  ).toHaveAttribute('aria-current', 'location');
  await expect
    .poll(async () => Number(await readingProgress(window).getAttribute('aria-valuenow')))
    .toBeGreaterThanOrEqual(66);

  await window.getByRole('button', { name: '‹ Bibliothek' }).click();
  await expect(book).not.toContainText(missingHint);
  await expect(book).not.toHaveClass(/\bmissing\b/);
  await app.close();
});

test('the file of another book is refused with a message, and the book stays missing', async () => {
  const { app, window } = await secondMachineAfterReadingOnFirst();
  await answerOpenDialogWith(
    app,
    await writeEpub(await temporaryFolder(), 'faust.epub', {
      identifier: 'urn:isbn:9783150000014',
      title: 'Faust',
    }),
  );

  await bookInLibrary(window, 'Die Verwandlung').click();

  await expect(window.getByRole('alert')).toHaveText(
    'Diese Datei gehört zu einem anderen Buch, nicht zu „Die Verwandlung“',
  );
  await expect(bookInLibrary(window, 'Die Verwandlung')).toContainText(missingHint);
  await expect(window.getByRole('list', { name: 'Bücher' }).getByRole('listitem')).toHaveCount(1);
  await app.close();
});
