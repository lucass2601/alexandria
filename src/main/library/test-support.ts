// Helpers for the tests of the library module (Seam 1): real temporary folders, and machines
// simulated as module instances with their own app data folder.
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { createLibrary, type Library } from './library';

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

/** A clock the test moves forward by hand. */
export interface TestClock {
  now: () => Date;
  advanceMinutes: (minutes: number) => void;
}

export function testClock(start = '2026-12-06T12:00:00Z'): TestClock {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advanceMinutes: (minutes) => {
      current += minutes * 60_000;
    },
  };
}

/** A machine: the library module started on the given app data folder. */
export function startOn(appDataPath: string, clock: TestClock = testClock()): Library {
  return createLibrary({
    appDataPath,
    moveToTrash: () => Promise.reject(new Error('nothing is moved to the trash here')),
    now: clock.now,
  });
}

/** A fresh machine with its own, empty app data folder. */
export async function machine(clock?: TestClock): Promise<Library> {
  return startOn(await temporaryFolder(), clock);
}

export async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
