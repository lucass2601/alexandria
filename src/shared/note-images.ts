// The URLs under which the main process serves the images a note shows from its note folder.
// The renderer builds them, the main process reads them; nothing else serves files to the window.
import type { NotePath } from './api';

/** The scheme of image URLs; the Content-Security-Policy allows images only from it (and the app). */
export const noteImageScheme = 'alexandria-note';

/** The host of every image URL. Its path names the book, then the image. */
const imageHost = 'image';

/**
 * The URL of an image in the note folder of a book. A new `version` gives a new URL, so that the
 * window loads the image again instead of showing the one it loaded before.
 */
export function noteImageUrl(bookId: string, image: NotePath, version: number): string {
  const path = [bookId, ...image.split('/')].map(encodeURIComponent).join('/');
  return `${noteImageScheme}://${imageHost}/${path}?v=${String(version)}`;
}

/** The book and the image an image URL names; `undefined` for any other URL. */
export function noteImageOf(url: string): { bookId: string; image: NotePath } | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== `${noteImageScheme}:` || parsed.host !== imageHost) return undefined;
  let names: string[];
  try {
    names = parsed.pathname.split('/').slice(1).map(decodeURIComponent);
  } catch {
    return undefined; // Not percent-encoded as `noteImageUrl` does it.
  }
  const [bookId, ...image] = names;
  if (bookId === undefined || bookId === '' || image.length === 0) return undefined;
  return { bookId, image: image.join('/') };
}
