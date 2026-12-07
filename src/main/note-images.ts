import { protocol } from 'electron';
import { noteImageOf, noteImageScheme } from '../shared/note-images';
import type { Library } from './library/library';

/**
 * Makes the scheme of note images known before the app is ready, as Electron requires: a
 * standard, secure scheme, so that its URLs have a host and the window may load images from it.
 */
export function registerNoteImageScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: noteImageScheme, privileges: { standard: true, secure: true } },
  ]);
}

/**
 * Serves the images notes show, from the note folder of the book opened for reading. The library
 * gives image files only, and nothing outside that note folder; anything else is not found.
 */
export function serveNoteImages(library: Library): void {
  protocol.handle(noteImageScheme, async (request) => {
    const named = noteImageOf(request.url);
    let image;
    try {
      image = named && (await library.readNoteImage(named.bookId, named.image));
    } catch (error) {
      // E.g. the library cannot be reached; the note shows the image as not found.
      console.error(`Reading the note image ${request.url} failed:`, error);
      return new Response(null, { status: 500 });
    }
    if (image === undefined) return new Response(null, { status: 404 });
    return new Response(image.content, {
      headers: {
        'Content-Type': image.type,
        // The window takes the file only as the image its extension says it is.
        'X-Content-Type-Options': 'nosniff',
        // A changed image gets a new URL (see `noteImageUrl`); nothing needs to be kept.
        'Cache-Control': 'no-store',
      },
    });
  });
}
