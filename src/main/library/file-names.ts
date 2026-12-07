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

const maximumTitleLength = 100;
const characters = new Intl.Segmenter('de', { granularity: 'grapheme' });

/**
 * A folder name for a book, made from its title, that Windows and macOS both accept: long titles
 * are cut, then forbidden characters are replaced (see {@link portableNameFrom}).
 */
export function folderNameForTitle(title: string): string {
  const cut = Array.from(characters.segment(title), ({ segment }) => segment)
    .slice(0, maximumTitleLength)
    .join('');
  const name = portableNameFrom(cut);
  return name === '' ? 'Buch' : name;
}

/**
 * Whether two names stand for the same entry of a folder. Windows and macOS ignore letter case,
 * and macOS does not tell apart the ways Unicode can write an umlaut.
 */
export function isSameName(a: string, b: string): boolean {
  return a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
}
