import { watch } from 'node:fs';

/**
 * How long a folder must stay quiet before its changes are reported. A sync client or another
 * program often changes several files at once; they are reported as one change.
 */
const quietMilliseconds = 100;

/**
 * Watches a folder and everything in it, and reports changes bundled, once the folder has been
 * quiet for a moment. Returns a function that stops watching.
 *
 * Uses real timers, not the library's clock: file system events arrive in real time.
 */
export function watchFolder(path: string, onChanges: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // `recursive` works on Windows and macOS, and on Linux since Node 20 (development and tests).
  const watcher = watch(path, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(onChanges, quietMilliseconds);
  });
  // E.g. the folder was deleted. Nothing to report then; the library notices on the next read.
  watcher.on('error', (error) => {
    console.error(`Watching ${path} failed:`, error);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}
