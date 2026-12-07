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
