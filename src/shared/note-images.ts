// The images a note shows from its note folder, and the URLs under which the main process serves
// them. The renderer builds the URLs, the main process reads them; nothing else serves files to the
// window.
import type { NotePath } from './api';

/**
 * The image files a note can show, by extension, with their media type. Nothing else in the note
 * folder ever leaves it as an image, and no other file is ever created as one.
 */
const imageTypes: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

/**
 * The media type of an image file a note can show, by its extension without the dot (`png`, `JPG`),
 * in any letter case; `undefined` for any other file.
 */
export function imageTypeOfExtension(extension: string): string | undefined {
  return Object.hasOwn(imageTypes, extension.toLowerCase())
    ? imageTypes[extension.toLowerCase()]
    : undefined;
}

/**
 * The extension (without the dot) of an image file of a media type a note can show, e.g. `png`
 * for `image/png`; `undefined` for any other media type.
 */
export function imageExtensionOfType(type: string): string | undefined {
  return Object.keys(imageTypes).find((extension) => imageTypes[extension] === type);
}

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
