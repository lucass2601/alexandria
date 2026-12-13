// Reads an EPUB file: a ZIP with `mimetype`, `META-INF/container.xml` and an OPF package. Tells
// whether Alexandria can show it and gives its metadata. Only reads; the file is never changed.
import { DOMParser, type Document, type Element } from '@xmldom/xmldom';
import { strFromU8, unzipSync } from 'fflate';

export interface EpubMetadata {
  /** The identifier the package names as unique (`unique-identifier`), if the book has one. */
  identifier: string | undefined;
  title: string | undefined;
  /** All creators in the order of the package. */
  creators: string[];
}

/** What reading a file as EPUB found. */
export type EpubReading =
  | { status: 'readable'; metadata: EpubMetadata }
  /** No EPUB: no ZIP file, or no `mimetype`, `container.xml` or readable package. */
  | { status: 'unsupportedFormat' }
  /** Copy-protected (DRM): its content is encrypted. */
  | { status: 'copyProtected' };

/** The entry of an EPUB that says it is one. */
export const epubMimetypePath = 'mimetype';

const epubMimetype = 'application/epub+zip';
const containerPath = 'META-INF/container.xml';
const rightsPath = 'META-INF/rights.xml';
const encryptionPath = 'META-INF/encryption.xml';
const containerNamespace = 'urn:oasis:names:tc:opendocument:xmlns:container';
const xmlEncryptionNamespace = 'http://www.w3.org/2001/04/xmlenc#';
const packageNamespace = 'http://www.idpf.org/2007/opf';
const dublinCoreNamespace = 'http://purl.org/dc/elements/1.1/';

/**
 * Font obfuscation (IDPF and Adobe) "encrypts" embedded fonts only so that they cannot simply be
 * copied out of the book. The text stays readable: such books are no copy protection.
 */
const fontObfuscations = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
]);

/** The file is not an EPUB Alexandria can read. */
class NotAnEpubError extends Error {
  constructor(reason: string) {
    super(`Not an EPUB file: ${reason}`);
    this.name = 'NotAnEpubError';
  }
}

/** Reads the file content as EPUB: whether Alexandria can show it, and its metadata. */
export function readEpub(content: Uint8Array): EpubReading {
  try {
    const entries = new ZipEntries(content);
    if (entries.text(epubMimetypePath)?.trim() !== epubMimetype) {
      throw new NotAnEpubError('wrong or missing mimetype');
    }
    const container = entries.text(containerPath);
    if (container === undefined) throw new NotAnEpubError(`missing ${containerPath}`);
    if (isCopyProtected(entries)) return { status: 'copyProtected' };
    const packagePath = packagePathFrom(parseXml(container));
    const packageXml = entries.text(packagePath);
    if (packageXml === undefined) throw new NotAnEpubError(`missing package ${packagePath}`);
    return { status: 'readable', metadata: metadataFrom(parseXml(packageXml)) };
  } catch (error) {
    if (error instanceof NotAnEpubError) return { status: 'unsupportedFormat' };
    throw error;
  }
}

/** The entries of a ZIP file, each unpacked only when asked for. */
class ZipEntries {
  readonly #zip: Uint8Array;

  constructor(zip: Uint8Array) {
    this.#zip = zip;
  }

  /** The text of one entry, or `undefined` if the ZIP has no such entry. */
  text(name: string): string | undefined {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(this.#zip, { filter: (entry) => entry.name === name });
    } catch {
      throw new NotAnEpubError('not a ZIP file');
    }
    const entry = entries[name];
    return entry === undefined ? undefined : strFromU8(entry);
  }
}

/**
 * Whether the book is copy-protected: it has rights (Adobe DRM), or encrypts anything but its
 * fonts. An encryption file that cannot be read may encrypt anything, so it counts as protection.
 */
function isCopyProtected(entries: ZipEntries): boolean {
  if (entries.text(rightsPath) !== undefined) return true;
  const encryption = entries.text(encryptionPath);
  if (encryption === undefined) return false;
  let document: Document;
  try {
    document = parseXml(encryption);
  } catch {
    return true;
  }
  const root = document.documentElement;
  if (root?.namespaceURI !== containerNamespace || root.localName !== 'encryption') return true;
  const encrypted = Array.from(
    document.getElementsByTagNameNS(xmlEncryptionNamespace, 'EncryptedData'),
  );
  return encrypted.some((data) => {
    const method = data.getElementsByTagNameNS(xmlEncryptionNamespace, 'EncryptionMethod').item(0);
    return !fontObfuscations.has(method?.getAttribute('Algorithm') ?? '');
  });
}

function parseXml(xml: string): Document {
  try {
    // Recoverable problems are ignored; only a document that cannot be read at all throws.
    return new DOMParser({ onError: () => undefined }).parseFromString(xml, 'application/xml');
  } catch {
    throw new NotAnEpubError('unreadable XML');
  }
}

/** The path of the OPF package inside the ZIP, from the first root file of the container. */
function packagePathFrom(container: Document): string {
  const rootFile = container.getElementsByTagNameNS(containerNamespace, 'rootfile').item(0);
  const fullPath = rootFile?.getAttribute('full-path');
  if (!fullPath) throw new NotAnEpubError('container names no package');
  return fullPath;
}

function metadataFrom(packageDocument: Document): EpubMetadata {
  const packageElement = packageDocument.documentElement;
  if (packageElement?.namespaceURI !== packageNamespace || packageElement.localName !== 'package') {
    throw new NotAnEpubError('unreadable package');
  }
  const dublinCore = (name: string) =>
    Array.from(packageDocument.getElementsByTagNameNS(dublinCoreNamespace, name));

  const uniqueIdentifierId = packageElement.getAttribute('unique-identifier');
  const identifier = dublinCore('identifier').find(
    (element) => uniqueIdentifierId && element.getAttribute('id') === uniqueIdentifierId,
  );
  const [title] = dublinCore('title').map(textOf).filter(isPresent);

  return {
    identifier: identifier && textOf(identifier),
    title,
    creators: dublinCore('creator').map(textOf).filter(isPresent),
  };
}

/** The text of an element with whitespace collapsed, or `undefined` if it is blank. */
function textOf(element: Element): string | undefined {
  const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text === '' ? undefined : text;
}

function isPresent(text: string | undefined): text is string {
  return text !== undefined;
}
