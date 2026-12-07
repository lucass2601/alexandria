import type { NotePath } from '../../../shared/api';

/** The name of a note or subfolder as the note tree shows it: without folders and `.md`. */
export function noteNameOf(path: NotePath): string {
  return withoutNoteExtension(path.slice(path.lastIndexOf('/') + 1));
}

/** The name of a note file without its `.md`, which the reader never sees. */
export function withoutNoteExtension(name: string): string {
  return name.replace(/\.md$/i, '');
}
