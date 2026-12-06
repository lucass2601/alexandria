// Reads the metadata of an EPUB file: a ZIP with `mimetype`, `META-INF/container.xml` and an
// OPF package. Only reads; the file is never changed.
import { DOMParser, type Document, type Element } from '@xmldom/xmldom';
import { strFromU8, unzipSync } from 'fflate';

export interface EpubMetadata {
  /** The identifier the package names as unique (`unique-identifier`), if the book has one. */
  identifier: string | undefined;
  title: string | undefined;
  /** All creators in the order of the package. */
  creators: string[];
}

/** The file is not an EPUB Alexandria can read. */
export class NotAnEpubError extends Error {
  constructor(reason: string) {
    super(`Not an EPUB file: ${reason}`);
    this.name = 'NotAnEpubError';
  }
}

const epubMimetype = 'application/epub+zip';
const containerPath = 'META-INF/container.xml';
const containerNamespace = 'urn:oasis:names:tc:opendocument:xmlns:container';
const packageNamespace = 'http://www.idpf.org/2007/opf';
const dublinCoreNamespace = 'http://purl.org/dc/elements/1.1/';

/** Reads identifier, title and creators from the EPUB file content. */
export function readEpubMetadata(content: Uint8Array): EpubMetadata {
  const mimetype = readEntry(content, 'mimetype');
  if (mimetype?.trim() !== epubMimetype) throw new NotAnEpubError('wrong or missing mimetype');
  const container = readEntry(content, containerPath);
  if (container === undefined) throw new NotAnEpubError(`missing ${containerPath}`);
  const packagePath = packagePathFrom(parseXml(container));
  const packageXml = readEntry(content, packagePath);
  if (packageXml === undefined) throw new NotAnEpubError(`missing package ${packagePath}`);
  return metadataFrom(parseXml(packageXml));
}

/** The text of one ZIP entry, or `undefined` if the ZIP has no such entry. */
function readEntry(zip: Uint8Array, name: string): string | undefined {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, { filter: (entry) => entry.name === name });
  } catch {
    throw new NotAnEpubError('not a ZIP file');
  }
  const entry = entries[name];
  return entry === undefined ? undefined : strFromU8(entry);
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
