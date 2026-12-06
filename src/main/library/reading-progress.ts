// Saving the reading progress while the reader reads. The reading view reports every new place
// while scrolling; writing each one would keep the sync client of the library busy.
import type { ReadingProgress } from '../../shared/api';
import type { StoredReadingProgress } from './book-data';
import type { Clock } from './library';

/** While the reader reads, the reading progress is written at most once in this time. */
const savingInterval = 5000;

/** Writes the reading progress of a book into the library. */
type WriteReadingProgress = (bookId: string, progress: StoredReadingProgress) => Promise<void>;

export interface ThrottledProgressSaving {
  /**
   * Saves the reading progress of a book: at once if nothing was written for a few seconds,
   * otherwise it is held back and written when the time has passed. Only the latest place
   * held back is written.
   */
  save(bookId: string, progress: ReadingProgress): Promise<void>;
  /** Writes the reading progress held back at once and waits for every write in progress. */
  flush(): Promise<void>;
}

export function throttledProgressSaving(
  clock: Clock,
  write: WriteReadingProgress,
): ThrottledProgressSaving {
  let heldBack: { bookId: string; progress: StoredReadingProgress } | undefined;
  let lastWriteAt = Number.NEGATIVE_INFINITY;
  let cancelTimer: (() => void) | undefined;
  // One write after the other, so that an older place never overwrites a newer one.
  let writes = Promise.resolve();

  function writeHeldBack(): Promise<void> {
    cancelTimer?.();
    cancelTimer = undefined;
    const pending = heldBack;
    if (pending === undefined) return writes;
    heldBack = undefined;
    lastWriteAt = clock.now().getTime();
    const written = writes
      .then(() => write(pending.bookId, pending.progress))
      .catch((error: unknown) => {
        // Kept, unless the reader has moved on meanwhile, so that the next attempt writes it.
        heldBack ??= pending;
        throw error;
      });
    writes = written.catch(() => undefined);
    return written;
  }

  return {
    async save(bookId, progress) {
      // The place in another book is not replaced by this one, but written first.
      const earlier = heldBack?.bookId === bookId ? undefined : writeHeldBack();
      heldBack = { bookId, progress: { ...progress, savedAt: clock.now().toISOString() } };
      const wait = lastWriteAt + savingInterval - clock.now().getTime();
      if (wait <= 0) {
        await Promise.all([earlier, writeHeldBack()]);
        return;
      }
      cancelTimer ??= clock.setTimer(wait, () => {
        cancelTimer = undefined;
        writeHeldBack().catch(() => {
          // Still held back: the next save or flush writes it and reports a failure.
        });
      });
      await earlier;
    },

    flush: writeHeldBack,
  };
}
