// EPUBs that are a folder: Apple Books keeps its books unpacked, as a folder named `<Title>.epub`.
// The Finder and the open dialog of macOS show such a folder like a file. Alexandria packs it into
// the EPUB file it stands for; the folder is only read.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { zipSync } from 'fflate';
import { epubMimetypePath } from './epub';

/** What the Finder leaves in folders it has shown. Not part of the book. */
const finderFileName = '.DS_Store';

/** The earliest time a ZIP file can hold. */
const fixedEntryTime = new Date(1980, 0, 1);

/**
 * Packs the folder into an EPUB file in memory. The same files always give the same bytes, so that
 * a book without identifier is recognized by its fingerprint (ADR 0004): the entries have a fixed
 * order and time and are not compressed, as another version of the compressor may pack differently.
 */
export async function packEpubFolder(folder: string): Promise<Uint8Array> {
  const entries: Record<string, Uint8Array> = {};
  // One by one: a book can have more files than the system lets an app open at once.
  for (const path of inPackingOrder(await filesIn(folder))) {
    entries[path] = await readFile(join(folder, path));
  }
  return zipSync(entries, { level: 0, mtime: fixedEntryTime });
}

/** The paths of all files of the book, relative to the folder and with `/`, as in a ZIP file. */
async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name !== finderFileName)
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll(sep, '/'));
}

/** The mimetype first, as the EPUB container format requires; the others by their path. */
function inPackingOrder(paths: string[]): string[] {
  const others = paths.filter((path) => path !== epubMimetypePath).sort();
  return paths.includes(epubMimetypePath) ? [epubMimetypePath, ...others] : others;
}
