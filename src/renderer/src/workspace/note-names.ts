import type { NotePath } from '../../../shared/api';
import { withoutNoteExtension } from '../../../shared/note-tree-names';

/** The name of a note or subfolder as the note tree shows it: without folders and `.md`. */
export function noteNameOf(path: NotePath): string {
  return withoutNoteExtension(path.slice(path.lastIndexOf('/') + 1));
}

/**
 * The subfolders from the top of the note tree down to a folder, the folder itself last; none for
 * the note folder itself (`''`).
 */
export function foldersOnTheWayTo(folder: NotePath): NotePath[] {
  if (folder === '') return [];
  const names = folder.split('/');
  return names.map((_name, index) => names.slice(0, index + 1).join('/'));
}
