import { expect, test, type Page } from '@playwright/test';
import {
  changeOutside,
  closeDespiteLossWarning,
  editor,
  expectTextInEditor,
  failToSave,
  lossWarning,
  noteFile,
  noteTree,
  openBook,
  readBookWithSavedNote,
  saveStatus,
  unprotectNoteFolder,
} from './notes';
import { closeWindow, libraryHeading, removeTemporaryFolders, temporaryFolder } from './support';

test.afterEach(removeTemporaryFolders);

const warningText = 'Deine Änderungen an ‚Gedanken‘ konnten nicht gespeichert werden.';

/** Longer than the main process waits for a renderer that does not answer at all. */
const longerThanTheWaitingTime = 6000;

/** Shorter than the saving delay of about a second: only saving at once can be this quick. */
const quickerThanTheSavingDelay = { timeout: 700 };

function noteInTree(window: Page, name: string) {
  return noteTree(window).getByRole('button', { name });
}

function backToLibrary(window: Page) {
  return window.getByRole('button', { name: '‹ Bibliothek' });
}

test.describe('saving failed', () => {
  test('closing the app asks first; [Abbrechen] keeps app and note open, [Trotzdem schließen] closes without saving', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);

      await closeWindow(app);

      await expect(lossWarning(window)).toBeVisible();
      await expect(lossWarning(window)).toContainText(warningText);
      await expect(
        lossWarning(window).getByRole('button', { name: 'Trotzdem schließen' }),
      ).toBeVisible();
      await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();

      await expect(lossWarning(window)).toHaveCount(0);
      await expectTextInEditor(window, 'Erste Fassung und mehr');
      await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');
      await editor(window).pressSequentially(', noch offen');
      await expectTextInEditor(window, 'Erste Fassung und mehr, noch offen');

      await closeWindow(app);
      await closeDespiteLossWarning(app, window);

      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung');
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
  });

  test('while the warning is open the window stays, also after the time it waits for a renderer that does not answer', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);
      await closeWindow(app);
      await expect(lossWarning(window)).toBeVisible();

      await window.waitForTimeout(longerThanTheWaitingTime);

      expect(window.isClosed()).toBe(false);
      await closeDespiteLossWarning(app, window);
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
  });

  test('opening another note asks first; [Abbrechen] keeps the note, [Trotzdem öffnen] opens the other one without saving', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    await changeOutside(libraryPath, 'Zitate.md', 'Ein Zitat');
    await expect(noteInTree(window, 'Zitate')).toBeVisible();
    try {
      await failToSave(libraryPath, window);

      await noteInTree(window, 'Zitate').click();

      await expect(lossWarning(window)).toContainText(warningText);
      await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
      await expect(lossWarning(window)).toHaveCount(0);
      await expect(noteInTree(window, 'Gedanken')).toHaveAttribute('aria-current', 'true');
      await expectTextInEditor(window, 'Erste Fassung und mehr');
      await expect(saveStatus(window)).toHaveText('⚠ Nicht gespeichert');

      await noteInTree(window, 'Zitate').click();
      await lossWarning(window).getByRole('button', { name: 'Trotzdem öffnen' }).click();

      await expect(lossWarning(window)).toHaveCount(0);
      await expect(noteInTree(window, 'Zitate')).toHaveAttribute('aria-current', 'true');
      await expectTextInEditor(window, 'Ein Zitat');
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung');
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
    await app.close();
  });

  test('leaving the reading view asks first; [Trotzdem verlassen] goes to the library without saving', async () => {
    const libraryPath = await temporaryFolder();
    const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
    try {
      await failToSave(libraryPath, window);

      await backToLibrary(window).click();

      await expect(lossWarning(window)).toContainText(warningText);
      await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
      await expect(lossWarning(window)).toHaveCount(0);
      await expectTextInEditor(window, 'Erste Fassung und mehr');

      await backToLibrary(window).click();
      await lossWarning(window).getByRole('button', { name: 'Trotzdem verlassen' }).click();

      await expect(libraryHeading(window)).toBeVisible();
      expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung');
    } finally {
      await unprotectNoteFolder(libraryPath);
    }
    await app.close();
  });
});

test('“Zurück zur Bibliothek” beside the collapsed rail leaves like “‹ Bibliothek”: it saves at once, and asks first when saving failed', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
  const backButton = window.getByRole('button', { name: 'Zurück zur Bibliothek' });
  await window.getByRole('button', { name: 'Inhaltsverzeichnis ein-/ausblenden' }).click();
  await editor(window).press('End');
  await editor(window).pressSequentially(' und mehr');
  await expect(saveStatus(window)).toHaveText('● Ungespeichert');

  await backButton.click();

  await expect(libraryHeading(window)).toBeVisible();
  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung und mehr');
  await expect(lossWarning(window)).toHaveCount(0);

  // The rail stays collapsed when the reader opens the book again.
  await openBook(window);
  await expectTextInEditor(window, 'Erste Fassung und mehr');
  try {
    await failToSave(libraryPath, window);

    await backButton.click();

    await expect(lossWarning(window)).toContainText(warningText);
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(lossWarning(window)).toHaveCount(0);
    await backButton.click();
    await lossWarning(window).getByRole('button', { name: 'Trotzdem verlassen' }).click();

    await expect(libraryHeading(window)).toBeVisible();
    expect(await noteFile(libraryPath, 'Gedanken.md')).toBe('Erste Fassung und mehr');
  } finally {
    await unprotectNoteFolder(libraryPath);
  }
  await app.close();
});

test('without anything to lose, opening another note and leaving the reading view save at once and ask nothing', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, 'Erste Fassung');
  await changeOutside(libraryPath, 'Zitate.md', 'Ein Zitat');

  await editor(window).press('End');
  await editor(window).pressSequentially(' und mehr');
  await expect(saveStatus(window)).toHaveText('● Ungespeichert');
  await noteInTree(window, 'Zitate').click();

  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'), quickerThanTheSavingDelay)
    .toBe('Erste Fassung und mehr');
  await expectTextInEditor(window, 'Ein Zitat');

  await editor(window).press('End');
  await editor(window).pressSequentially(' von Kafka');
  await expect(saveStatus(window)).toHaveText('● Ungespeichert');
  await backToLibrary(window).click();

  await expect(libraryHeading(window)).toBeVisible();
  expect(await noteFile(libraryPath, 'Zitate.md')).toBe('Ein Zitat von Kafka');
  await expect(lossWarning(window)).toHaveCount(0);
  await app.close();
});
