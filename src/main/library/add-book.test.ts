// The special cases of adding a book: files that are no EPUB or copy-protected, the same file
// again, another file of a book already in the library, and EPUBs that are folders.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildEpub, type TestEpub } from '../../../test-support/epub';
import {
  contentOf,
  epubFile,
  epubFolder,
  fingerprintOf,
  machine,
  startOn,
  temporaryFolder,
  zippedEpubFolder,
} from './test-support';

const zauberberg: TestEpub = {
  identifier: 'urn:isbn:9783596294312',
  title: 'Der Zauberberg',
  creators: ['Thomas Mann'],
};

/** A machine with a new library, and the folders whose content tests compare. */
async function machineWithNewLibrary() {
  const appDataPath = await temporaryFolder();
  const libraryPath = await temporaryFolder();
  const library = startOn(appDataPath);
  await library.createNewLibrary(libraryPath);
  return { library, libraryPath, appDataPath };
}

const encryptionNamespaces =
  'xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"';

/** An `encryption.xml` that encrypts each file with the given algorithm. */
function encryptionXml(encrypted: { algorithm: string; path: string }[]): string {
  const entries = encrypted.map(
    ({ algorithm, path }) => `
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="${algorithm}"/>
    <enc:CipherData><enc:CipherReference URI="${path}"/></enc:CipherData>
  </enc:EncryptedData>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<encryption ${encryptionNamespaces}>${entries.join('')}
</encryption>
`;
}

const idpfFontObfuscation = 'http://www.idpf.org/2008/embedding';
const adobeFontObfuscation = 'http://ns.adobe.com/pdf/enc#RC';
const aes128 = 'http://www.w3.org/2001/04/xmlenc#aes128-cbc';

/** A book with an embedded font, so that it has something to obfuscate. */
const withFont: TestEpub = {
  ...zauberberg,
  resources: [
    { href: 'fonts/serif.otf', mediaType: 'font/otf', content: new Uint8Array([1, 2, 3, 4]) },
  ],
};

describe('add book: format not supported', () => {
  it('refuses a file that is no ZIP file and changes nothing', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const folder = await temporaryFolder();
    const file = join(folder, 'buch.epub');
    await writeFile(file, 'Das ist kein Buch.');
    const before = await contentOf(libraryPath, appDataPath, folder);

    expect(await library.addBook(file)).toEqual({ status: 'unsupportedFormat' });

    expect(await contentOf(libraryPath, appDataPath, folder)).toEqual(before);
  });

  it.each<[string, TestEpub['zipEntries']]>([
    ['without mimetype', { mimetype: null }],
    ['with another mimetype', { mimetype: 'application/zip' }],
    ['without container.xml', { 'META-INF/container.xml': null }],
    ['without package', { 'OEBPS/content.opf': null }],
    ['with an unreadable package', { 'OEBPS/content.opf': '<html>kein Paket</html>' }],
  ])('refuses a ZIP file %s and changes nothing', async (_, zipEntries) => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const file = await epubFile({ ...zauberberg, zipEntries });
    const before = await contentOf(libraryPath, appDataPath, dirname(file));

    expect(await library.addBook(file)).toEqual({ status: 'unsupportedFormat' });

    expect(await contentOf(libraryPath, appDataPath, dirname(file))).toEqual(before);
    expect(await library.listBooks()).toEqual([]);
  });
});

describe('add book: copy protection', () => {
  it('refuses an EPUB with rights.xml and changes nothing', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const file = await epubFile({
      ...zauberberg,
      zipEntries: { 'META-INF/rights.xml': '<rights xmlns="http://ns.adobe.com/adept"/>' },
    });
    const before = await contentOf(libraryPath, appDataPath, dirname(file));

    expect(await library.addBook(file)).toEqual({ status: 'copyProtected' });

    expect(await contentOf(libraryPath, appDataPath, dirname(file))).toEqual(before);
    expect(await library.listBooks()).toEqual([]);
  });

  it('refuses an EPUB whose encryption.xml encrypts its content', async () => {
    const { library } = await machineWithNewLibrary();
    const file = await epubFile({
      ...zauberberg,
      zipEntries: {
        'META-INF/encryption.xml': encryptionXml([
          { algorithm: aes128, path: 'OEBPS/chapter-1.xhtml' },
        ]),
      },
    });

    expect(await library.addBook(file)).toEqual({ status: 'copyProtected' });
    expect(await library.listBooks()).toEqual([]);
  });

  it('refuses an EPUB that obfuscates fonts but also encrypts content', async () => {
    const { library } = await machineWithNewLibrary();
    const file = await epubFile({
      ...withFont,
      zipEntries: {
        'META-INF/encryption.xml': encryptionXml([
          { algorithm: idpfFontObfuscation, path: 'OEBPS/fonts/serif.otf' },
          { algorithm: aes128, path: 'OEBPS/chapter-1.xhtml' },
        ]),
      },
    });

    expect(await library.addBook(file)).toEqual({ status: 'copyProtected' });
  });

  it('refuses an EPUB whose encryption.xml cannot be read', async () => {
    const { library } = await machineWithNewLibrary();
    const file = await epubFile({
      ...zauberberg,
      zipEntries: { 'META-INF/encryption.xml': '<encryption' },
    });

    expect(await library.addBook(file)).toEqual({ status: 'copyProtected' });
  });

  it.each([
    ['IDPF', idpfFontObfuscation],
    ['Adobe', adobeFontObfuscation],
  ])('adds an EPUB that only obfuscates its fonts (%s)', async (_, algorithm) => {
    const { library } = await machineWithNewLibrary();
    const file = await epubFile({
      ...withFont,
      zipEntries: {
        'META-INF/encryption.xml': encryptionXml([{ algorithm, path: 'OEBPS/fonts/serif.otf' }]),
      },
    });

    expect(await library.addBook(file)).toMatchObject({
      status: 'added',
      book: { bookId: 'urn:isbn:9783596294312', availableOnThisMachine: true },
    });
  });
});

describe('add book: the same file again', () => {
  it('reports that the book already exists and changes nothing', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const file = await epubFile(zauberberg);
    await library.addBook(file);
    const before = await contentOf(libraryPath, appDataPath, dirname(file));

    const result = await library.addBook(file);

    expect(result).toMatchObject({
      status: 'alreadyExists',
      book: { bookId: 'urn:isbn:9783596294312', title: 'Der Zauberberg' },
    });
    expect(await contentOf(libraryPath, appDataPath, dirname(file))).toEqual(before);
    expect(await library.listBooks()).toHaveLength(1);
  });

  it('recognizes the same file under another name, also without identifier', async () => {
    const { library } = await machineWithNewLibrary();
    const withoutIdentifier: TestEpub = { title: 'Ohne Kennung' };
    await library.addBook(await epubFile(withoutIdentifier, 'erste.epub'));

    const result = await library.addBook(await epubFile(withoutIdentifier, 'zweite.epub'));

    expect(result).toMatchObject({ status: 'alreadyExists', book: { title: 'Ohne Kennung' } });
    expect(await library.listBooks()).toHaveLength(1);
  });
});

describe('add book: same book ID, other file', () => {
  const correctedEdition: TestEpub = { ...zauberberg, text: 'Korrigierte Fassung.' };

  it('asks before replacing and changes nothing until then', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    await library.addBook(await epubFile(zauberberg));
    const corrected = await epubFile(correctedEdition, 'zauberberg-korrigiert.epub');
    const before = await contentOf(libraryPath, appDataPath, dirname(corrected));

    const result = await library.addBook(corrected);

    expect(result).toEqual({
      status: 'sameBookIdOtherFile',
      book: expect.objectContaining({ bookId: 'urn:isbn:9783596294312' }) as unknown,
      filePath: corrected,
    });
    expect(await contentOf(libraryPath, appDataPath, dirname(corrected))).toEqual(before);
  });

  it('replaces the local copy and keeps note folder and reading progress', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const original = await epubFile(zauberberg);
    await library.addBook(original);
    await library.createNote('urn:isbn:9783596294312', '', 'Gedanken');
    const { version } = (await library.openNote('urn:isbn:9783596294312', 'Gedanken.md')) as {
      version: string;
    };
    await library.saveNote('urn:isbn:9783596294312', 'Gedanken.md', 'Davos', version);
    await library.saveReadingProgress('urn:isbn:9783596294312', {
      cfi: 'epubcfi(/6/2!/4/2)',
      percent: 42,
    });
    await library.flushReadingProgress();
    const corrected = await epubFile(correctedEdition, 'zauberberg-korrigiert.epub');
    const correctedContent = await readFile(corrected);

    const result = await library.replaceBook(corrected);

    expect(result).toMatchObject({
      status: 'replaced',
      book: { bookId: 'urn:isbn:9783596294312', readingProgressPercent: 42 },
    });
    expect(await readFile(corrected)).toEqual(correctedContent);
    const opening = await library.openBook('urn:isbn:9783596294312');
    expect(opening).toMatchObject({
      status: 'opened',
      readingProgress: { cfi: 'epubcfi(/6/2!/4/2)', percent: 42 },
      lastOpenNote: 'Gedanken.md',
    });
    if (opening.status === 'opened') {
      expect(await readFile(opening.bookPath)).toEqual(correctedContent);
    }
    expect(await readdir(join(appDataPath, 'books'))).toHaveLength(1);
    expect(
      await readFile(join(libraryPath, 'notes', 'Der Zauberberg', 'Gedanken.md'), 'utf8'),
    ).toBe('Davos');
    expect(await library.listBooks()).toHaveLength(1);
  });

  it('adds the fingerprint of the new file to the known ones', async () => {
    const { library, libraryPath } = await machineWithNewLibrary();
    const original = await epubFile(zauberberg);
    await library.addBook(original);
    const corrected = await epubFile(correctedEdition, 'zauberberg-korrigiert.epub');

    await library.replaceBook(corrected);

    const [bookDataFile = ''] = await readdir(join(libraryPath, '.alexandria', 'books'));
    const bookData = JSON.parse(
      await readFile(join(libraryPath, '.alexandria', 'books', bookDataFile), 'utf8'),
    ) as { fingerprints: string[] };
    expect(bookData.fingerprints).toEqual([
      await fingerprintOf(original),
      await fingerprintOf(corrected),
    ]);
    expect(await library.addBook(corrected)).toMatchObject({ status: 'alreadyExists' });
  });

  it('asks before replacing the replacing file with the first one again', async () => {
    const { library } = await machineWithNewLibrary();
    const original = await epubFile(zauberberg);
    await library.addBook(original);
    await library.replaceBook(await epubFile(correctedEdition, 'zauberberg-korrigiert.epub'));

    expect(await library.addBook(original)).toMatchObject({ status: 'sameBookIdOtherFile' });
  });

  it('asks on a machine whose local copy is the older file, though the file is known', async () => {
    const { library: first, libraryPath } = await machineWithNewLibrary();
    await first.addBook(await epubFile(zauberberg));
    const second = await machine();
    await second.openExistingLibrary(libraryPath);
    await second.addBook(await epubFile(zauberberg));
    const corrected = await epubFile(correctedEdition, 'zauberberg-korrigiert.epub');
    await second.replaceBook(corrected);

    expect(await first.addBook(corrected)).toMatchObject({ status: 'sameBookIdOtherFile' });
  });
});

describe('add book: an EPUB that is a folder', () => {
  it('adds it with a local copy that is an EPUB file, and leaves the folder as it is', async () => {
    const { library } = await machineWithNewLibrary();
    const folder = await epubFolder(zauberberg);
    const before = await contentOf(folder);

    expect(await library.addBook(folder)).toMatchObject({
      status: 'added',
      book: {
        bookId: 'urn:isbn:9783596294312',
        title: 'Der Zauberberg',
        author: 'Thomas Mann',
        availableOnThisMachine: true,
      },
    });

    expect(await contentOf(folder)).toEqual(before);
    const opening = await library.openBook('urn:isbn:9783596294312');
    if (opening.status !== 'opened') throw new Error(`Opening failed: ${opening.status}`);
    const localCopy = unzipSync(await readFile(opening.bookPath));
    expect(localCopy).toEqual(unzipSync(buildEpub(zauberberg)));
    expect(Object.keys(localCopy)[0]).toBe('mimetype');
  });

  it('recognizes the same folder again without identifier, also after the Finder was in it', async () => {
    const { library } = await machineWithNewLibrary();
    const folder = await epubFolder({ title: 'Ohne Kennung' });
    await library.addBook(folder);
    await writeFile(join(folder, '.DS_Store'), 'Fensterposition');
    await writeFile(join(folder, 'OEBPS', '.DS_Store'), 'Fensterposition');

    expect(await library.addBook(folder)).toMatchObject({ status: 'alreadyExists' });
    expect(await library.listBooks()).toHaveLength(1);
  });

  it('refuses a folder that is no EPUB and changes nothing', async () => {
    const { library, libraryPath, appDataPath } = await machineWithNewLibrary();
    const folder = join(await temporaryFolder(), 'buch.epub');
    await mkdir(folder);
    await writeFile(join(folder, 'notizen.txt'), 'Das ist kein Buch.');
    const before = await contentOf(libraryPath, appDataPath, folder);

    expect(await library.addBook(folder)).toEqual({ status: 'unsupportedFormat' });

    expect(await contentOf(libraryPath, appDataPath, folder)).toEqual(before);
  });

  it('refuses a copy-protected one', async () => {
    const { library } = await machineWithNewLibrary();
    const folder = await epubFolder({
      ...zauberberg,
      zipEntries: {
        'META-INF/encryption.xml': encryptionXml([
          { algorithm: aes128, path: 'OEBPS/chapter-1.xhtml' },
        ]),
      },
    });

    expect(await library.addBook(folder)).toEqual({ status: 'copyProtected' });
  });
});

describe('add book: an EPUB whose folder was zipped as a whole', () => {
  it('adds it with a local copy that is a proper EPUB file, and leaves the file as it is', async () => {
    const { library } = await machineWithNewLibrary();
    const file = await zippedEpubFolder(zauberberg, 'Der Zauberberg für alle.epub');
    const before = await readFile(file);

    expect(await library.addBook(file)).toMatchObject({
      status: 'added',
      book: { bookId: 'urn:isbn:9783596294312', title: 'Der Zauberberg' },
    });

    expect(await readFile(file)).toEqual(before);
    const opening = await library.openBook('urn:isbn:9783596294312');
    if (opening.status !== 'opened') throw new Error(`Opening failed: ${opening.status}`);
    expect(unzipSync(await readFile(opening.bookPath))).toEqual(unzipSync(buildEpub(zauberberg)));
  });

  it('recognizes the folder it was made from, also without identifier', async () => {
    const { library } = await machineWithNewLibrary();
    await library.addBook(await epubFolder({ title: 'Ohne Kennung' }));

    expect(await library.addBook(await zippedEpubFolder({ title: 'Ohne Kennung' }))).toMatchObject({
      status: 'alreadyExists',
    });
  });

  it('refuses a ZIP file with the folders of several books', async () => {
    const { library } = await machineWithNewLibrary();
    const file = join(await temporaryFolder(), 'buecher.epub');
    const mimetype = strToU8('application/epub+zip');
    await writeFile(file, zipSync({ 'a.epub/mimetype': mimetype, 'b.epub/mimetype': mimetype }));

    expect(await library.addBook(file)).toEqual({ status: 'unsupportedFormat' });
  });
});
