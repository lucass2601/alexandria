// The book text in the reading view: Alexandria's own design, images, links and copying.
import { expect, test, type ElectronApplication, type Page, type Request } from '@playwright/test';
import { chapterFileName, type TestChapter, type TestEpub } from '../test-support/epub';
import {
  addBook,
  bookInLibrary,
  launchWithNewLibrary,
  removeTemporaryFolders,
  temporaryFolder,
} from './support';

test.afterEach(removeTemporaryFolders);

/** A PNG image of 1 × 1 pixels. */
const onePixelPng = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (character) => character.charCodeAt(0),
);

const mapSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="#2f5d8a"/>
</svg>
`;

/** A chapter long enough that the next one starts well below the visible area. */
function longChapter(title: string, extra: Partial<TestChapter> = {}): TestChapter {
  return {
    title,
    paragraphs: Array.from(
      { length: 40 },
      (_, index) => `${title}, Absatz ${String(index + 1)}: Es war einmal ein langer Text.`,
    ),
    ...extra,
  };
}

async function readBook(book: TestEpub): Promise<{ app: ElectronApplication; window: Page }> {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  await addBook(app, window, book);
  await bookInLibrary(window, book.title ?? '').click();
  await expect(window.getByRole('heading', { name: book.title })).toBeVisible();
  return { app, window };
}

/** The document of a section in the book text; `position` counts the book's files from 0. */
function bookSection(window: Page, position: number) {
  return window.locator('iframe').nth(position).contentFrame();
}

/** Replaces opening links in the system's browser: the main process only records them. */
async function recordLinksOpenedInBrowser(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { linksOpenedInBrowser: opened });
    shell.openExternal = (url) => {
      opened.push(url);
      return Promise.resolve();
    };
  });
}

function linksOpenedInBrowser(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(
    () => (globalThis as unknown as { linksOpenedInBrowser: string[] }).linksOpenedInBrowser,
  );
}

/** Runs a test step with an empty clipboard and gives the reader's clipboard back afterwards. */
async function withEmptyClipboard(app: ElectronApplication, step: () => Promise<void>) {
  const before = await app.evaluate(({ clipboard }) => clipboard.readText());
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  try {
    await step();
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before);
  }
}

/** The fonts of a document, as far as the test needs them (the e2e tests know no DOM types). */
interface DocumentWithFonts {
  fonts: Iterable<{ family: string; status: string }>;
}

/** Whether the document of an element has loaded the book font. Runs in the page. */
function hasLoadedTheBookFont(element: unknown): boolean {
  const { fonts } = (element as { ownerDocument: DocumentWithFonts }).ownerDocument;
  return [...fonts].some((font) => font.family.includes('Literata') && font.status === 'loaded');
}

function clipboardText(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

test('the book text appears in Alexandria’s design, whatever the book’s own fonts, colors and line spacing; its structure stays', async () => {
  const { app, window } = await launchWithNewLibrary(
    await temporaryFolder(),
    await temporaryFolder(),
  );
  // Every request to the internet, with how it ended: `loaded`, or why it failed.
  const internetRequests: string[] = [];
  const recordInternetRequest = (request: Request, outcome: string) => {
    if (/^https?:/.test(request.url())) internetRequests.push(`${outcome} ${request.url()}`);
  };
  window.on('requestfinished', (request) => {
    recordInternetRequest(request, 'loaded');
  });
  window.on('requestfailed', (request) => {
    recordInternetRequest(request, request.failure()?.errorText ?? 'failed');
  });
  await addBook(app, window, {
    identifier: 'urn:isbn:9783150000038',
    title: 'Buch mit eigener Gestaltung',
    resources: [
      {
        href: 'style.css',
        mediaType: 'text/css',
        content: `
@font-face { font-family: 'Buchschrift'; src: url(https://fonts.example.org/buchschrift.woff2); }
body { font-family: 'Buchschrift', 'Comic Sans MS', cursive; color: #c00000;
  background: #000080; font-size: 32px; line-height: 3; margin: 5em; }
p { font-size: 0.7em; line-height: 2.5; color: green; }
p.indented { text-indent: 2em; margin-left: 3em; }
`,
      },
    ],
    chapters: [
      {
        title: 'Gestaltetes Kapitel',
        paragraphs: ['Ein gewöhnlicher Absatz.'],
        head: '<link rel="stylesheet" type="text/css" href="style.css"/>',
        body: '<p class="indented">Eingerückt, mit <em>kursivem</em> und <strong>fettem</strong> Text.</p>',
      },
    ],
  });

  await bookInLibrary(window, 'Buch mit eigener Gestaltung').click();

  const section = bookSection(window, 0);
  const paragraph = section.getByText('Ein gewöhnlicher Absatz.');
  await expect(paragraph).toBeVisible();
  await expect(paragraph).toHaveCSS('font-family', /^"Literata Variable"/);
  await expect(paragraph).toHaveCSS('font-size', '20px');
  await expect(paragraph).toHaveCSS('line-height', '30px');
  await expect(paragraph).toHaveCSS('color', 'rgb(31, 31, 31)');
  await expect(section.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // The structure of the book stays: emphasis, headings, indentation.
  await expect(section.getByText('kursivem')).toHaveCSS('font-style', 'italic');
  await expect(section.getByText('fettem')).toHaveCSS('font-weight', '700');
  const heading = section.getByRole('heading', { name: 'Gestaltetes Kapitel' });
  await expect(heading).toHaveCSS('font-family', /^"Literata Variable"/);
  await expect(heading).toHaveCSS('font-size', '30px');
  const indented = section.getByText(/^Eingerückt/);
  await expect(indented).toHaveCSS('text-indent', '40px');
  await expect(indented).toHaveCSS('margin-left', '60px');
  // Literata comes with the app: it is loaded. The book's own web font is stopped by the
  // Content Security Policy before anything goes to the internet.
  await expect.poll(() => paragraph.evaluate(hasLoadedTheBookFont)).toBe(true);
  await expect
    .poll(() => internetRequests)
    .toEqual(['csp https://fonts.example.org/buchschrift.woff2']);
  await app.close();
});

test('images in the book are shown', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000045',
    title: 'Buch mit Bildern',
    resources: [
      { href: 'images/punkt.png', mediaType: 'image/png', content: onePixelPng },
      { href: 'images/karte.svg', mediaType: 'image/svg+xml', content: mapSvg },
    ],
    chapters: [
      {
        title: 'Kapitel mit Bildern',
        paragraphs: ['Zwei Bilder folgen.'],
        body: '<p><img src="images/punkt.png" alt="Punkt" width="40" height="40"/></p><p><img src="images/karte.svg" alt="Karte"/></p>',
      },
    ],
  });

  const section = bookSection(window, 0);
  const dot = section.getByRole('img', { name: 'Punkt' });
  const map = section.getByRole('img', { name: 'Karte' });
  await expect(dot).toBeVisible();
  await expect(map).toBeVisible();
  await expect(dot).toHaveJSProperty('naturalWidth', 1);
  await expect(map).toHaveJSProperty('naturalWidth', 200);
  await app.close();
});

test('internal links jump to their target in the book, in another chapter or the same one', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000052',
    title: 'Buch mit Verweisen',
    chapters: [
      {
        title: 'Erstes Kapitel',
        paragraphs: ['Am Anfang.'],
        body: `<p><a href="${chapterFileName(2)}#ziel">Zum Ziel im dritten Kapitel</a></p>
<p>Ein Satz mit Anmerkung<a href="#anmerkung-1">1</a>.</p>
${longChapter('Erstes Kapitel')
  .paragraphs.map((paragraph) => `<p>${paragraph}</p>`)
  .join('')}
<p id="anmerkung-1">Anmerkung 1: Das steht am Ende des Kapitels.</p>`,
      },
      longChapter('Zweites Kapitel'),
      longChapter('Drittes Kapitel', { body: '<p id="ziel">Hier ist das Ziel.</p>' }),
    ],
  });
  const first = bookSection(window, 0);
  const third = bookSection(window, 2);

  await first.getByRole('link', { name: '1', exact: true }).click();

  await expect(first.getByText('Anmerkung 1: Das steht am Ende des Kapitels.')).toBeInViewport();
  await expect(first.getByText('Am Anfang.')).not.toBeInViewport();

  await window
    .getByRole('navigation', { name: 'Inhaltsverzeichnis' })
    .getByRole('button', {
      name: 'Erstes Kapitel',
    })
    .click();
  await first.getByRole('link', { name: 'Zum Ziel im dritten Kapitel' }).click();

  await expect(third.getByText('Hier ist das Ziel.')).toBeInViewport();
  await expect(third.getByRole('heading', { name: 'Drittes Kapitel' })).not.toBeInViewport();
  await expect(
    window
      .getByRole('navigation', { name: 'Inhaltsverzeichnis' })
      .getByRole('button', { name: 'Drittes Kapitel' }),
  ).toHaveAttribute('aria-current', 'location');
  await app.close();
});

test('external http, https and mailto links open in the system’s browser; other schemes are ignored', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000069',
    title: 'Buch mit Links',
    chapters: [
      {
        title: 'Kapitel mit Links',
        paragraphs: ['Links folgen.'],
        body: `<p><a href="https://example.org/buch">Sichere Webseite</a></p>
<p><a href="http://example.org/alt">Alte Webseite</a></p>
<p><a href="mailto:leser@example.org">E-Mail</a></p>
<p><a href="file:///etc/hosts">Datei</a></p>
<p><a href="javascript:void(0)">Skript</a></p>
<p><a href="https://example.org/zuletzt" target="_top">Zuletzt</a></p>`,
      },
    ],
  });
  await recordLinksOpenedInBrowser(app);
  const appUrl = window.url();
  const section = bookSection(window, 0);

  for (const name of ['Sichere Webseite', 'Alte Webseite', 'E-Mail', 'Datei', 'Skript']) {
    await section.getByRole('link', { name }).click();
  }
  await section.getByRole('link', { name: 'Zuletzt' }).click();

  await expect.poll(() => linksOpenedInBrowser(app)).toContain('https://example.org/zuletzt');
  expect(await linksOpenedInBrowser(app)).toEqual([
    'https://example.org/buch',
    'http://example.org/alt',
    'mailto:leser@example.org',
    'https://example.org/zuletzt',
  ]);
  // Alexandria stays where it was.
  await expect(section.getByText('Links folgen.')).toBeVisible();
  expect(window.url()).toBe(appUrl);
  await app.close();
});

test('the window cannot be navigated away from the app', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000076',
    title: 'Buch zum Bleiben',
  });
  const appUrl = window.url();

  await window.evaluate("location.href = 'https://example.org/'");
  // A navigation that went through would replace the page within this time.
  await window.waitForTimeout(1000);

  // Asked through the main process: Playwright keeps waiting for the prevented navigation to
  // finish, so its locators would never resolve.
  const browserWindow = await app.browserWindow(window);
  const shown = await browserWindow.evaluate(
    async ({ webContents: contents }: Electron.BrowserWindow) => {
      return {
        url: contents.getURL(),
        loading: contents.isLoading(),
        heading: (await contents.executeJavaScript(
          'document.querySelector("h1")?.textContent',
        )) as unknown,
      };
    },
  );
  expect(shown).toEqual({ url: appUrl, loading: false, heading: 'Buch zum Bleiben' });
  await app.close();
});

test('text in the book can be copied with the keyboard shortcut', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000083',
    title: 'Buch zum Kopieren',
    text: 'Als Gregor Samsa eines Morgens erwachte.',
  });
  const text = bookSection(window, 0).getByText('Als Gregor Samsa eines Morgens erwachte.');

  await withEmptyClipboard(app, async () => {
    // Clicking into the book text first, as the reader does, puts the focus there.
    await text.click();
    await text.selectText();
    await window.keyboard.press('ControlOrMeta+C');

    await expect.poll(() => clipboardText(app)).toBe('Als Gregor Samsa eines Morgens erwachte.');
  });
  await app.close();
});

test('text in the book can be copied through the context menu', async () => {
  const { app, window } = await readBook({
    identifier: 'urn:isbn:9783150000090',
    title: 'Buch zum Kopieren',
    text: 'Als Gregor Samsa eines Morgens erwachte.',
  });
  // The context menu is a menu of the system; the test takes it instead of showing it.
  await app.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (this: Electron.Menu) {
      Object.assign(globalThis, { shownContextMenu: this });
    };
  });
  const text = bookSection(window, 0).getByText('Als Gregor Samsa eines Morgens erwachte.');

  await withEmptyClipboard(app, async () => {
    // Clicking into the book text first, as the reader does, puts the focus there.
    await text.click();
    await text.selectText();
    await text.click({ button: 'right' });

    await expect
      .poll(() =>
        app.evaluate(() =>
          (
            globalThis as unknown as { shownContextMenu?: Electron.Menu }
          ).shownContextMenu?.items.map((item) => item.label),
        ),
      )
      .toEqual(['Kopieren']);
    await app.evaluate(() => {
      const menu = (globalThis as unknown as { shownContextMenu: Electron.Menu }).shownContextMenu;
      menu.items.find((item) => item.label === 'Kopieren')?.click();
    });

    await expect.poll(() => clipboardText(app)).toBe('Als Gregor Samsa eines Morgens erwachte.');
  });
  await app.close();
});
