import { unzipSync } from 'fflate';
import { EPUB, type ResourceLoad } from 'foliate-js/epub.js';

/**
 * Reads an EPUB file held in memory with foliate-js. Script resources of the book are never
 * loaded; the book view also shows the book's documents in frames that cannot run scripts.
 */
export async function openEpub(content: Uint8Array): Promise<EPUB> {
  const files = unzipSync(content);
  const decoder = new TextDecoder();
  const book = await new EPUB({
    loadText: (path) => {
      const file = files[path];
      return file === undefined ? null : decoder.decode(file);
    },
    loadBlob: (path) => {
      const file = files[path];
      return file === undefined ? null : new Blob([file]);
    },
    getSize: (path) => files[path]?.byteLength ?? 0,
  }).init();

  book.transformTarget.addEventListener('load', (event) => {
    const resource = (event as CustomEvent<ResourceLoad>).detail;
    if (resource.isScript) resource.allow = false;
  });
  return book;
}
