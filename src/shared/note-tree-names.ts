// The names of notes and subfolders in the note tree, as the reader types them. One check for
// creating, renaming and moving: the library module applies it, the note tree tells the reader
// while they type.
import type { NotePath } from './api';
import { portableNameProblem, type PortableNameProblem } from './portable-names';

/** The extension of a note: a Markdown file. The reader never sees or types it. */
export const noteExtension = '.md';

/** Why a typed name cannot name an entry of the note tree. */
export type EntryNameProblem =
  | PortableNameProblem
  /** The entry would be hidden: the note tree leaves out names starting with a dot. */
  | 'leadingDot';

/** The name of an entry of the note tree, made from what the reader typed. */
export type EntryNaming =
  { status: 'valid'; name: string } | { status: 'invalid'; problem: EntryNameProblem };

/**
 * The file name of a note the reader typed the name of: spaces around it go, and `.md` is added,
 * once, also when the reader typed it. A note being renamed keeps its own spelling of the
 * extension (`extension`).
 */
export function noteFileName(typed: string, extension: string = noteExtension): EntryNaming {
  const name = withoutNoteExtension(typed.trim()).trim();
  // Checked without the extension: "" or "Frage." would pass with `.md` behind them.
  const problem = entryNameProblem(name) ?? portableNameProblem(name + extension);
  return problem === undefined
    ? { status: 'valid', name: name + extension }
    : { status: 'invalid', problem };
}

/** The name of a subfolder the reader typed: spaces around it go. */
export function subfolderName(typed: string): EntryNaming {
  const name = typed.trim();
  const problem = entryNameProblem(name);
  return problem === undefined ? { status: 'valid', name } : { status: 'invalid', problem };
}

/**
 * Whether a name, as it is, keeps to the naming rules of the note tree, e.g. the name of a file
 * Alexandria copies into the note folder.
 */
export function isEntryName(name: string): boolean {
  return entryNameProblem(name) === undefined;
}

/** Whether a file is a note by its name: a Markdown file, `.md` in any case. */
export function isNoteName(name: string): boolean {
  return name.toLowerCase().endsWith(noteExtension);
}

/** The name of a note file without its `.md`, which the reader never sees. */
export function withoutNoteExtension(name: string): string {
  return isNoteName(name) ? name.slice(0, -noteExtension.length) : name;
}

/** The folder a note or subfolder lies in; `''` for the note folder itself. */
export function folderOf(path: NotePath): NotePath {
  const end = path.lastIndexOf('/');
  return end === -1 ? '' : path.slice(0, end);
}

/**
 * Where a path of the note tree leads after the entry at `from` was renamed or moved to `to`: an
 * entry in a moved folder moves with it. Other paths stay as they are.
 */
export function movedPath(path: NotePath, from: NotePath, to: NotePath): NotePath {
  return isInEntry(path, from) ? to + path.slice(from.length) : path;
}

/** Whether a path of the note tree is the entry at `entry`, or lies in the folder at `entry`. */
export function isInEntry(path: NotePath, entry: NotePath): boolean {
  return path === entry || path.startsWith(`${entry}/`);
}

function entryNameProblem(name: string): EntryNameProblem | undefined {
  return portableNameProblem(name) ?? (name.startsWith('.') ? 'leadingDot' : undefined);
}
