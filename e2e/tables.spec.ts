import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  changeOutside,
  editor,
  expectTextInEditor,
  linesInEditor,
  noteFile,
  noteTree,
  putIntoNoteFolder,
  readBook,
  saveStatus,
  textInEditor,
} from './notes';
import { imageInNote, png, widthOfFile } from './images';
import {
  linksOpenedInBrowser,
  recordLinksOpenedInBrowser,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/**
 * Reads a book with the note `Tabelle.md`, written by another program, open; the other files are
 * put into the note folder first.
 */
async function readNoteWithTable(content: string, files: Record<string, Buffer | string> = {}) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  for (const [path, file] of Object.entries(files)) {
    await putIntoNoteFolder(libraryPath, path, file);
  }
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

test('a table appears as a grid whether its lines end in spaces or in a line break of Windows', async () => {
  const note = [
    'Ein Absatz gleich über der Tabelle',
    '| Figur | Rolle |  ',
    '|---|---| ',
    '| Gregor | Sohn |\t',
    '| Grete | ',
    '',
    'Nachher',
  ].join('\n');
  const windowsNote = note.replace(/[ \t]*\n/g, '\r\n');
  for (const content of [note, windowsNote]) {
    const { app, window, libraryPath } = await readNoteWithTable(content);
    await expect(grids(window)).toHaveCount(1);
    expect(await cellsOf(grids(window))).toEqual([
      ['Figur', 'Rolle'],
      ['Gregor', 'Sohn'],
      ['Grete', ''],
    ]);

    // A cell the row does not have: what the reader types goes before the space at its end.
    await grids(window).getByRole('row').nth(2).getByRole('cell').nth(1).click();
    await window.keyboard.type('Tochter');
    const changed = content.replace('| Grete |', '| Grete |Tochter');
    await expect.poll(() => noteFile(libraryPath, 'Tabelle.md')).toBe(changed);
    await app.close();
  }
});

test('a delimiter row with text after its last | makes no table', async () => {
  const note = '| Figur | Rolle |\n|---|---| Text\n| Gregor | Sohn |';
  const { app, window } = await readNoteWithTable(note);
  await expectTextInEditor(window, note);
  await expect(grids(window)).toHaveCount(0);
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

test('text in the cells appears formatted like the rest of the note, without its Markdown characters', async () => {
  const formatted = 'Mit **fett**, _schräg_, ~~gestrichen~~, `Code` und [Verweis](verweis.md).';
  const note = [
    formatted,
    '',
    '| **Figur** | Text |',
    '|---|---|',
    `| Gregor | ${formatted} |`,
    '| Grete | **fett und _schräg_** und [**Kafka** lesen](kafka.md) |',
    '| Vater | `a \\| b` und **c \\| d** und \\*kein Sternchen\\* |',
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(note);
  const grid = grids(window);
  await expect(grid).toHaveCount(1);

  expect(await cellsOf(grid)).toEqual([
    ['Figur', 'Text'],
    ['Gregor', 'Mit fett, schräg, gestrichen, Code und Verweis.'],
    ['Grete', 'fett und schräg und Kafka lesen'],
    // Escapes other than `\|` stay as they are, as in the rest of the note.
    ['Vater', 'a | b und c | d und \\*kein Sternchen\\*'],
  ]);

  // Each looks the same in the cell as in the line of text.
  const line = linesInEditor(window).first();
  const cell = grid.getByRole('cell').nth(1);
  for (const text of ['fett', 'schräg', 'gestrichen', 'Code', 'Verweis']) {
    const inLine = await line.getByText(text, { exact: true }).evaluate(textStyleOf);
    expect(await cell.getByText(text, { exact: true }).evaluate(textStyleOf)).toEqual(inLine);
    expect(inLine).not.toEqual(await line.evaluate(textStyleOf));
  }
  // Code with a `|` in it is one piece, not cut in two where the backslash is hidden.
  await expect(grid.getByText('a | b', { exact: true })).toHaveCSS('font-family', /monospace$/);

  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(note);
  await app.close();
});

/** What sets formatted text off from plain text. Runs in the page. */
function textStyleOf(element: unknown): Record<string, string> {
  const { ownerDocument } = element as {
    ownerDocument: {
      defaultView: { getComputedStyle: (element: unknown) => Record<string, string> };
    };
  };
  const style = ownerDocument.defaultView.getComputedStyle(element);
  return Object.fromEntries(
    [
      'fontWeight',
      'fontStyle',
      'fontFamily',
      'fontSize',
      'textDecorationLine',
      'color',
      'backgroundColor',
    ].map((property) => [property, style[property] ?? '']),
  );
}

test('Ctrl/Cmd+click opens a link in a cell, a plain click opens nothing', async () => {
  const note = [
    'Vorher',
    '',
    '| Was | Wo |',
    '|---|---|',
    '| Web | [Seite](https://example.org/a\\|b) und <https://example.org/kurz> |',
    '| Notiz | erst [das **zweite** Kapitel](Teil%202/kapitel-2.md) |',
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(note, {
    'Teil 2/kapitel-2.md': 'Zweites Kapitel',
  });
  await recordLinksOpenedInBrowser(app);
  const openNoteName = window.locator('.workspace-head .note-name');
  const grid = grids(window);

  // A plain click shows the Markdown of the table, as a click beside the link does.
  for (const text of ['Seite', 'zweite']) {
    await grid.getByText(text, { exact: true }).click();
    await expectTextInEditor(window, note);
    await linesInEditor(window).first().click();
    await expect(grid).toHaveCount(1);
  }

  // The table moves down by a line: its links still lead where they did.
  await editor(window).press('Enter');
  await grid.getByText('Seite', { exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await grid
    .getByText('https://example.org/kurz', { exact: true })
    .click({ modifiers: ['ControlOrMeta'] });
  await expect
    .poll(() => linksOpenedInBrowser(app))
    .toEqual(['https://example.org/a|b', 'https://example.org/kurz']);
  await expect(grid).toHaveCount(1);
  await expect(openNoteName).toHaveText('Tabelle.md');

  await grid.getByText('zweite', { exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await expect(openNoteName).toHaveText('Teil 2/kapitel-2.md');
  await expect(linesInEditor(window)).toHaveText(['Zweites Kapitel']);

  // Only the line break typed above changed the file.
  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(note.replace('Vorher\n', 'Vorher\n\n'));
  await app.close();
});

test('a click in a cell puts the cursor at the end of its text in the Markdown', async () => {
  const note = [
    'Vorher',
    '',
    '| Figur | **Alter** | Rolle   | Ort |',
    '|:------|----------:|:-------:|-----|',
    '| Gregor | 25 | Sohn \\| Bruder   | **Zimmer** |',
    '| Grete | |    ||',
    '|Vater|50|',
    '',
    'Nachher',
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(note);
  const grid = grids(window);
  const row = (index: number) => grid.getByRole('row').nth(index);

  // Where the reader clicks, and the line of the note with the cursor (▮) after it.
  const clicks: [cell: Locator, line: string][] = [
    [row(0).getByRole('columnheader').nth(0), '| Figur▮ | **Alter** | Rolle   | Ort |'],
    [row(0).getByRole('columnheader').nth(1), '| Figur | **Alter**▮ | Rolle   | Ort |'],
    [row(1).getByRole('cell').nth(0), '| Gregor▮ | 25 | Sohn \\| Bruder   | **Zimmer** |'],
    [row(1).getByRole('cell').nth(2), '| Gregor | 25 | Sohn \\| Bruder▮   | **Zimmer** |'],
    [row(1).getByRole('cell').nth(3), '| Gregor | 25 | Sohn \\| Bruder   | **Zimmer**▮ |'],
    // Empty cells: after the space that sets the text off from the `|`, if there is one.
    [row(2).getByRole('cell').nth(1), '| Grete | ▮|    ||'],
    [row(2).getByRole('cell').nth(2), '| Grete | | ▮   ||'],
    [row(2).getByRole('cell').nth(3), '| Grete | |    |▮|'],
    // Cells the row does not have in the Markdown: at the end of its line.
    [row(3).getByRole('cell').nth(2), '|Vater|50|▮'],
    [row(3).getByRole('cell').nth(3), '|Vater|50|▮'],
  ];
  for (const [cell, line] of clicks) {
    await cell.click();
    // The click itself changes nothing, it only shows the Markdown of the table.
    await expectTextInEditor(window, note);
    await expect(editor(window)).toBeFocused();

    // What the reader types next tells where the cursor is.
    await window.keyboard.type('▮');
    await expectTextInEditor(window, note.replace(line.replace('▮', ''), line));
    await editor(window).press('Backspace');
    await linesInEditor(window).getByText('Nachher').click();
    await expect(grid).toHaveCount(1);
  }

  // The table moves down by a line: the cells still lead to their text.
  await linesInEditor(window).first().click();
  await editor(window).press('Enter');
  await row(1).getByRole('cell').nth(1).click();
  await window.keyboard.type(' Jahre');
  const changed = note.replace('Vorher', 'Vorher\n').replace('25', '25 Jahre');
  await expectTextInEditor(window, changed);
  await expect.poll(() => noteFile(libraryPath, 'Tabelle.md')).toBe(changed);

  // With Shift, the selection reaches to the end of the text, as with a click on a line.
  await linesInEditor(window).getByText('Nachher').click();
  await editor(window).press('End');
  await row(3)
    .getByRole('cell')
    .nth(0)
    .click({ modifiers: ['Shift'] });
  await window.keyboard.type('▮');
  await expectTextInEditor(window, changed.replace(/(?<=\|Vater)[^]*/, '▮'));
  await app.close();
});

test('a click in a cell of a table in a quote or a list item puts the cursor there, too', async () => {
  const note = [
    '> | A | B |',
    '> |---|---|',
    '> | eins | zwei |',
    '',
    '- Eintrag',
    '',
    '  | C | D |',
    '  |---|---|',
    '  | drei | vier |',
    '',
    'Ende',
  ].join('\n');
  const { app, window } = await readNoteWithTable(note);
  await expect(grids(window)).toHaveCount(2);

  await grids(window).getByText('eins').click();
  await window.keyboard.type('▮');
  await expect.poll(() => textInEditor(window)).toContain('> | eins▮ | zwei |');
  await editor(window).press('Backspace');

  await grids(window).getByText('vier').click();
  await window.keyboard.type('▮');
  await expect.poll(() => textInEditor(window)).toContain('  | drei | vier▮ |');
  await app.close();
});

test('after a click in a cell of a long table, the line with the cursor is in view', async () => {
  const rows = Array.from({ length: 300 }, (_, row) => `| Wort ${String(row + 1)} | Bedeutung |`);
  const note = ['Vorher', '', '| Wort | Bedeutung |', '|---|---|', ...rows, '', 'Nachher'];
  const { app, window } = await readNoteWithTable(note.join('\n'));
  await expect(grids(window)).toHaveCount(1);

  // Rows of the grid are higher than lines: the Markdown of the row is further up than the click.
  // First without the focus in the editor, then with it.
  for (const text of ['Wort 150', 'Wort 140']) {
    const cell = grids(window).getByText(text, { exact: true });
    await cell.scrollIntoViewIfNeeded();
    await cell.click();
    await expect(grids(window)).toHaveCount(0);
    await expect(linesInEditor(window).getByText(`| ${text} |`)).toBeInViewport();

    await editor(window).press('ControlOrMeta+Home');
    await expect(grids(window)).toHaveCount(1);
  }
  await app.close();
});

test('an image in a cell appears like in the rest of the note, and anew after its file changed', async () => {
  const note = ['| Ort | Karte |', '|---|---|', '| Prag | ![Karte](karte.png) |'].join('\n');
  const { app, window, libraryPath } = await readNoteWithTable(note, { 'karte.png': png(40, 30) });

  await expect(grids(window).getByRole('img', { name: 'Karte' })).toBeVisible();
  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(40);
  await putIntoNoteFolder(libraryPath, 'karte.png', png(60, 30));
  await expect.poll(() => widthOfFile(imageInNote(window, 'Karte'))).toBe(60);

  expect(await noteFile(libraryPath, 'Tabelle.md')).toBe(note);
  await app.close();
});
