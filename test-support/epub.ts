// Builds small EPUB files for tests: a ZIP with `mimetype`, `META-INF/container.xml` and an
// OPF package. Shared by the unit tests (Seam 1) and the end-to-end tests (Seam 2).
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';

export interface TestEpub {
  /** The identifier the package names as unique. Without it the book has no identifier. */
  identifier?: string;
  /** Further identifiers that are not the unique one (e.g. an ISBN next to a UUID). */
  otherIdentifiers?: string[];
  title?: string;
  creators?: string[];
  /** Text of the only chapter, if `chapters` is not given. Different text gives a different file. */
  text?: string;
  /** The chapters, each in its own file and listed in the table of contents. */
  chapters?: TestChapter[];
  /** Further files of the book, such as images and style sheets, listed in the manifest. */
  resources?: TestResource[];
  /**
   * Entries of the ZIP file by their path from its root (e.g. `META-INF/rights.xml`), added or
   * replacing what the book would have there; `null` leaves an entry out. For broken and
   * copy-protected books.
   */
  zipEntries?: Record<string, string | Uint8Array | null>;
}

/** A file of the book that is not a chapter. */
export interface TestResource {
  /** Path inside the package folder, as chapters refer to it (e.g. `images/map.png`). */
  href: string;
  mediaType: string;
  content: string | Uint8Array;
}

export interface TestChapter {
  /** Heading of the chapter and its entry in the table of contents. */
  title: string;
  paragraphs: string[];
  /** JavaScript placed in the chapter as an inline script. */
  script?: string;
  /** XHTML placed in the chapter's head, e.g. a link to a style sheet. */
  head?: string;
  /** XHTML placed in the chapter's body after the paragraphs, e.g. images or links. */
  body?: string;
}

const fixedEntryTime = new Date(2026, 0, 1);

/** Builds an EPUB 3 file in memory. */
export function buildEpub(book: TestEpub): Uint8Array {
  const chapters = book.chapters ?? [
    { title: 'Kapitel 1', paragraphs: [book.text ?? 'Es war einmal.'] },
  ];
  const entries: Record<string, string | Uint8Array | null> = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': containerXml,
    'OEBPS/content.opf': packageXml(book, chapters),
    'OEBPS/nav.xhtml': navXhtml(chapters),
    ...Object.fromEntries(
      chapters.map((chapter, index) => [`OEBPS/${chapterFileName(index)}`, chapterXhtml(chapter)]),
    ),
    ...Object.fromEntries(
      (book.resources ?? []).map(({ href, content }) => [`OEBPS/${href}`, content]),
    ),
    ...book.zipEntries,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(entries).flatMap(([path, content]) => {
        if (content === null) return [];
        const bytes = typeof content === 'string' ? strToU8(content) : content;
        // The mimetype comes first and uncompressed, as the EPUB container format requires.
        return [[path, path === 'mimetype' ? [bytes, { level: 0 }] : bytes]];
      }),
    ),
    // A fixed time for every entry: the same book gives the same file, byte for byte, whenever
    // it is built, so that tests of fingerprints never depend on the clock.
    { mtime: fixedEntryTime },
  );
}

/** Writes an EPUB file into the folder and returns its path. */
export async function writeEpub(folder: string, fileName: string, book: TestEpub): Promise<string> {
  const path = join(folder, fileName);
  await writeFile(path, buildEpub(book));
  return path;
}

/**
 * Writes an EPUB as a folder with the files that otherwise lie in the ZIP, as Apple Books keeps
 * its books, and returns its path.
 */
export async function writeEpubFolder(
  folder: string,
  folderName: string,
  book: TestEpub,
): Promise<string> {
  const epubFolder = join(folder, folderName);
  await mkdir(epubFolder);
  for (const [path, content] of Object.entries(unzipSync(buildEpub(book)))) {
    const file = join(epubFolder, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return epubFolder;
}

/**
 * Writes an EPUB whose folder was zipped as a whole on a Mac, with the entries macOS adds, and
 * returns its path: everything lies in a folder instead of at the root of the ZIP file.
 */
export async function writeZippedEpubFolder(
  folder: string,
  fileName: string,
  book: TestEpub,
): Promise<string> {
  const path = join(folder, fileName);
  const files = Object.entries(unzipSync(buildEpub(book)));
  const entries = {
    [`${fileName}/`]: new Uint8Array(),
    ...Object.fromEntries(files.map(([name, content]) => [`${fileName}/${name}`, content])),
    [`${fileName}/.DS_Store`]: strToU8('Fensterposition'),
    [`${fileName}/._mimetype`]: strToU8('Dateiattribute'),
    [`__MACOSX/${fileName}/._mimetype`]: strToU8('Dateiattribute'),
  };
  await writeFile(path, zipSync(entries));
  return path;
}

const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

/** The file name of a chapter in the package folder, for links between chapters. */
export function chapterFileName(index: number): string {
  return `chapter-${String(index + 1)}.xhtml`;
}

function packageXml(
  { identifier, otherIdentifiers = [], title, creators = [], resources = [] }: TestEpub,
  chapters: TestChapter[],
): string {
  const metadata = [
    ...otherIdentifiers.map((other) => `<dc:identifier>${escapeXml(other)}</dc:identifier>`),
    identifier === undefined
      ? ''
      : `<dc:identifier id="book-id">${escapeXml(identifier)}</dc:identifier>`,
    title === undefined ? '' : `<dc:title>${escapeXml(title)}</dc:title>`,
    ...creators.map((creator) => `<dc:creator>${escapeXml(creator)}</dc:creator>`),
    '<dc:language>de</dc:language>',
    '<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>',
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    ${metadata.filter((line) => line !== '').join('\n    ')}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    ${chapters
      .map((chapter, index) => {
        const properties = chapter.script === undefined ? '' : ' properties="scripted"';
        return `<item id="chapter-${String(index + 1)}" href="${chapterFileName(index)}" media-type="application/xhtml+xml"${properties}/>`;
      })
      .join('\n    ')}
    ${resources
      .map(
        ({ href, mediaType }, index) =>
          `<item id="resource-${String(index + 1)}" href="${escapeXml(href)}" media-type="${mediaType}"/>`,
      )
      .join('\n    ')}
  </manifest>
  <spine>
    ${chapters.map((_, index) => `<itemref idref="chapter-${String(index + 1)}"/>`).join('\n    ')}
  </spine>
</package>
`;
}

function navXhtml(chapters: TestChapter[]): string {
  const entries = chapters.map(
    (chapter, index) =>
      `<li><a href="${chapterFileName(index)}">${escapeXml(chapter.title)}</a></li>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Inhalt</title></head>
  <body>
    <nav epub:type="toc"><ol>${entries.join('')}</ol></nav>
  </body>
</html>
`;
}

function chapterXhtml({ title, paragraphs, script, head = '', body = '' }: TestChapter): string {
  const scriptElement = script === undefined ? '' : `<script><![CDATA[${script}]]></script>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink">
  <head><title>${escapeXml(title)}</title>${head}</head>
  <body>
    <h1>${escapeXml(title)}</h1>
    ${paragraphs.map((paragraph) => `<p>${escapeXml(paragraph)}</p>`).join('\n    ')}
    ${body}
    ${scriptElement}
  </body>
</html>
`;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
