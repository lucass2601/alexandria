// Links in a note: the live preview shows their text, Ctrl/Cmd+click opens web pages in the
// system's browser and other notes of the note folder in the editor.
import { writeFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  editor,
  failToSave,
  linesInEditor,
  lossWarning,
  noteFile,
  notePath,
  noteTree,
  putIntoNoteFolder,
  readBook,
  saveStatus,
  textInEditor,
  unprotectNoteFolder,
} from './notes';
import {
  linksOpenedInBrowser,
  recordLinksOpenedInBrowser,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/**
 * Reads the book with the note at `path`, written outside Alexandria, open; the other files are
 * put into the note folder first. Links opened in the browser are only recorded.
 */
async function readNoteWithLinks(
  path: string,
  content: string,
  files: Record<string, string> = {},
) {
  const libraryPath = await temporaryFolder();
  const reading = await readBook(await temporaryFolder(), libraryPath);
  await recordLinksOpenedInBrowser(reading.app);
  for (const [file, fileContent] of Object.entries(files)) {
    await putIntoNoteFolder(libraryPath, file, fileContent);
  }
  await putIntoNoteFolder(libraryPath, path, content);
  const name = path.split('/').at(-1)?.replace(/\.md$/, '') ?? path;
  await noteTree(reading.window).getByRole('button', { name, exact: true }).click();
  await expect(openNoteName(reading.window)).toHaveText(path);
  await expect(linesInEditor(reading.window)).toHaveCount(content.split('\n').length);
  return { ...reading, libraryPath };
}

/** The link in the open note with the given text, as the live preview shows it. */
function link(window: Page, text: string): Locator {
  return editor(window).getByText(text, { exact: true });
}

/** Opens a link as the reader does: Ctrl+click, Cmd+click on macOS. */
async function openLink(window: Page, text: string): Promise<void> {
  await link(window, text).click({ modifiers: ['ControlOrMeta'] });
}

function openNoteName(window: Page): Locator {
  return window.locator('.workspace-head .note-name');
}

function noteNotFound(window: Page): Locator {
  return window.getByRole('status').filter({ hasText: 'Notiz nicht gefunden' });
}

/** Runs in the page; the e2e tests know no DOM types. */
function linkStyleOf(element: unknown): { color: string; decoration: string } {
  const { ownerDocument } = element as {
    ownerDocument: {
      defaultView: {
        getComputedStyle: (element: unknown) => { color: string; textDecorationLine: string };
      };
    };
  };
  const style = ownerDocument.defaultView.getComputedStyle(element);
  return { color: style.color, decoration: style.textDecorationLine };
}

test('a link shows only its text, its Markdown only on the line the reader writes in', async () => {
  const content = [
    'Siehe [das zweite Kapitel](kapitel-2.md) und [**Kafka**](https://example.org/kafka "Seite").',
    'Auch <https://example.org/kurz> geht.',
    'Ende',
  ].join('\n');
  const { app, window, libraryPath } = await readNoteWithLinks('Verweise.md', content);

  // Opened from the tree, the reader writes nowhere yet.
  expect(await textInEditor(window)).toBe(
    ['Siehe das zweite Kapitel und Kafka.', 'Auch https://example.org/kurz geht.', 'Ende'].join(
      '\n',
    ),
  );
  const linkStyle = await link(window, 'das zweite Kapitel').evaluate(linkStyleOf);
  const textStyle = await linesInEditor(window).nth(2).evaluate(linkStyleOf);
  expect(linkStyle.decoration).toBe('underline');
  expect(linkStyle.color).not.toBe(textStyle.color);

  await linesInEditor(window).nth(2).click();
  await expect(linesInEditor(window).nth(0)).toHaveText('Siehe das zweite Kapitel und Kafka.');

  // On the line the reader writes in, the link is Markdown and can be edited.
  await linesInEditor(window).nth(0).click();
  await expect(linesInEditor(window).nth(0)).toHaveText(content.split('\n')[0] ?? '');
  await linesInEditor(window).nth(2).click();
  await editor(window).press('End');
  await editor(window).pressSequentially(' [mehr](mehr.md)');
  await expect(linesInEditor(window).nth(2)).toHaveText('Ende [mehr](mehr.md)');
  await expect.poll(() => noteFile(libraryPath, 'Verweise.md')).toBe(`${content} [mehr](mehr.md)`);
  await linesInEditor(window).nth(0).click();
  await expect(linesInEditor(window).nth(2)).toHaveText('Ende mehr');
  await app.close();
});

test('a plain click on a link only puts the cursor there', async () => {
  const { app, window, libraryPath } = await readNoteWithLinks(
    'Verweise.md',
    ['Erst [Kapitel 2](kapitel-2.md)', 'dann [die Webseite](https://example.org/)'].join('\n'),
    { 'kapitel-2.md': 'Zweites Kapitel' },
  );

  await link(window, 'Kapitel 2').click();
  await expect(linesInEditor(window).nth(0)).toHaveText('Erst [Kapitel 2](kapitel-2.md)');
  await link(window, 'die Webseite').click();
  await expect(linesInEditor(window).nth(1)).toHaveText(
    'dann [die Webseite](https://example.org/)',
  );
  await editor(window).pressSequentially('!');

  await expect.poll(() => noteFile(libraryPath, 'Verweise.md')).toContain('!');
  await expect(openNoteName(window)).toHaveText('Verweise.md');
  expect(await linksOpenedInBrowser(app)).toEqual([]);
  await app.close();
});

test('Ctrl/Cmd+click opens http, https and mailto links in the system’s browser; other schemes are ignored', async () => {
  const { app, window } = await readNoteWithLinks(
    'Verweise.md',
    [
      '[Sichere Webseite](https://example.org/buch?seite=2#oben)',
      '[Alte Webseite](<http://example.org/alt>)',
      '[E-Mail](mailto:leser@example.org)',
      '[Datei](file:///etc/hosts)',
      '[Skript](javascript:void(0))',
      '<https://example.org/kurz>',
      '[Zuletzt](https://example.org/zuletzt)',
    ].join('\n'),
  );

  for (const text of ['Sichere Webseite', 'Alte Webseite', 'E-Mail', 'Datei', 'Skript']) {
    await openLink(window, text);
  }
  await openLink(window, 'https://example.org/kurz');
  await openLink(window, 'Zuletzt');

  await expect.poll(() => linksOpenedInBrowser(app)).toContain('https://example.org/zuletzt');
  expect(await linksOpenedInBrowser(app)).toEqual([
    'https://example.org/buch?seite=2#oben',
    'http://example.org/alt',
    'mailto:leser@example.org',
    'https://example.org/kurz',
    'https://example.org/zuletzt',
  ]);
  await expect(openNoteName(window)).toHaveText('Verweise.md');
  await app.close();
});

test('Ctrl/Cmd+click on a link to another note opens it, also with %20, ../ and an anchor', async () => {
  const { app, window, libraryPath } = await readNoteWithLinks(
    'Teil 1/Anfang.md',
    [
      'Weiter mit [Kapitel 2](../Teil%202/kapitel-2.md#mitte).',
      'Oder [Kapitel 3](<../Teil 2/Kapitel 3.md>).',
      'Oder [daneben](./Notizen.md).',
    ].join('\n'),
    {
      'Teil 2/kapitel-2.md': 'Zweites Kapitel',
      'Teil 2/Kapitel 3.md': 'Drittes Kapitel',
      'Teil 1/Notizen.md': 'Notizen daneben',
    },
  );

  // Input not saved yet is saved first, as when the reader clicks a note in the tree.
  await editor(window).click();
  await editor(window).press('ControlOrMeta+End');
  await editor(window).pressSequentially(' Neu');
  await expect(saveStatus(window)).toHaveText('● Ungespeichert');
  await openLink(window, 'Kapitel 2');

  await expect(openNoteName(window)).toHaveText('Teil 2/kapitel-2.md');
  await expect(linesInEditor(window)).toHaveText(['Zweites Kapitel']);
  expect(await noteFile(libraryPath, 'Teil 1', 'Anfang.md')).toMatch(/\(\.\/Notizen\.md\)\. Neu$/);

  await noteTree(window).getByRole('button', { name: 'Anfang', exact: true }).click();
  await openLink(window, 'Kapitel 3');
  await expect(openNoteName(window)).toHaveText('Teil 2/Kapitel 3.md');
  await expect(linesInEditor(window)).toHaveText(['Drittes Kapitel']);

  await noteTree(window).getByRole('button', { name: 'Anfang', exact: true }).click();
  await openLink(window, 'daneben');
  await expect(openNoteName(window)).toHaveText('Teil 1/Notizen.md');
  await expect(linesInEditor(window)).toHaveText(['Notizen daneben']);
  expect(await linksOpenedInBrowser(app)).toEqual([]);
  await app.close();
});

test('a link to a missing note tells „Notiz nicht gefunden“ for a moment and leaves the note open', async () => {
  const { app, window } = await readNoteWithLinks(
    'Verweise.md',
    'Siehe [das fehlende Kapitel](Teil%202/fehlt.md#anfang).',
  );

  await openLink(window, 'das fehlende Kapitel');

  await expect(noteNotFound(window)).toBeVisible();
  await expect(openNoteName(window)).toHaveText('Verweise.md');
  await expect(linesInEditor(window)).toHaveText(['Siehe das fehlende Kapitel.']);
  await expect(noteNotFound(window)).toBeHidden({ timeout: 6000 });
  await app.close();
});

test('links out of the note folder and to other kinds of files open nothing', async () => {
  const { app, window, libraryPath } = await readNoteWithLinks(
    'Verweise.md',
    [
      '[nach oben](../Fremd.md)',
      '[ganz woanders](/etc/hosts.md)',
      '[Bild](karte.png)',
      '[Text](liste.txt)',
      '[Ordner](Teil%201)',
    ].join('\n'),
    { 'karte.png': 'kein echtes Bild', 'liste.txt': 'Liste', 'Teil 1/Innen.md': 'Innen' },
  );
  // A note beside the note folder: it exists, but belongs to no note folder.
  await writeFile(notePath(libraryPath, '..', 'Fremd.md'), 'Fremd');

  for (const text of ['nach oben', 'ganz woanders', 'Bild', 'Text', 'Ordner']) {
    await openLink(window, text);
  }
  // Opening would have shown within this time.
  await window.waitForTimeout(500);

  await expect(noteNotFound(window)).toHaveCount(0);
  await expect(openNoteName(window)).toHaveText('Verweise.md');
  expect(await linksOpenedInBrowser(app)).toEqual([]);
  await app.close();
});

test('a link to another note warns first if the input in the open note would get lost', async () => {
  const { app, window, libraryPath } = await readNoteWithLinks(
    'Verweise.md',
    'Siehe [Kapitel 2](kapitel-2.md).',
    { 'kapitel-2.md': 'Zweites Kapitel' },
  );
  try {
    await failToSave(libraryPath, window);

    await openLink(window, 'Kapitel 2');
    await expect(lossWarning(window)).toBeVisible();
    await lossWarning(window).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(openNoteName(window)).toHaveText('Verweise.md');
    await expect(linesInEditor(window)).toHaveText([/^Siehe .*Kapitel 2.*\. und mehr$/]);

    await openLink(window, 'Kapitel 2');
    await lossWarning(window).getByRole('button', { name: 'Trotzdem öffnen' }).click();
    await expect(openNoteName(window)).toHaveText('kapitel-2.md');
  } finally {
    await unprotectNoteFolder(libraryPath);
  }
  await app.close();
});
