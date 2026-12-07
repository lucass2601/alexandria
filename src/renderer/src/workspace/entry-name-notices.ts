import type { NotePath, NoteTreeEntry } from '../../../shared/api';
import {
  noteFileName,
  subfolderName,
  withoutNoteExtension,
  type EntryNameProblem,
} from '../../../shared/note-tree-names';
import { isSameName } from '../../../shared/portable-names';

/** The kind of entry the reader names in the tree. */
export type EntryKind = 'note' | 'folder';

/**
 * Why the reader cannot give an entry the name they typed, told while they type: the same check
 * the library module applies, and whether another entry of the folder has the name already.
 * `undefined` if the name can be given.
 *
 * @param entriesInFolder The entries of the folder the entry goes into or lies in.
 * @param renamed The entry being renamed, which may keep its own name.
 */
export function typedNameNotice(
  kind: EntryKind,
  typed: string,
  entriesInFolder: readonly NoteTreeEntry[],
  renamed?: NotePath,
): string | undefined {
  const naming = kind === 'note' ? noteFileName(typed) : subfolderName(typed);
  if (naming.status === 'invalid') return problemNotice(naming.problem, typed);
  const taken = entriesInFolder.some(
    (other) => other.path !== renamed && isSameName(other.name, naming.name),
  );
  return taken ? nameTakenNotice(kind, typed) : undefined;
}

/** That another entry of the folder has the name the reader typed. */
export function nameTakenNotice(kind: EntryKind, typed: string): string {
  const name = kind === 'note' ? withoutNoteExtension(typed.trim()).trim() : typed.trim();
  return `Dort gibt es schon ‚${name}‘`;
}

/** That the library module refused the name; the check while typing tells why. */
export const invalidNameNotice = 'Dieser Name geht nicht.';

function problemNotice(problem: EntryNameProblem, typed: string): string {
  switch (problem) {
    case 'empty':
      return 'Bitte gib einen Namen ein.';
    case 'forbiddenCharacter':
      return 'Ein Name darf keines dieser Zeichen enthalten: / \\ : * ? " < > |';
    case 'controlCharacter':
      return 'Ein Name darf keine Steuerzeichen wie Tabulatoren enthalten.';
    case 'trailingDotOrSpace':
      return 'Ein Name darf nicht auf einen Punkt enden.';
    case 'leadingDot':
      // The note tree leaves out such entries, like the files of other apps.
      return 'Ein Name darf nicht mit einem Punkt beginnen.';
    case 'reserved':
      return `‚${withoutNoteExtension(typed.trim())}‘ ist unter Windows ein reservierter Name.`;
    case 'tooLong':
      return 'Dieser Name ist zu lang.';
  }
}
