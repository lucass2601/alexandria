// Rules for the names of files and folders in the library. The library is synced between Windows
// and macOS, so a name must be accepted by both: the Windows rules apply on the Mac, too. Shared by
// the main process, which creates and renames, and the renderer, which tells the reader while they
// type.

/** Characters Windows forbids in names. */
const forbiddenCharacter = /[<>:"/\\|?*]/u;
const controlCharacter = /\p{Cc}/u;
/** Names Windows reserves for devices, also with an extension (e.g. `CON`, `nul.md`). */
const reservedName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
/** Windows and macOS both strip or refuse trailing dots and spaces. */
const trailingDotsOrSpaces = /[. ]+$/;
/** The longest name macOS accepts, in bytes of UTF-8; Windows accepts 255 characters. */
const maximumBytes = 255;

/** Why Windows or macOS would not accept a name. */
export type PortableNameProblem =
  | 'empty'
  | 'forbiddenCharacter'
  | 'controlCharacter'
  | 'trailingDotOrSpace'
  | 'reserved'
  | 'tooLong';

/** Why Windows or macOS would not accept the name for a file or folder; `undefined` if both do. */
export function portableNameProblem(name: string): PortableNameProblem | undefined {
  if (name === '') return 'empty';
  if (forbiddenCharacter.test(name)) return 'forbiddenCharacter';
  if (controlCharacter.test(name)) return 'controlCharacter';
  if (trailingDotsOrSpaces.test(name)) return 'trailingDotOrSpace';
  if (reservedName.test(name)) return 'reserved';
  if (new TextEncoder().encode(name).length > maximumBytes) return 'tooLong';
  return undefined;
}

/**
 * A name that Windows and macOS both accept, made from any text: forbidden and control characters
 * become `_`, trailing dots and spaces go, reserved names get a `_`. Empty if nothing is left. Long
 * texts must be cut before.
 */
export function portableNameFrom(text: string): string {
  const name = text
    .replace(new RegExp(forbiddenCharacter.source, 'gu'), '_')
    .replace(new RegExp(controlCharacter.source, 'gu'), '_')
    .replace(trailingDotsOrSpaces, '');
  return reservedName.test(name) ? `${name}_` : name;
}

/**
 * Whether two names stand for the same entry of a folder. Windows and macOS ignore letter case,
 * and macOS does not tell apart the ways Unicode can write an umlaut.
 */
export function isSameName(a: string, b: string): boolean {
  return a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
}
