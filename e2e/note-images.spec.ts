import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  changeOutside,
  editor,
  linesInEditor,
  noteFile,
  notePath,
  noteTree,
  readBook,
} from './notes';
import { removeTemporaryFolders, temporaryFolder } from './support';

test.afterEach(removeTemporaryFolders);

/** The book ID of the book `readBook` reads. */
const bookId = 'urn:isbn:9783150099001';

/** A PNG image of the given size in pixels, all grey. */
function png(width: number, height: number): Buffer {
  const row = Buffer.alloc(1 + width * 3, 0x80);
  row[0] = 0; // No filter.
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // Bits per channel.
  header[9] = 2; // RGB.
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** Puts a file into the note folder of the book, as the reader would in the file explorer. */
async function putIntoNoteFolder(libraryPath: string, path: string, content: Buffer | string) {
  const names = path.split('/');
  await mkdir(notePath(libraryPath, ...names.slice(0, -1)), { recursive: true });
  await writeFile(notePath(libraryPath, ...names), content);
}

/** Reads the book with the note `Reise.md`, written outside Alexandria, open. */
async function readNoteWithImages(content: string, files: Record<string, Buffer | string> = {}) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  for (const [path, file] of Object.entries(files)) {
    await putIntoNoteFolder(libraryPath, path, file);
  }
  await changeOutside(libraryPath, 'Reise.md', content);
  await noteTree(reading.window).getByRole('button', { name: 'Reise' }).click();
  await expect(linesInEditor(reading.window)).toHaveCount(content.split('\n').length);
  return { ...reading, libraryPath };
}

function imageInNote(window: Page, description: string): Locator {
  return editor(window).getByRole('img', { name: description, exact: true });
}

/** The width of the image's file in pixels, once it is loaded; 0 before. */
function widthOfFile(image: Locator): Promise<number> {
  return image.evaluate((element) => (element as { naturalWidth: number }).naturalWidth);
}

function notFoundNotice(window: Page, path: string): Locator {
  return editor(window).getByText(`Bild nicht gefunden: ${path}`, { exact: true });
}

/** Whether the window can load the URL as an image; runs in the page. */
function loadsAsImage(window: Page, url: string): Promise<boolean> {
  return window.evaluate<boolean>(`new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = ${JSON.stringify(url)};
  })`);
}

function imageUrl(path: string): string {
  const names = [bookId, ...path.split('/')].map(encodeURIComponent).join('/');
  return `alexandria-note://image/${names}`;
}

test('an image from the note folder appears in the note, by a path relative to the note', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  await putIntoNoteFolder(libraryPath, 'bilder/karte.png', png(40, 30));
  await putIntoNoteFolder(libraryPath, 'bilder/Davos 1907.png', png(50, 30));
  await putIntoNoteFolder(
    libraryPath,
    'Teil 1/Gedanken.md',
    [
      'Die Karte:',
      '![Karte](../bilder/karte.png)',
      'Mit Leerzeichen: ![Davos](<../bilder/Davos 1907.png>) und ![Davos kodiert](../bilder/Davos%201907.png)',
    ].join('\n'),
  );

  await noteTree(window).getByRole('button', { name: 'Gedanken' }).click();

  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(40);
  await expect.poll(() => widthOfFile(imageInNote(window, 'Davos'))).toBe(50);
  await expect.poll(() => widthOfFile(imageInNote(window, 'Davos kodiert'))).toBe(50);
  await expect(linesInEditor(window).nth(1)).toHaveText('');
  await app.close();
});

test('on the line with the cursor the image shows its Markdown, which the reader can edit', async () => {
  const content = ['Die Karte:', '![Karte](bilder/karte.png)', 'Danach'].join('\n');
  const { app, window, libraryPath } = await readNoteWithImages(content, {
    'bilder/karte.png': png(40, 30),
  });

  await imageInNote(window, 'Karte').click();
  await expect(linesInEditor(window).nth(1)).toHaveText('![Karte](bilder/karte.png)');
  await expect(imageInNote(window, 'Karte')).toHaveCount(0);

  await window.keyboard.press('Home');
  await window.keyboard.press('ArrowRight');
  await window.keyboard.press('ArrowRight');
  await window.keyboard.type('Alte ');
  await window.keyboard.press('ArrowDown');

  await expect.poll(() => widthOfFile(imageInNote(window, 'Alte Karte'))).toBe(40);
  await expect
    .poll(() => noteFile(libraryPath, 'Reise.md'))
    .toBe(['Die Karte:', '![Alte Karte](bilder/karte.png)', 'Danach'].join('\n'));
  await app.close();
});

test('a large image is scaled down to the width of the editor', async () => {
  const { app, window } = await readNoteWithImages('![Panorama](panorama.png)', {
    'panorama.png': png(3000, 200),
  });

  const image = imageInNote(window, 'Panorama');
  await expect.poll(() => widthOfFile(image)).toBe(3000);
  const editorBox = await editor(window).boundingBox();
  const imageBox = await image.boundingBox();
  expect(imageBox?.width).toBeGreaterThan(100);
  expect(imageBox?.width).toBeLessThanOrEqual(editorBox?.width ?? 0);
  await app.close();
});

test('a missing image shows a notice with its path, and appears once the file is there', async () => {
  const { app, window, libraryPath } = await readNoteWithImages(
    ['![Karte](bilder/karte.png)', 'Text'].join('\n'),
  );

  await expect(notFoundNotice(window, 'bilder/karte.png')).toBeVisible();

  await putIntoNoteFolder(libraryPath, 'bilder/karte.png', png(40, 30));
  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(40);
  await expect(notFoundNotice(window, 'bilder/karte.png')).toHaveCount(0);
  await app.close();
});

test('an image replaced outside Alexandria shows anew', async () => {
  const { app, window, libraryPath } = await readNoteWithImages('![Karte](karte.png)', {
    'karte.png': png(40, 30),
  });
  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(40);

  await putIntoNoteFolder(libraryPath, 'karte.png', png(60, 30));

  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(60);
  await app.close();
});

test('images outside the note folder are never loaded, nor those from the web', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  const outside = join(libraryPath, 'draussen.png');
  await writeFile(outside, png(40, 30));
  // A link (symlink) in the note folder that leads out of it.
  await symlink(outside, notePath(libraryPath, 'verweis.png'));
  await changeOutside(
    libraryPath,
    'Reise.md',
    [
      '![Draußen](../../draussen.png)',
      '![Verweis](verweis.png)',
      '![Netz](https://example.org/bild.png)',
    ].join('\n'),
  );

  await noteTree(window).getByRole('button', { name: 'Reise' }).click();

  await expect(notFoundNotice(window, '../../draussen.png')).toBeVisible();
  await expect(notFoundNotice(window, 'verweis.png')).toBeVisible();
  // An image from the web stays Markdown.
  await expect(linesInEditor(window).nth(2)).toHaveText('![Netz](https://example.org/bild.png)');
  await expect(editor(window).getByRole('img')).toHaveCount(0);
  await app.close();
});

test('the window loads images only from the note folder, only image files, never from the web', async () => {
  const { app, window } = await readNoteWithImages('Text', {
    'karte.png': png(40, 30),
    'karte.txt': png(40, 30),
  });

  expect(await loadsAsImage(window, imageUrl('karte.png'))).toBe(true);
  expect(await loadsAsImage(window, imageUrl('karte.txt'))).toBe(false);
  expect(await loadsAsImage(window, imageUrl('Reise.md'))).toBe(false);
  // The Content-Security-Policy refuses images from the web before any request.
  const refused = await window.evaluate<string>(`new Promise((resolve) => {
    document.addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective), { once: true });
    const image = new Image();
    image.src = 'https://example.org/bild.png';
  })`);
  expect(refused).toBe('img-src');
  await app.close();
});
