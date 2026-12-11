import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { imageInNote, png, widthOfFile } from './images';
import {
  editor,
  expectTextInEditor,
  linesInEditor,
  noteFile,
  notePath,
  noteTree,
  putIntoNoteFolder,
  readBook,
  saveStatus,
} from './notes';
import { removeTemporaryFolders, temporaryFolder } from './support';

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

/** Puts files of the reader into a folder outside the library, e.g. their desktop. */
async function filesOnDesktop(files: Record<string, Buffer | string>): Promise<string[]> {
  const desktop = await temporaryFolder();
  return Promise.all(
    Object.entries(files).map(async ([name, content]) => {
      const path = join(desktop, name);
      await writeFile(path, content);
      return path;
    }),
  );
}

/**
 * Drops files of this machine on the editor at the end of a line (counted from 0), as the reader
 * does when dragging them in from the file explorer or the Finder. The files come through a file
 * input, so that the window knows where they lie, as it does for files dragged in.
 */
async function dropOnLine(window: Page, line: number, paths: string[]): Promise<void> {
  const target = linesInEditor(window).nth(line);
  const box = await target.boundingBox();
  if (box === null) throw new Error(`Line ${String(line)} is not shown.`);
  await window.locator('body').evaluate(addFileInput, fileInputId);
  const input = window.locator(`#${fileInputId}`);
  await input.setInputFiles(paths);
  const dataTransfer = await input.evaluateHandle(dataTransferOfFilesIn);
  await input.evaluate(remove);
  // Right of the end of the line's text.
  const at = { clientX: box.x + box.width - 4, clientY: box.y + box.height / 2 };
  for (const type of ['dragenter', 'dragover', 'drop']) {
    await target.dispatchEvent(type, { dataTransfer, ...at });
  }
}

const fileInputId = 'files-to-drop';

/** Runs in the page; the e2e tests know no DOM types. */
function addFileInput(body: unknown, id: string): void {
  const { ownerDocument, append } = body as {
    ownerDocument: { createElement: (tag: 'input') => object };
    append: (element: object) => void;
  };
  const input = ownerDocument.createElement('input');
  Object.assign(input, { type: 'file', multiple: true, hidden: true, id });
  append.call(body, input);
}

/** Runs in the page: a drag's data with the files chosen in a file input. */
function dataTransferOfFilesIn(input: unknown): unknown {
  const { files, ownerDocument } = input as {
    files: Iterable<unknown>;
    ownerDocument: {
      defaultView: { DataTransfer: new () => { items: { add: (file: unknown) => void } } };
    };
  };
  const dataTransfer = new ownerDocument.defaultView.DataTransfer();
  for (const file of files) dataTransfer.items.add(file);
  return dataTransfer;
}

/** Runs in the page. */
function remove(element: unknown): void {
  (element as { remove: () => void }).remove();
}

test('an image file dropped on the editor is copied beside the note and linked where it was dropped', async () => {
  const { app, window, libraryPath } = await readNote('Teil 1/Reise.md', 'Erste\nZweite\nDritte');
  // The cursor is elsewhere: the link goes where the file is dropped.
  await linesInEditor(window).nth(0).click();
  const [map = ''] = await filesOnDesktop({ 'Karte von Davos.png': png(40, 30) });

  await dropOnLine(window, 1, [map]);

  const link = '![Karte von Davos](Karte%20von%20Davos.png)';
  await expect
    .poll(() => noteFile(libraryPath, 'Teil 1', 'Reise.md'))
    .toBe(`Erste\nZweite\n${link}\nDritte`);
  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte von Davos'))).toBe(40);
  expect(await readFile(notePath(libraryPath, 'Teil 1', 'Karte von Davos.png'))).toEqual(
    png(40, 30),
  );
  // The original stays where it was.
  expect(await readFile(map)).toEqual(png(40, 30));
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  await app.close();
});

test('several image files dropped at once each get a line, and one undo takes all back', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher\nNachher');
  const files = await filesOnDesktop({ 'Berghof.png': png(20, 10), 'Hans.jpg': png(30, 10) });

  await dropOnLine(window, 0, files);

  const links = '![Berghof](Berghof.png)\n![Hans](Hans.jpg)';
  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toBe(`Vorher\n${links}\nNachher`);
  expect((await readdir(notePath(libraryPath))).filter((name) => !name.startsWith('.'))).toEqual(
    expect.arrayContaining(['Berghof.png', 'Hans.jpg']),
  );

  await editor(window).press('ControlOrMeta+z');

  await expectTextInEditor(window, 'Vorher\nNachher');
  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toBe('Vorher\nNachher');
  // The image files stay: Alexandria deletes nothing silently.
  expect(await readdir(notePath(libraryPath))).toEqual(
    expect.arrayContaining(['Berghof.png', 'Hans.jpg']),
  );
  await app.close();
});

test('other files dropped are refused with a notice, beside images that go in', async () => {
  const { app, window, libraryPath } = await readNote('Reise.md', 'Vorher');
  const [report = '', map = ''] = await filesOnDesktop({
    'Bericht.pdf': '%PDF-1.7',
    'Karte.png': png(40, 30),
  });

  await dropOnLine(window, 0, [report]);

  await expect(
    window.getByText('‚Bericht.pdf‘ ist kein Bild und wurde nicht eingefügt.'),
  ).toBeVisible();
  await expectTextInEditor(window, 'Vorher');
  expect(await noteFile(libraryPath, 'Reise.md')).toBe('Vorher');
  // The notice goes after a moment, so that the next one is told anew.
  await expect(window.getByText(/ist kein Bild/)).toBeHidden({ timeout: 10_000 });

  await dropOnLine(window, 0, [report, map]);

  await expect.poll(() => noteFile(libraryPath, 'Reise.md')).toBe('Vorher\n![Karte](Karte.png)\n');
  await expect(
    window.getByText('‚Bericht.pdf‘ ist kein Bild und wurde nicht eingefügt.'),
  ).toBeVisible();
  expect(await readdir(notePath(libraryPath))).not.toContain('Bericht.pdf');
  await app.close();
});
