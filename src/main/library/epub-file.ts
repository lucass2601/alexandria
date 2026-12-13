// Reads the EPUB file the reader chose, also where the book is a folder. Apple Books keeps its
// books unpacked, as a folder named `<Title>.epub` that macOS shows like a file. On the way to
// another system such a folder may be zipped as a whole; then everything lies one level too deep
// (`<Title>.epub/mimetype`). Alexandria packs both into the EPUB file they stand for. Only reads.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { epubMimetypePath } from './epub';

/** The files of a book by their path from its root, with `/`. */
type BookFiles = Record<string, Uint8Array>;

/** The earliest time a ZIP file can hold. */
const fixedEntryTime = new Date(1980, 0, 1);

/**
 * The content of the EPUB file at the path. A folder, or a ZIP file of a whole folder, gives the
 * EPUB file it stands for, both the same one. Whether the content is an EPUB is not checked here.
 */
export async function readEpubFile(path: string): Promise<Uint8Array> {
  if ((await stat(path)).isDirectory()) return pack(await filesInFolder(path));
  const content = await readFile(path);
  const files = filesInZippedFolder(content);
  return files === undefined ? content : pack(files);
}

async function filesInFolder(folder: string): Promise<BookFiles> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files: BookFiles = {};
  // One by one: a book can have more files than the system lets an app open at once.
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path).replaceAll(sep, '/')] = await readFile(path);
  }
  return files;
}

/** The files of a book whose folder was zipped as a whole; `undefined` for any other content. */
function filesInZippedFolder(content: Uint8Array): BookFiles | undefined {
  const root = zippedFolderOf(content);
  if (root === undefined) return undefined;
  const isFileInRoot = (path: string) => path.startsWith(root) && !path.endsWith('/');
  const entries = unzipSync(content, { filter: ({ name }) => isFileInRoot(name) });
  return Object.fromEntries(
    Object.entries(entries).map(([path, file]) => [path.slice(root.length), file]),
  );
}

/** The only folder at the root of a ZIP file that holds a book, as `<name>/`. */
function zippedFolderOf(content: Uint8Array): string | undefined {
  const paths = pathsInZip(content);
  if (paths.includes(epubMimetypePath)) return undefined;
  const bookFolders = paths
    .filter((path) => path.split('/').length === 2 && path.endsWith(`/${epubMimetypePath}`))
    .map((path) => path.slice(0, -epubMimetypePath.length));
  return bookFolders.length === 1 ? bookFolders[0] : undefined;
}

/** The paths of all entries of a ZIP file; none if the content is no ZIP file. */
function pathsInZip(content: Uint8Array): string[] {
  const paths: string[] = [];
  try {
    unzipSync(content, {
      filter: ({ name }) => {
        paths.push(name);
        return false; // Only lists the entry, does not unpack it.
      },
    });
  } catch {
    return [];
  }
  return paths;
}

/**
 * Packs the files of a book into an EPUB file. The same files always give the same bytes, so that
 * a book without identifier is recognized by its fingerprint (ADR 0004): the entries have a fixed
 * order and time and are not compressed, as another version of the compressor may pack differently.
 */
function pack(files: BookFiles): Uint8Array {
  const { [epubMimetypePath]: mimetype, ...others } = files;
  const sorted = Object.entries(others)
    .filter(([path]) => !isLeftByMacOs(path))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  // The mimetype comes first, as the EPUB container format requires.
  const first: BookFiles = mimetype === undefined ? {} : { [epubMimetypePath]: mimetype };
  return zipSync({ ...first, ...Object.fromEntries(sorted) }, { level: 0, mtime: fixedEntryTime });
}

/** Whether macOS left the file beside those of the book: window settings, file attributes. */
function isLeftByMacOs(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name === '.DS_Store' || name.startsWith('._');
}
