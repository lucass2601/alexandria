// Rules for the names of files and folders Alexandria creates in the library. The library is
// synced between Windows and macOS, so a name must be accepted by both: the Windows rules apply
// on the Mac, too.

/** Characters Windows forbids in names, and control characters. */
const forbiddenCharacter = /[<>:"/\\|?*\p{Cc}]/u;
/** Names Windows reserves for devices, also with an extension (e.g. `CON`, `nul.md`). */
const reservedName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
/** Windows and macOS both strip or refuse trailing dots and spaces. */
const trailingDotsOrSpaces = /[. ]+$/;
/** The longest name macOS accepts, in bytes of UTF-8; Windows accepts 255 characters. */
const maximumBytes = 255;

/** Whether Windows and macOS both accept the name for a file or folder. */
export function isPortableName(name: string): boolean {
  return (
    name !== '' &&
    !forbiddenCharacter.test(name) &&
    !trailingDotsOrSpaces.test(name) &&
    !reservedName.test(name) &&
    Buffer.byteLength(name, 'utf8') <= maximumBytes
  );
}

/**
 * A name that Windows and macOS both accept, made from any text: forbidden and control characters
 * become `_`, trailing dots and spaces go, reserved names get a `_`. Empty if nothing is left.
 */
export function portableNameFrom(text: string): string {
  const name = text
    .replace(new RegExp(forbiddenCharacter.source, 'gu'), '_')
    .replace(trailingDotsOrSpaces, '');
  return reservedName.test(name) ? `${name}_` : name;
}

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

/**
 * Whether two names stand for the same entry of a folder. Windows and macOS ignore letter case,
 * and macOS does not tell apart the ways Unicode can write an umlaut.
 */
export function isSameName(a: string, b: string): boolean {
  return a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
}
