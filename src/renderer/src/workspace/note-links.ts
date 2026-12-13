import type { NotePath } from '../../../shared/api';

/** Where the destination of a link or image in a note leads. */
export type LinkTarget =
  /** A path in the note folder, resolved from the folder of the note. It may not exist. */
  | { kind: 'inNoteFolder'; path: NotePath }
  /** A path leading out of the note folder, or an absolute path. Never opened or loaded. */
  | { kind: 'outsideNoteFolder' }
  /** A URL with a scheme, e.g. `https:` or `mailto:`. */
  | { kind: 'url'; url: string };

/**
 * Where a destination in a note leads, as Markdown writes it: `bilder/karte.png`,
 * `<Teil 1/karte.png>` or `../Teil%201/kapitel-2.md#anfang`. A relative path is resolved from the
 * folder of the note; percent-encoding is decoded, and an anchor or query is ignored. `\|` is a
 * `|`: a table cannot hold it otherwise.
 */
export function linkTargetOf(note: NotePath, destination: string): LinkTarget {
  const written = destination
    .trim()
    .replace(/^<(.*)>$/s, '$1')
    .replaceAll('\\|', '|');
  // Two letters at least: `C:` starts a Windows path, not a scheme.
  if (/^[a-z][a-z0-9+.-]+:/i.test(written)) return { kind: 'url', url: written };
  const path = decoded(written.replace(/[#?].*$/s, ''));
  if (/^([/\\]|[a-z]:)/i.test(path)) return { kind: 'outsideNoteFolder' };

  const names = note.split('/').slice(0, -1);
  for (const name of path.split('/')) {
    if (name === '' || name === '.') continue;
    if (name !== '..') names.push(name);
    else if (names.pop() === undefined) return { kind: 'outsideNoteFolder' };
  }
  return { kind: 'inNoteFolder', path: names.join('/') };
}

/** The path with `%20` and the like decoded; as written if it is not validly encoded. */
function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * The Markdown that embeds an image lying in the folder of the note, by its file name:
 * `![Bild 2026-12-10 1430](Bild%202026-12-10%201430.png)`. The description is the name without
 * extension; the destination is the name with spaces and other characters Markdown or
 * {@link linkTargetOf} would misread percent-encoded, as in links between notes.
 */
export function imageMarkdownFor(fileName: string): string {
  const description = fileName.replace(/\.[^.]*$/, '').replace(/[\\[\]]/g, '\\$&');
  return `![${description}](${linkDestinationOf(fileName)})`;
}

/** Characters a link destination must not hold as they are: they end it or change its meaning. */
const unsafeInDestination = /[\s%()<>[\]\\#?`\p{Cc}]/gu;

/** A path as the destination of a Markdown link, with unsafe characters percent-encoded. */
function linkDestinationOf(path: string): string {
  return path.replace(unsafeInDestination, (character) =>
    [...new TextEncoder().encode(character)]
      .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
      .join(''),
  );
}
