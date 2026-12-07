// Helpers for the tests of the library module (Seam 1): real temporary folders, and machines
// simulated as module instances with their own app data folder.
import { mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach } from 'vitest';
import { createLibrary, type Clock, type Library } from './library';

const temporaryFolders: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryFolders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

/** A fresh, empty folder that is deleted after the test. */
export async function temporaryFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'alexandria-test-'));
  temporaryFolders.push(folder);
  return folder;
}

/** A clock the test moves forward by hand. Timers run when the clock passes their time. */
export interface TestClock extends Clock {
  advanceSeconds: (seconds: number) => void;
  advanceMinutes: (minutes: number) => void;
}

export function testClock(start = '2026-12-06T12:00:00Z'): TestClock {
  let current = new Date(start).getTime();
  const timers = new Set<{ dueAt: number; action: () => void }>();

  function advance(milliseconds: number): void {
    current += milliseconds;
    const due = [...timers]
      .filter((timer) => timer.dueAt <= current)
      .sort((a, b) => a.dueAt - b.dueAt);
    for (const timer of due) {
      timers.delete(timer);
      timer.action();
    }
  }

  return {
    now: () => new Date(current),
    setTimer: (delayMilliseconds, action) => {
      const timer = { dueAt: current + delayMilliseconds, action };
      timers.add(timer);
      return () => {
        timers.delete(timer);
      };
    },
    advanceSeconds: (seconds) => {
      advance(seconds * 1000);
    },
    advanceMinutes: (minutes) => {
      advance(minutes * 60_000);
    },
  };
}

/** A system trash for a test: keeps what is moved into it in a temporary folder. */
export interface TestTrash {
  moveToTrash(path: string): Promise<void>;
  /** Where each item now lies in the trash, by the path it had before. */
  items: Map<string, string>;
}

export async function testTrash(): Promise<TestTrash> {
  const folder = await temporaryFolder();
  const items = new Map<string, string>();
  return {
    async moveToTrash(path) {
      const inTrash = join(folder, `${String(items.size + 1)} ${basename(path)}`);
      await rename(path, inTrash);
      items.set(path, inTrash);
    },
    items,
  };
}

export interface MachineOptions {
  clock?: TestClock;
  /** Without one, moving anything to the trash fails. */
  trash?: TestTrash;
}

/** A machine: the library module started on the given app data folder. */
export function startOn(appDataPath: string, { clock, trash }: MachineOptions = {}): Library {
  return createLibrary({
    appDataPath,
    moveToTrash: (path) =>
      trash
        ? trash.moveToTrash(path)
        : Promise.reject(new Error('nothing is moved to the trash here')),
    clock: clock ?? testClock(),
  });
}

/** A fresh machine with its own, empty app data folder. */
export async function machine(options?: MachineOptions): Promise<Library> {
  return startOn(await temporaryFolder(), options);
}

export async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
