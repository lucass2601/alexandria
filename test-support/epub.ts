// Builds small EPUB files for tests: a ZIP with `mimetype`, `META-INF/container.xml` and an
// OPF package. Shared by the unit tests (Seam 1) and the end-to-end tests (Seam 2).
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

export interface TestEpub {
  /** The identifier the package names as unique. Without it the book has no identifier. */
  identifier?: string;
  /** Further identifiers that are not the unique one (e.g. an ISBN next to a UUID). */
  otherIdentifiers?: string[];
  title?: string;
  creators?: string[];
  /** Text of the only chapter. Different text gives a different file. */
  text?: string;
}

/** Builds an EPUB 3 file in memory. */
export function buildEpub(book: TestEpub): Uint8Array {
  return zipSync({
    // The mimetype comes first and uncompressed, as the EPUB container format requires.
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(containerXml),
    'OEBPS/content.opf': strToU8(packageXml(book)),
    'OEBPS/nav.xhtml': strToU8(navXhtml),
    'OEBPS/chapter-1.xhtml': strToU8(chapterXhtml(book.text ?? 'Es war einmal.')),
  });
}

/** Writes an EPUB file into the folder and returns its path. */
export async function writeEpub(folder: string, fileName: string, book: TestEpub): Promise<string> {
  const path = join(folder, fileName);
  await writeFile(path, buildEpub(book));
  return path;
}

const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

function packageXml({ identifier, otherIdentifiers = [], title, creators = [] }: TestEpub): string {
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
    <item id="chapter-1" href="chapter-1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="chapter-1"/>
  </spine>
</package>
`;
}

const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Inhalt</title></head>
  <body>
    <nav epub:type="toc"><ol><li><a href="chapter-1.xhtml">Kapitel 1</a></li></ol></nav>
  </body>
</html>
`;

function chapterXhtml(text: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Kapitel 1</title></head>
  <body><h1>Kapitel 1</h1><p>${escapeXml(text)}</p></body>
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
