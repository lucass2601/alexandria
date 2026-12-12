import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  changeOutside,
  editor,
  expectTextInEditor,
  linesInEditor,
  noteFile,
  noteTree,
  readBook,
  saveStatus,
  textInEditor,
} from './notes';
import { removeTemporaryFolders, temporaryFolder } from './support';

test.afterEach(removeTemporaryFolders);

/** Reads a book with the note `Tabelle.md`, written by another program, open. */
async function readNoteWithTable(content: string) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await changeOutside(libraryPath, 'Tabelle.md', content);
  await noteTree(reading.window).getByRole('button', { name: 'Tabelle' }).click();
  await expect(editor(reading.window)).not.toHaveText('');
  return { ...reading, libraryPath };
}

/** The tables the editor shows as grids. */
function grids(window: Page): Locator {
  return editor(window).getByRole('table');
}

async function pressRepeatedly(window: Page, key: string, times: number): Promise<void> {
  for (let time = 0; time < times; time++) await editor(window).press(key);
}

/** The text of the cells of a grid, row by row, the header first. */
async function cellsOf(grid: Locator): Promise<string[][]> {
  const rows: string[][] = [];
  for (const row of await grid.getByRole('row').all()) {
    rows.push(await row.getByRole('columnheader').or(row.getByRole('cell')).allTextContents());
  }
  return rows;
}

const tableLines = [
  '| Figur  | Alter | Rolle   | Ort |',
  '|:-------|------:|:-------:|-----|',
  '| Gregor | 25 | Sohn \\| Bruder | Zimmer |',
  '| Grete | |',
  '|Vater|50|',
];
const figures = ['Vorher', '', ...tableLines, '', 'Nachher'].join('\n');

test('a table appears as a grid with a header, its columns aligned as the Markdown says', async () => {
  const { app, window, libraryPath } = await readNoteWithTable(figures);
  const grid = grids(window);
  await expect(grid).toHaveCount(1);

  // `\|` is a character of the cell, and short rows are filled up with empty cells.
  expect(await cellsOf(grid)).toEqual([
    ['Figur', 'Alter', 'Rolle', 'Ort'],
    ['Gregor', '25', 'Sohn | Bruder', 'Zimmer'],
    ['Grete', '', '', ''],
    ['Vater', '50', '', ''],
  ]);

  const headers = grid.getByRole('columnheader');
  const cells = grid.getByRole('cell');
  for (const [column, alignment] of ['left', 'right', 'center', 'left'].entries()) {
    await expect(headers.nth(column)).toHaveCSS('text-align', alignment);
    await expect(cells.nth(column)).toHaveCSS('text-align', alignment);
  }

  // Lines around every cell, and the header set off from the other rows.
  await expect(cells.first()).toHaveCSS('border-top-style', 'solid');
  await expect(cells.first()).toHaveCSS('border-left-style', 'solid');
  await expect(cells.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(headers.first()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  // Only shown differently: the file is never changed by the live preview.
  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(figures);
  await app.close();
});

test('the Markdown of the whole table shows while the cursor or the selection is in it', async () => {
  // Formatting in the cells shows its characters, too, on every line of the table.
  const note = figures.replace('Zimmer', '**Zimmer**');
  const { app, window, libraryPath } = await readNoteWithTable(note);
  const before = linesInEditor(window).getByText('Vorher');
  const after = linesInEditor(window).getByText('Nachher');
  await expect(grids(window)).toHaveCount(1);

  // Into the table by a click, out of it by a click.
  await grids(window).getByText('Gregor').click();
  await expectTextInEditor(window, note);
  await expect(grids(window)).toHaveCount(0);
  await after.click();
  await expect(grids(window)).toHaveCount(1);

  // Into the table and out of it with the keyboard, from above and from below.
  await before.click();
  await editor(window).press('ArrowDown');
  await expect(grids(window)).toHaveCount(1);
  await editor(window).press('ArrowDown');
  await expectTextInEditor(window, note);
  // As many steps as the table has lines lead below it.
  await pressRepeatedly(window, 'ArrowDown', tableLines.length);
  await expect(grids(window)).toHaveCount(1);
  await editor(window).press('ArrowUp');
  await expectTextInEditor(window, note);

  // A selection that only reaches into the table counts, too.
  await before.click();
  await expect(grids(window)).toHaveCount(1);
  await pressRepeatedly(window, 'Shift+ArrowDown', 3);
  await expectTextInEditor(window, note);

  // Without the focus, the note is only shown.
  await editor(window).blur();
  await expect(grids(window)).toHaveCount(1);

  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(note);
  await app.close();
});

test('a table without its delimiter row stays text, and appears as a grid once it is complete', async () => {
  const incomplete = '| Figur | Rolle |\n\n| Gregor | Sohn |\n\nNachher';
  const { app, window, libraryPath } = await readNoteWithTable(incomplete);
  await expectTextInEditor(window, incomplete);
  await expect(grids(window)).toHaveCount(0);

  await linesInEditor(window).nth(1).click();
  await editor(window).pressSequentially('|---|---|');
  const header = incomplete.replace('|\n\n| Gregor', '|\n|---|---|\n| Gregor');
  await expectTextInEditor(window, header);
  await linesInEditor(window).getByText('Nachher').click();

  await expect(grids(window)).toHaveCount(1);
  expect(await cellsOf(grids(window))).toEqual([
    ['Figur', 'Rolle'],
    ['Gregor', 'Sohn'],
  ]);
  await expect.poll(() => noteFile(libraryPath, 'Tabelle.md')).toBe(header);
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');
  await app.close();
});

/** How far something is scrolled, and how much there is to scroll, in px. Runs in the page. */
function horizontalScrollOf(element: unknown): { position: number; hidden: number } {
  const { scrollLeft, scrollWidth, clientWidth } = element as Record<
    'scrollLeft' | 'scrollWidth' | 'clientWidth',
    number
  >;
  return { position: scrollLeft, hidden: scrollWidth - clientWidth };
}

test('a table wider than the editor scrolls sideways on its own, while the text still wraps', async () => {
  const columns = Array.from({ length: 12 }, (_, column) => `Spalte Nummer ${String(column + 1)}`);
  const wide = [
    `| ${columns.join(' | ')} |`,
    `|${'---|'.repeat(columns.length)}`,
    `| ${columns.map(() => 'ein paar Wörter').join(' | ')} |`,
    '',
    'Ein langer Satz, der umbricht. '.repeat(20).trim(),
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(wide);
  await expect(grids(window)).toHaveCount(1);
  const area = editor(window).locator('.cm-preview-table');
  const editorArea = window.locator('.cm-scroller');

  expect((await area.evaluate(horizontalScrollOf)).hidden).toBeGreaterThan(100);
  expect((await editorArea.evaluate(horizontalScrollOf)).hidden).toBe(0);
  // The cells do not wrap: every row is as high as one line of text.
  const heights = await Promise.all(
    [grids(window).getByRole('columnheader'), grids(window).getByRole('cell')].map(
      async (cells) => (await cells.first().boundingBox())?.height,
    ),
  );
  for (const height of heights) expect(height).toBeLessThan(40);

  await area.hover();
  await window.mouse.wheel(200, 0);
  await expect
    .poll(async () => (await area.evaluate(horizontalScrollOf)).position)
    .toBeGreaterThan(100);
  await expect(grids(window)).toHaveCount(1);
  expect((await editorArea.evaluate(horizontalScrollOf)).position).toBe(0);

  // Keys that scroll the table are not for the editor: they change nothing in the note.
  const shown = await textInEditor(window);
  await area.focus();
  await window.keyboard.press('Enter');
  await window.keyboard.press('Delete');
  expect(await textInEditor(window)).toBe(shown);
  await expect(saveStatus(window)).toHaveText('✓ Gespeichert');

  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(wide);
  await app.close();
});

test('a table in a quote or a list item appears as a grid, too', async () => {
  const nested = [
    '> Zitat',
    '>',
    '> | A | B |',
    '> |---|---|',
    '> | 1 | 2 |',
    '',
    '- Eintrag',
    '',
    '  | C | D |',
    '  |---|---|',
    '  | 3 | 4 |',
    '',
    'Ende',
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(nested);
  await expect(grids(window)).toHaveCount(2);
  expect(await cellsOf(grids(window).nth(0))).toEqual([
    ['A', 'B'],
    ['1', '2'],
  ]);
  expect(await cellsOf(grids(window).nth(1))).toEqual([
    ['C', 'D'],
    ['3', '4'],
  ]);

  await grids(window).nth(1).getByText('3').click();
  await expect(grids(window)).toHaveCount(1);
  expect(await textInEditor(window)).toContain('  | C | D |\n  |---|---|\n  | 3 | 4 |');

  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(nested);
  await app.close();
});
