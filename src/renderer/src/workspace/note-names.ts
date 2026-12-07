import type { NotePath } from '../../../shared/api';

/** The name of a note or subfolder as the note tree shows it: without folders and `.md`. */
export function noteNameOf(path: NotePath): string {
  return withoutNoteExtension(path.slice(path.lastIndexOf('/') + 1));
}

/** The name of a note file without its `.md`, which the reader never sees. */
export function withoutNoteExtension(name: string): string {
  return name.replace(/\.md$/i, '');
}

/** Whether a file is a note by its name: a Markdown file, `.md` in any case. */
export function isNoteName(name: string): boolean {
  return /\.md$/i.test(name);
}

/** The folder a note or subfolder lies in; `''` for the note folder itself. */
export function folderOf(path: NotePath): NotePath {
  const end = path.lastIndexOf('/');
  return end === -1 ? '' : path.slice(0, end);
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
