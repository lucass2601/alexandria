import { readdir } from 'node:fs/promises';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { imageInNote, png, widthOfFile } from './images';
import {
  editor,
  expectTextInEditor,
  linesInEditor,
  noteFile,
  notePath,
  noteTree,
  protectNoteFolder,
  putIntoNoteFolder,
  readBook,
  saveStatus,
  unprotectNoteFolder,
} from './notes';
import { removeTemporaryFolders, temporaryFolder, withEmptyClipboard } from './support';

test.afterEach(removeTemporaryFolders);

/** Reads the book with the note at `path`, written outside Alexandria, open. */
async function readNote(path: string, content: string) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await putIntoNoteFolder(libraryPath, path, content);
  // Folders show open: the note is there to click.
  const noteName = (path.split('/').at(-1) ?? '').replace(/\.md$/, '');
  await noteTree(reading.window).getByRole('button', { name: noteName }).click();
  await expectTextInEditor(reading.window, content);
  return { ...reading, libraryPath };
}

/** Puts the cursor at the end of a line of the editor, counted from 0. */
async function cursorToEndOfLine(window: Page, line: number): Promise<void> {
  await linesInEditor(window).nth(line).click();
  await editor(window).press('End');
}

/**
 * Puts a PNG image of the given size into the system clipboard, as a screenshot would; with text
 * beside it if given, as copying from a web page might.
 */
async function copyImage(
  app: ElectronApplication,
  width: number,
  height: number,
  text?: string,
): Promise<void> {
  await app.evaluate(
    ({ clipboard, ClipboardItem }, { image, text }) =>
      clipboard.write([
        new ClipboardItem({
          'image/png': new Blob([Buffer.from(image, 'base64')], { type: 'image/png' }),
          ...(text === undefined ? {} : { 'text/plain': text }),
        }),
      ]),
    { image: png(width, height).toString('base64'), text },
  );
}

/** The name Alexandria gives an image pasted at that time: `Bild 2026-12-10 1430`. */
function imageNameAt(time: Date): string {
  const twoDigits = (number: number) => String(number).padStart(2, '0');
  const date = `${String(time.getFullYear())}-${twoDigits(time.getMonth() + 1)}-${twoDigits(time.getDate())}`;
  return `Bild ${date} ${twoDigits(time.getHours())}${twoDigits(time.getMinutes())}`;
}

/** The images Alexandria created in a folder of the note folder by pasting. */
async function pastedImagesIn(libraryPath: string, ...folder: string[]): Promise<string[]> {
  const names = await readdir(notePath(libraryPath, ...folder));
  return names.filter((name) => name.startsWith('Bild '));
}

test('an image pasted alone lands in the folder of the note and shows on a line of its own', async () => {
  const { app, window, libraryPath } = await readNote('Teil 1/Reise.md', 'Vorher\nNachher');
  await cursorToEndOfLine(window, 0);

  const before = new Date();
  await withEmptyClipboard(app, async () => {
    await copyImage(app, 40, 30);
    await editor(window).press('ControlOrMeta+v');
    await expect.poll(() => pastedImagesIn(libraryPath, 'Teil 1')).toHaveLength(1);
  });
  const after = new Date();

  const [fileName = ''] = await pastedImagesIn(libraryPath, 'Teil 1');
  const name = fileName.replace(/\.png$/, '');
  expect([imageNameAt(before), imageNameAt(after)]).toContain(name);
  expect(fileName).toBe(`${name}.png`);
  const link = `![${name}](${name.replaceAll(' ', '%20')}.png)`;
  await expect.poll(() => widthOfFile(imageInNote(window, name))).toBe(40);
  await expect
    .poll(() => noteFile(libraryPath, 'Teil 1', 'Reise.md'))
    .toBe(`Vorher\n${link}\nNachher`);
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  // The note tree shows notes and folders only.
  await expect(noteTree(window).getByRole('button', { name: /^Bild / })).toHaveCount(0);
  await app.close();
});

test('text in the clipboard is pasted as text, also beside an image', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher');
  await cursorToEndOfLine(window, 0);

  await withEmptyClipboard(app, async () => {
    await copyImage(app, 40, 30, ' und Text');
    await editor(window).press('ControlOrMeta+v');
  });

  await expectTextInEditor(window, 'Vorher und Text');
  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toBe('Vorher und Text');
  expect(await pastedImagesIn(libraryPath)).toEqual([]);
  await app.close();
});

test('undo takes back the link of a pasted image, but the image file stays', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher');
  await cursorToEndOfLine(window, 0);
  await withEmptyClipboard(app, async () => {
    await copyImage(app, 40, 30);
    await editor(window).press('ControlOrMeta+v');
    // At the end of the note, the cursor goes to a new line after the image.
    await expect(linesInEditor(window)).toHaveCount(3);
  });
  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toMatch(/^Vorher\n!\[Bild .*\)\n$/);

  await editor(window).press('ControlOrMeta+z');

  await expectTextInEditor(window, 'Vorher');
  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toBe('Vorher');
  expect(await pastedImagesIn(libraryPath)).toHaveLength(1);
  await app.close();
});

test('an image that cannot be created leaves the note as it was, with a notice', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher');
  await cursorToEndOfLine(window, 0);
  await protectNoteFolder(libraryPath);
  try {
    await withEmptyClipboard(app, async () => {
      await copyImage(app, 40, 30);
      await editor(window).press('ControlOrMeta+v');
    });

    await expect(window.getByText('Das Bild konnte nicht eingefügt werden.')).toBeVisible();
    await expectTextInEditor(window, 'Vorher');
    await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
    expect(await pastedImagesIn(libraryPath)).toEqual([]);
  } finally {
    await unprotectNoteFolder(libraryPath);
  }
  expect(await noteFile(libraryPath, 'Reise.md')).toBe('Vorher');
  await app.close();
});

test('an image pasted in the middle of a line gets a line of its own', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher Nachher');
  await cursorToEndOfLine(window, 0);
  // Back over „ Nachher“: 8 characters.
  for (let step = 0; step < 8; step++) await editor(window).press('ArrowLeft');

  await withEmptyClipboard(app, async () => {
    await copyImage(app, 40, 30);
    await editor(window).press('ControlOrMeta+v');
    await expect.poll(() => pastedImagesIn(libraryPath)).toHaveLength(1);
  });

  const [fileName = ''] = await pastedImagesIn(libraryPath);
  const name = fileName.replace(/\.png$/, '');
  await expect
    .poll(() => noteFile(libraryPath, 'Reise.md'))
    .toBe(`Vorher\n![${name}](${name.replaceAll(' ', '%20')}.png)\n Nachher`);
  await app.close();
});
