import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isFileNotFound, writeFileAtomically } from './files';

/** What this machine remembers about itself. Lives in the app data folder and is never synced. */
export interface MachineSettings {
  libraryPath?: string;
  /** The width the reader gave the workspace in the reading view, in CSS pixels. */
  workspaceWidth?: number;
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

/**
 * Changes some settings and keeps the others. Callers must not change the settings concurrently:
 * one change could overwrite the other.
 */
export async function updateMachineSettings(
  appDataPath: string,
  change: Partial<MachineSettings>,
): Promise<void> {
  const settings = { ...(await readMachineSettings(appDataPath)), ...change };
  await mkdir(appDataPath, { recursive: true });
  await writeFileAtomically(join(appDataPath, settingsFile), JSON.stringify(settings, null, 2));
}

/**
 * Unreadable settings count as not set: the reader then simply chooses the library again, or the
 * workspace gets its usual width.
 */
function parseMachineSettings(content: string): MachineSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null) return {};
  const { libraryPath, workspaceWidth } = parsed as Record<string, unknown>;
  const settings: MachineSettings = {};
  if (typeof libraryPath === 'string') settings.libraryPath = libraryPath;
  if (isWidth(workspaceWidth)) settings.workspaceWidth = workspaceWidth;
  return settings;
}

function isWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
