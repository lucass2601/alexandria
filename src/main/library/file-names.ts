// Names Alexandria makes for the folders it creates in the library, by the rules every name in
// the synced library follows (see `portable-names.ts`).
import { portableNameFrom } from '../../shared/portable-names';

// How much of a title and an author goes into a folder name. In bytes, the title, " – ", the
// author and a running number like " (12)" stay well below the 255 bytes macOS accepts.
const titleLimits: Limits = { characters: 100, bytes: 150 };
const authorLimits: Limits = { characters: 50, bytes: 80 };

/**
 * A folder name for a book, made from its title, that Windows and macOS both accept: long titles
 * are cut, then forbidden characters are replaced (see {@link portableNameFrom}).
 */
export function folderNameForTitle(title: string): string {
  const name = portableNameFrom(cut(title, titleLimits));
  return name === '' ? 'Buch' : name;
}

/**
 * The folder names for a book, in the order to try them until one is free: the title, then
 * `<title> – <author>`, then that (or the title alone, without author) with a running number
 * `(2)`, `(3)` … Each is accepted by Windows and macOS. Never ends.
 */
export function* folderNamesForBook(book: { title: string; author: string }): Generator<string> {
  const byTitle = folderNameForTitle(book.title);
  yield byTitle;
  const author = cut(book.author.trim(), authorLimits);
  const withAuthor = author === '' ? byTitle : portableNameFrom(`${byTitle} – ${author}`);
  if (withAuthor !== byTitle) yield withAuthor;
  for (let number = 2; ; number++) yield `${withAuthor} (${String(number)})`;
}

interface Limits {
  characters: number;
  bytes: number;
}

const characters = new Intl.Segmenter('de', { granularity: 'grapheme' });

/** The start of a text, cut to the limits, never in the middle of a character as people see it. */
function cut(text: string, limits: Limits): string {
  let start = '';
  let count = 0;
  for (const { segment } of characters.segment(text)) {
    if (count === limits.characters) break;
    if (Buffer.byteLength(start + segment, 'utf8') > limits.bytes) break;
    start += segment;
    count++;
  }
  return start;
}
