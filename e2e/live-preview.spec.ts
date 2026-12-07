import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  changeOutside,
  createNote,
  editor,
  expectTextInEditor,
  linesInEditor,
  noteFile,
  noteTree,
  readBook,
  saveStatus,
} from './notes';
import { removeTemporaryFolders, temporaryFolder } from './support';

test.afterEach(removeTemporaryFolders);

const formatted = [
  '# Ebene 1',
  '## Ebene 2',
  '### Ebene 3',
  '#### Ebene 4',
  '##### Ebene 5',
  '###### Ebene 6',
  'Mit **fett**, _schräg_, *auch schräg*, ~~gestrichen~~ und `Code`.',
  'Letzte Zeile',
].join('\n');

/** The note `formatted` as the live preview shows it on lines without the cursor. */
const formattedShown = [
  'Ebene 1',
  'Ebene 2',
  'Ebene 3',
  'Ebene 4',
  'Ebene 5',
  'Ebene 6',
  'Mit fett, schräg, auch schräg, gestrichen und Code.',
  'Letzte Zeile',
];

/** Reads a book with the note `Formatiert.md`, written by another program, open. */
async function readFormattedNote() {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await changeOutside(libraryPath, 'Formatiert.md', formatted);
  await noteTree(reading.window).getByRole('button', { name: 'Formatiert' }).click();
  await expect(linesInEditor(reading.window)).toHaveCount(formattedShown.length);
  return { ...reading, libraryPath };
}

/** The font size of a line of the editor in px. */
async function fontSizeOfLine(window: Page, line: number): Promise<number> {
  return linesInEditor(window).nth(line).evaluate(fontSizeOf);
}

/** Runs in the page; the e2e tests know no DOM types. */
function fontSizeOf(element: unknown): number {
  const { ownerDocument } = element as {
    ownerDocument: {
      defaultView: { getComputedStyle: (element: unknown) => { fontSize: string } };
    };
  };
  return parseFloat(ownerDocument.defaultView.getComputedStyle(element).fontSize);
}

/** `formattedShown`, with the given lines (from 0) as they are in the file. */
function shownWithSource(...lines: number[]): string {
  const source = formatted.split('\n');
  return formattedShown
    .map((shown, line) => (lines.includes(line) ? source[line] : shown))
    .join('\n');
}

test('headings appear in graded sizes, and formatted text as bold, italic, struck through and code', async () => {
  const { app, window } = await readFormattedNote();

  const headingSizes: number[] = [];
  for (let line = 0; line < 6; line++) headingSizes.push(await fontSizeOfLine(window, line));
  // From level 1 to 6 each heading smaller than the one before, none smaller than the text.
  expect(headingSizes).toEqual([...headingSizes].sort((a, b) => b - a));
  expect(new Set(headingSizes).size).toBe(6);
  expect(Math.min(...headingSizes)).toBeGreaterThanOrEqual(await fontSizeOfLine(window, 6));

  const text = editor(window);
  await expect(text.getByText('fett', { exact: true })).toHaveCSS('font-weight', '700');
  await expect(text.getByText('schräg', { exact: true })).toHaveCSS('font-style', 'italic');
  await expect(text.getByText('auch schräg', { exact: true })).toHaveCSS('font-style', 'italic');
  await expect(text.getByText('gestrichen', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  const code = text.getByText('Code', { exact: true });
  await expect(code).toHaveCSS('font-family', /monospace$/);
  await expect(code).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await app.close();
});

test('the Markdown characters show only on the lines with the cursor or the selection, while the reader writes', async () => {
  const { app, window, libraryPath } = await readFormattedNote();
  // Opened from the note tree, the editor does not have the focus: the note is only shown.
  await expectTextInEditor(window, shownWithSource());

  await linesInEditor(window).nth(6).click();
  await expectTextInEditor(window, shownWithSource(6));

  await editor(window).press('ControlOrMeta+Home');
  await expectTextInEditor(window, shownWithSource(0));

  await editor(window).press('Shift+ArrowDown');
  await expectTextInEditor(window, shownWithSource(0, 1));

  await editor(window).blur();
  await expectTextInEditor(window, shownWithSource());

  // Only shown differently: the file is never changed by the live preview.
  expect(await noteFile(libraryPath, 'Formatiert.md')).toBe(formatted);
  await app.close();
});

test('typed formatting lands in the file character for character, and its characters stay editable on the line with the cursor', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  await createNote(window, 'Gedanken');
  await expect(editor(window)).toBeFocused();

  await editor(window).pressSequentially('## Titel\nMit **fett**, _schräg_, ~~weg~~ und `Code`');

  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'))
    .toBe('## Titel\nMit **fett**, _schräg_, ~~weg~~ und `Code`');
  await expectTextInEditor(window, 'Titel\nMit **fett**, _schräg_, ~~weg~~ und `Code`');

  await editor(window).press('ArrowUp');
  await editor(window).press('Home');
  await expectTextInEditor(window, '## Titel\nMit fett, schräg, weg und Code');
  await editor(window).pressSequentially('#');

  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'))
    .toBe('### Titel\nMit **fett**, _schräg_, ~~weg~~ und `Code`');
  await app.close();
});

const blocks = [
  '- Eins',
  '  - Zwei',
  '    - Drei',
  '1. Erstens',
  '2. Zweitens',
  '',
  '- [ ] Offen',
  '- [x] Erledigt',
  '',
  '> Ein Zitat',
  '> zweite Zeile',
  '',
  '```js',
  'let a = 1;',
  '```',
  '',
  '---',
  '',
  '| Spalte | **Fett** |',
  '|--------|----------|',
  '| 1      | 2        |',
  '',
  'Ende',
].join('\n');

/** The note `blocks` as the live preview shows it on lines without the cursor. */
const blocksShown = [
  '• Eins',
  '  • Zwei',
  '    • Drei',
  '1. Erstens',
  '2. Zweitens',
  '',
  // The checkbox shows instead of `- [ ]`; it has no text.
  ' Offen',
  ' Erledigt',
  '',
  'Ein Zitat',
  'zweite Zeile',
  '',
  '',
  'let a = 1;',
  '',
  '',
  // The rule shows instead of `---`.
  '',
  '',
  '| Spalte | **Fett** |',
  '|--------|----------|',
  '| 1      | 2        |',
  '',
  'Ende',
];

/** Reads a book with the note `Blöcke.md`, written by another program, open. */
async function readNoteWithBlocks() {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await changeOutside(libraryPath, 'Blöcke.md', blocks);
  await noteTree(reading.window).getByRole('button', { name: 'Blöcke' }).click();
  await expect(linesInEditor(reading.window)).toHaveCount(blocksShown.length);
  return { ...reading, libraryPath };
}

/** `blocksShown`, with the given lines (from 0) as they are in the file. */
function blocksWithSource(...lines: number[]): string {
  const source = blocks.split('\n');
  return blocksShown.map((shown, line) => (lines.includes(line) ? source[line] : shown)).join('\n');
}

/**
 * How far the text of a line of the editor starts from its left edge in px: its border and
 * padding. Runs in the page; the e2e tests know no DOM types.
 */
function textInsetOf(element: unknown): number {
  const { ownerDocument } = element as {
    ownerDocument: {
      defaultView: {
        getComputedStyle: (element: unknown) => { borderLeftWidth: string; paddingLeft: string };
      };
    };
  };
  const style = ownerDocument.defaultView.getComputedStyle(element);
  return parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
}

/** Where something shown in the window is and how large it is, in px. */
async function boxOf(shown: Locator): Promise<{ x: number; width: number }> {
  const box = await shown.boundingBox();
  if (box === null) throw new Error(`Not shown: ${String(shown)}`);
  return box;
}

/** Where the bullet of a line of the editor starts, in px from the left of the window. */
async function bulletStart(window: Page, line: number): Promise<number> {
  return (await boxOf(linesInEditor(window).nth(line).getByText('•'))).x;
}

test('lists, quotes, code blocks and rules appear formatted, and a table stays its Markdown', async () => {
  const { app, window, libraryPath } = await readNoteWithBlocks();
  await expectTextInEditor(window, blocksWithSource());

  // Nested lists are indented further at each level.
  const [first, second, third] = [
    await bulletStart(window, 0),
    await bulletStart(window, 1),
    await bulletStart(window, 2),
  ];
  expect(second).toBeGreaterThan(first + 10);
  expect(third).toBeGreaterThan(second + 10);

  // A quote is indented, with a line at its edge.
  const lines = linesInEditor(window);
  for (const line of [9, 10]) {
    await expect(lines.nth(line)).toHaveCSS('border-left-style', 'solid');
    await expect(lines.nth(line)).not.toHaveCSS('border-left-width', '0px');
  }
  expect(await lines.nth(9).evaluate(textInsetOf)).toBeGreaterThan(
    (await lines.nth(22).evaluate(textInsetOf)) + 10,
  );

  // A code block in a monospaced font on a background set off from the note.
  for (const line of [12, 13, 14]) {
    await expect(lines.nth(line)).toHaveCSS('font-family', /monospace$/);
    await expect(lines.nth(line)).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
  await expect(lines.nth(22)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  // A rule as a line across the editor.
  const rule = lines.nth(16).locator('.cm-preview-rule');
  await expect(rule).toHaveCSS('border-top-style', 'solid');
  expect((await boxOf(rule)).width).toBeGreaterThan((await boxOf(lines.nth(22))).width * 0.9);

  // A table stays as it is in the file, formatting in its cells included.
  await expect(lines.nth(18).getByText('**Fett**')).not.toHaveCSS('font-weight', '700');

  // Opening and looking at every block changes nothing in the file.
  for (const line of [0, 2, 3, 6, 10, 13, 16, 19]) await lines.nth(line).click();
  await editor(window).blur();
  expect(await noteFile(libraryPath, 'Blöcke.md')).toBe(blocks);
  await app.close();
});

test('the Markdown of a list item or rule shows on the line with the cursor, of a quote or code block in the whole block', async () => {
  const { app, window } = await readNoteWithBlocks();
  const lines = linesInEditor(window);

  await lines.nth(1).click();
  await expectTextInEditor(window, blocksWithSource(1));

  await lines.nth(7).click();
  await expectTextInEditor(window, blocksWithSource(7));

  await lines.nth(10).click();
  await expectTextInEditor(window, blocksWithSource(9, 10));

  await lines.nth(13).click();
  await expectTextInEditor(window, blocksWithSource(12, 13, 14));

  await editor(window).press('ArrowDown');
  await editor(window).press('ArrowDown');
  await editor(window).press('ArrowDown');
  await expectTextInEditor(window, blocksWithSource(16));
  await app.close();
});

test('a click on a checkbox ticks or clears it in the file, and Ctrl/Cmd+Z takes it back', async () => {
  const { app, window, libraryPath } = await readNoteWithBlocks();
  const boxes = editor(window).getByRole('checkbox');
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).not.toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();

  await boxes.nth(0).click();
  await expect(boxes.nth(0)).toBeChecked();
  await expect
    .poll(() => noteFile(libraryPath, 'Blöcke.md'))
    .toBe(blocks.replace('- [ ] Offen', '- [x] Offen'));
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');

  await boxes.nth(1).click();
  await expect(boxes.nth(1)).not.toBeChecked();
  await expect
    .poll(() => noteFile(libraryPath, 'Blöcke.md'))
    .toBe(blocks.replace('- [ ] Offen', '- [x] Offen').replace('- [x] Erledigt', '- [ ] Erledigt'));

  // Each click is one step back, and the steps back are saved like any input. The click gave the
  // editor the focus, so the reader can undo at once.
  await expect(editor(window)).toBeFocused();
  await window.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(() => noteFile(libraryPath, 'Blöcke.md'))
    .toBe(blocks.replace('- [ ] Offen', '- [x] Offen'));
  await window.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => noteFile(libraryPath, 'Blöcke.md')).toBe(blocks);
  await expect(boxes.nth(0)).not.toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  await app.close();
});

test('a checkbox clicked right after typing is taken back on its own', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBook(await temporaryFolder(), libraryPath);
  await createNote(window, 'Gedanken');
  await editor(window).pressSequentially('- [ ] Brief\n\nNotiz');
  await editor(window).getByRole('checkbox').click();
  await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe('- [x] Brief\n\nNotiz');

  await editor(window).press('ControlOrMeta+z');
  await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe('- [ ] Brief\n\nNotiz');
  await app.close();
});
