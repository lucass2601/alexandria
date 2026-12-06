import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** What this machine remembers about itself. Lives in the app data folder and is never synced. */
export interface MachineSettings {
  libraryPath?: string;
}

const settingsFile = 'settings.json';

export async function readMachineSettings(appDataPath: string): Promise<MachineSettings> {
  let content: string;
  try {
    content = await readFile(join(appDataPath, settingsFile), 'utf8');
  } catch (error) {
    if (isFileNotFound(error)) return {};
    throw error;
  }
  return parseMachineSettings(content);
}

export async function updateMachineSettings(
  appDataPath: string,
  change: Partial<MachineSettings>,
): Promise<void> {
  const settings = { ...(await readMachineSettings(appDataPath)), ...change };
  await mkdir(appDataPath, { recursive: true });
  // Write a temporary file and rename it, so a crash never leaves half-written settings.
  const target = join(appDataPath, settingsFile);
  const temporary = `${target}.tmp`;
  await writeFile(temporary, JSON.stringify(settings, null, 2), 'utf8');
  await rename(temporary, target);
}

/** Unreadable settings count as empty: the reader then simply chooses the library again. */
function parseMachineSettings(content: string): MachineSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null) return {};
  const { libraryPath } = parsed as Record<string, unknown>;
  return typeof libraryPath === 'string' ? { libraryPath } : {};
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
