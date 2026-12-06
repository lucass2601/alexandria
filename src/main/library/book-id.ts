import { createHash, randomUUID } from 'node:crypto';

/** A book ID for an EPUB without identifier (ADR 0004). */
export function newBookId(): string {
  return `urn:uuid:${randomUUID()}`;
}

/**
 * The name Alexandria gives the files of a book (book data file, local copy), without extension.
 * Book IDs can hold any character and differ only in case, so the name is a hash: safe on every
 * file system, the same on every machine, one per book ID.
 */
export function storageNameOf(bookId: string): string {
  return sha256(bookId);
}

/** The fingerprint of a book file: a hash over its content. */
export function fingerprintOf(content: Uint8Array): string {
  return sha256(content);
}

function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}
