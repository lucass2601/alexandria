// The spellcheck of the system, without real dictionaries: on Linux Electron loads them from the
// web, which the sandbox of the loop blocks. So these tests check what the app decides (the switch
// in the menu, which fields and which text may be checked, what the context menu offers for a word
// the main process reports as misspelled), not the red lines themselves.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  expect,
  test,
  type ElectronApplication,
  type JSHandle,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  editor,
  expectTextInEditor,
  noteFile,
  notePath,
  noteTree,
  readBookWithSavedNote,
} from './notes';
import {
  catchContextMenus,
  chooseInContextMenu,
  contextMenuItems,
  forgetContextMenu,
  launchApp,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/** The entry „Rechtschreibprüfung“ of the menu „Bearbeiten“: whether it is ticked. */
function isSpellcheckTickedInTheMenu(app: ElectronApplication): Promise<boolean | undefined> {
  return app.evaluate(
    ({ Menu }) =>
      Menu.getApplicationMenu()
        ?.items.find((menu) => menu.label === 'Bearbeiten')
        ?.submenu?.items.find((entry) => entry.label === 'Rechtschreibprüfung')?.checked,
  );
}

/** Chooses „Bearbeiten → Rechtschreibprüfung“, as the reader would with the mouse. */
async function chooseSpellcheckInTheMenu(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ Menu }) => {
    const entry = Menu.getApplicationMenu()
      ?.items.find((menu) => menu.label === 'Bearbeiten')
      ?.submenu?.items.find((candidate) => candidate.label === 'Rechtschreibprüfung');
    if (entry === undefined) throw new Error('No „Rechtschreibprüfung“ in „Bearbeiten“');
    // Typed as `Function` by Electron.
    (entry.click as () => void)();
  });
}

/** Whether the window's session checks the spelling with the system's spellchecker. */
function sessionChecksSpelling(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled());
}

/** What this machine remembers about the spellcheck in its app data folder. */
async function savedSpellcheck(appDataPath: string): Promise<unknown> {
  try {
    const settings = JSON.parse(await readFile(join(appDataPath, 'settings.json'), 'utf8')) as {
      spellcheck?: unknown;
    };
    return settings.spellcheck;
  } catch {
    return undefined;
  }
}

test('the spellcheck is on at the first start; „Bearbeiten → Rechtschreibprüfung“ turns it off and on at once, and each state is kept after a restart', async () => {
  const appDataPath = await temporaryFolder();
  const { app } = await launchWithNewLibrary(appDataPath, await temporaryFolder());
  expect(await isSpellcheckTickedInTheMenu(app)).toBe(true);
  expect(await sessionChecksSpelling(app)).toBe(true);

  await chooseSpellcheckInTheMenu(app);

  expect(await isSpellcheckTickedInTheMenu(app)).toBe(false);
  expect(await sessionChecksSpelling(app)).toBe(false);
  await expect.poll(() => savedSpellcheck(appDataPath)).toBe(false);
  await app.close();

  const restarted = await launchApp(appDataPath);
  await restarted.firstWindow();
  expect(await isSpellcheckTickedInTheMenu(restarted)).toBe(false);
  expect(await sessionChecksSpelling(restarted)).toBe(false);

  await chooseSpellcheckInTheMenu(restarted);

  expect(await isSpellcheckTickedInTheMenu(restarted)).toBe(true);
  expect(await sessionChecksSpelling(restarted)).toBe(true);
  await expect.poll(() => savedSpellcheck(appDataPath)).toBe(true);
  await restarted.close();

  const restartedAgain = await launchApp(appDataPath);
  await restartedAgain.firstWindow();
  expect(await isSpellcheckTickedInTheMenu(restartedAgain)).toBe(true);
  expect(await sessionChecksSpelling(restartedAgain)).toBe(true);
  await restartedAgain.close();
});

test('German and English are checked together where the system takes languages', async () => {
  test.skip(process.platform === 'darwin', 'macOS detects the language itself');
  const { app } = await launchWithNewLibrary(await temporaryFolder(), await temporaryFolder());

  const languages = await app.evaluate(({ session }) =>
    session.defaultSession.getSpellCheckerLanguages(),
  );

  expect(languages.some((code) => code === 'de' || code.startsWith('de-'))).toBe(true);
  expect(languages.some((code) => code === 'en' || code.startsWith('en-'))).toBe(true);
  await app.close();
});

/** The fields of the window the reader can type in, by name, and whether each may be checked. */
function fieldsAndSpellcheck(window: Page): Promise<Record<string, boolean>> {
  return window.locator('body').evaluate(fieldsAndSpellcheckIn);
}

/** Runs in the page; the e2e tests know no DOM types. */
function fieldsAndSpellcheckIn(body: unknown): Record<string, boolean> {
  interface Field {
    spellcheck: boolean;
    tagName: string;
    getAttribute: (name: string) => string | null;
  }
  const fields = (
    body as { querySelectorAll: (selector: string) => Iterable<Field> }
  ).querySelectorAll(
    'input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, [contenteditable=true]',
  );
  return Object.fromEntries(
    [...fields].map((field) => [
      field.getAttribute('aria-label') ?? field.tagName,
      field.spellcheck,
    ]),
  );
}

test('only the editor of a note may be checked, no other field of the app', async () => {
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, 'Gedanken zum Käfer');
  await catchContextMenus(app);

  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  await expect(window.getByRole('textbox', { name: 'Name der neuen Notiz' })).toBeFocused();
  expect(await fieldsAndSpellcheck(window)).toEqual({
    Notiz: true,
    'Name der neuen Notiz': false,
  });
  await window.getByRole('textbox', { name: 'Name der neuen Notiz' }).press('Escape');

  await noteTree(window).getByRole('button', { name: 'Gedanken' }).click({ button: 'right' });
  await chooseInContextMenu(app, 'Umbenennen');
  await expect(window.getByRole('textbox', { name: 'Neuer Name für ‚Gedanken‘' })).toBeFocused();
  expect(await fieldsAndSpellcheck(window)).toEqual({
    Notiz: true,
    'Neuer Name für ‚Gedanken‘': false,
  });
  await app.close();
});

/** Whether the spellcheck may check the text the editor shows, found by a piece of it. */
function mayBeChecked(window: Page, text: string): Promise<boolean> {
  return editor(window).evaluate(spellcheckOfText, text);
}

/** Runs in the page; the e2e tests know no DOM types. */
function spellcheckOfText(content: unknown, text: string): boolean {
  interface TextNode {
    data: string;
    parentElement: { spellcheck: boolean };
  }
  const { ownerDocument } = content as {
    ownerDocument: {
      createTreeWalker: (root: unknown, whatToShow: number) => { nextNode: () => unknown };
    };
  };
  // 4: NodeFilter.SHOW_TEXT.
  const walker = ownerDocument.createTreeWalker(content, 4);
  for (let node = walker.nextNode() as TextNode | null; node !== null;) {
    if (node.data.includes(text)) return node.parentElement.spellcheck;
    node = walker.nextNode() as TextNode | null;
  }
  throw new Error(`Not in the editor: ${text}`);
}

/** Puts the cursor at the end of the line of the editor that shows this text. */
async function writeInLineWith(window: Page, text: string): Promise<void> {
  await editor(window).getByText(text).click();
  await editor(window).press('End');
}

function grid(window: Page): Locator {
  return editor(window).getByRole('table');
}

test('code blocks, inline code and link addresses are left out of the spellcheck, the rest of the note is checked, also in the Markdown of a table', async () => {
  const note = [
    '# Überschrift mit Fehlre',
    '> Zitat mit Fehlre',
    '- Liste mit Fehlre',
    'Text mit `einCode` und [Linktext](https://example.org/einPfad) und <https://auto.example/einAuto>.',
    '',
    '```js',
    'const blockCode = 1;',
    '```',
    '',
    '    eingerückterCode',
    '',
    '| Spalte | `zellCode` |',
    '|---|---|',
    '| Zellwort | [Zelltext](zelle/einZellPfad.md) |',
  ].join('\n');
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, note);
  const fileBefore = await readFile(
    join(libraryPath, 'notes', 'Die Verwandlung', 'Gedanken.md'),
    'utf8',
  );

  await writeInLineWith(window, 'Linktext');
  for (const text of ['Überschrift mit Fehlre', 'Zitat mit Fehlre', 'Liste mit Fehlre']) {
    expect(await mayBeChecked(window, text), text).toBe(true);
  }
  expect(await mayBeChecked(window, 'Linktext')).toBe(true);
  for (const text of [
    'einCode',
    'https://example.org/einPfad',
    'https://auto.example/einAuto',
    'blockCode',
    'eingerückterCode',
  ]) {
    expect(await mayBeChecked(window, text), text).toBe(false);
  }

  // As a grid, the table shows no red lines: nothing there may be checked.
  await expect(grid(window)).toBeVisible();
  expect(
    await grid(window).evaluate((shown) => (shown as { spellcheck: boolean }).spellcheck),
  ).toBe(false);

  await editor(window).press('ControlOrMeta+End');
  await expect(grid(window)).toHaveCount(0);
  expect(await mayBeChecked(window, 'Zellwort')).toBe(true);
  expect(await mayBeChecked(window, 'Zelltext')).toBe(true);
  expect(await mayBeChecked(window, 'zellCode')).toBe(false);
  expect(await mayBeChecked(window, 'einZellPfad')).toBe(false);

  expect(await readFile(join(libraryPath, 'notes', 'Die Verwandlung', 'Gedanken.md'), 'utf8')).toBe(
    fileBefore,
  );
  await app.close();
});

/**
 * The text nodes of the editor that contain these words, as the page holds them. The red line under
 * a misspelled word hangs on its text node, and is gone with it.
 */
function textNodesWith(window: Page, words: readonly string[]): Promise<JSHandle> {
  return editor(window).evaluateHandle(textNodesIn, words);
}

/** Runs in the page; the e2e tests know no DOM types. */
function textNodesIn(content: unknown, words: readonly string[]): unknown[] {
  const { ownerDocument } = content as {
    ownerDocument: {
      createTreeWalker: (root: unknown, whatToShow: number) => { nextNode: () => unknown };
    };
  };
  // 4: NodeFilter.SHOW_TEXT.
  const walker = ownerDocument.createTreeWalker(content, 4);
  const nodes: { data: string }[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    nodes.push(node as { data: string });
  }
  return words.map((word) => nodes.find(({ data }) => data.includes(word)));
}

test('a word keeps its red line when the cursor comes into its formatted line and leaves it', async () => {
  const lines = [
    '# Titel mit Fehlera',
    'Ein **Fehlerb im Text**, ein _Fehlerc_, ein ~~Fehlerd~~ und [Fehlere](ziel.md).',
    '- Fehlerf in einer Liste',
    '- [ ] Fehlerg in einer Aufgabe',
    '> Fehlerh in einem Zitat mit **Fehleri**',
  ];
  const words = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((letter) => `Fehler${letter}`);
  const { app, window } = await readBookWithSavedNote(
    await temporaryFolder(),
    [...lines, '', 'Ende'].join('\n'),
  );
  // The cursor is at the end of the note: every line is shown formatted.
  await expect(editor(window).getByText('**')).toHaveCount(0);
  const before = await textNodesWith(window, words);

  // Through all lines and back, so that each shows its Markdown for a while.
  for (const key of ['ArrowUp', 'ArrowDown']) {
    for (let step = 0; step <= lines.length; step++) await editor(window).press(key);
    const now = await textNodesWith(window, words);
    const kept = await window.evaluate(
      ([one, other]) =>
        (one as unknown[]).map((node, index) => node === (other as unknown[])[index]),
      [before, now] as const,
    );
    expect(Object.fromEntries(words.map((word, index) => [word, kept[index]]))).toEqual(
      Object.fromEntries(words.map((word) => [word, true])),
    );
  }
  await app.close();
});

/** What the context menu offers in a text field when no word is misspelled. */
const editingItems = ['Ausschneiden', 'Kopieren', 'Einfügen', '—', 'Alles auswählen'];

/**
 * Takes the place of the system's spellchecker in the main process: from now on every right-click
 * reports this misspelled word with these suggestions; an empty word stands for a correct one.
 */
async function reportMisspelling(
  app: ElectronApplication,
  word: string,
  suggestions: string[] = [],
): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, reported) => {
      // Before the app's own listener, which gets the same parameters.
      BrowserWindow.getAllWindows()[0]?.webContents.prependListener(
        'context-menu',
        (_event, params) => {
          Object.assign(params, reported);
        },
      );
    },
    { misspelledWord: word, dictionarySuggestions: suggestions },
  );
}

/**
 * Right-clicks an emphasized word of the note. It is selected then, as a right-click on a word
 * with a red line selects it.
 */
async function rightClickEmphasized(window: Page, word: string): Promise<void> {
  // Not exactly the word: with the cursor in its line, the editor shows `**` around it.
  const shown = editor(window).getByText(word);
  await shown.dblclick();
  // The middle of both, which is in the word: a click on the element would hit the first `**`.
  await expect(shown).toHaveText(`**${word}**`);
  const box = await shown.boundingBox();
  if (box === null) throw new Error(`Not shown: ${word}`);
  await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
}

test('a right-click on a misspelled word offers at most five suggestions and „Zum Wörterbuch hinzufügen“ above the usual items; a suggestion replaces the word as an input that is saved and can be undone', async () => {
  const note = 'Ein **Fehlre** im Text.\n\nEnde';
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, note);
  await catchContextMenus(app);
  await reportMisspelling(app, 'Fehlre', [
    'Fehler',
    'Fehlte',
    'Fehle',
    'Fehlen',
    'Fehlern',
    'Lehre',
  ]);

  await rightClickEmphasized(window, 'Fehlre');

  await expect
    .poll(() => contextMenuItems(app))
    .toEqual([
      'Fehler',
      'Fehlte',
      'Fehle',
      'Fehlen',
      'Fehlern',
      'Zum Wörterbuch hinzufügen',
      '—',
      ...editingItems,
    ]);

  await chooseInContextMenu(app, 'Fehler');

  // The cursor is in the line, so it shows its Markdown.
  await expectTextInEditor(window, 'Ein **Fehler** im Text.\n\nEnde');
  await expect
    .poll(() => noteFile(libraryPath, 'Gedanken.md'))
    .toBe('Ein **Fehler** im Text.\n\nEnde');

  await editor(window).press('ControlOrMeta+z');

  await expectTextInEditor(window, note);
  await expect.poll(() => noteFile(libraryPath, 'Gedanken.md')).toBe(note);
  await app.close();
});

/** Replaces the dictionary of the session, which is also the system's: words are only recorded. */
async function recordWordsAddedToDictionary(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ session }) => {
    const added: string[] = [];
    Object.assign(globalThis, { wordsAddedToDictionary: added });
    session.defaultSession.addWordToSpellCheckerDictionary = (word) => {
      added.push(word);
      return true;
    };
  });
}

/** The words added to the dictionary since {@link recordWordsAddedToDictionary}. */
function wordsAddedToDictionary(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(
    () => (globalThis as unknown as { wordsAddedToDictionary: string[] }).wordsAddedToDictionary,
  );
}

/** The files of the library that contain this text. */
async function libraryFilesWith(libraryPath: string, text: string): Promise<string[]> {
  const entries = await readdir(libraryPath, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const contents = await Promise.all(files.map((file) => readFile(file, 'utf8')));
  return files.filter((_file, index) => contents[index]?.includes(text));
}

test('„Zum Wörterbuch hinzufügen“ is offered without suggestions, too, and adds the word to the dictionary of the system, not to the library', async () => {
  const note = 'Der Name **Samsa** im Text.\n\nEnde';
  const libraryPath = await temporaryFolder();
  const { app, window } = await readBookWithSavedNote(libraryPath, note);
  await catchContextMenus(app);
  await recordWordsAddedToDictionary(app);
  await reportMisspelling(app, 'Samsa');

  await rightClickEmphasized(window, 'Samsa');
  await expect
    .poll(() => contextMenuItems(app))
    .toEqual(['Zum Wörterbuch hinzufügen', '—', ...editingItems]);
  await chooseInContextMenu(app, 'Zum Wörterbuch hinzufügen');

  expect(await wordsAddedToDictionary(app)).toEqual(['Samsa']);
  await expectTextInEditor(window, note);
  // Closing writes whatever the app still holds back.
  await app.close();
  expect(await libraryFilesWith(libraryPath, 'Samsa')).toEqual([
    notePath(libraryPath, 'Gedanken.md'),
  ]);
  expect(await noteFile(libraryPath, 'Gedanken.md')).toBe(note);
});

test('the context menu stays as it is for a correct word and in the other fields of the app', async () => {
  const { app, window } = await readBookWithSavedNote(
    await temporaryFolder(),
    'Ein **Wort** im Text.\n\nEnde',
  );
  await catchContextMenus(app);

  // Nothing stands in for the spellchecker here: the field itself keeps it out.
  await window.getByRole('button', { name: 'Neue Notiz' }).click();
  const nameField = window.getByRole('textbox', { name: 'Name der neuen Notiz' });
  await nameField.pressSequentially('Fehlrr qxwv');
  await nameField.click({ button: 'right' });
  await expect.poll(() => contextMenuItems(app)).toEqual(editingItems);
  await nameField.press('Escape');

  await forgetContextMenu(app);
  await reportMisspelling(app, '');
  await rightClickEmphasized(window, 'Wort');
  await expect.poll(() => contextMenuItems(app)).toEqual(editingItems);
  await app.close();
});
