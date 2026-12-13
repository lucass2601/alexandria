import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sidePanels, type NotePath, type SidePanel } from '../../shared/api';
import { isFileNotFound, writeFileAtomically } from './files';

/** What this machine remembers about itself. Lives in the app data folder and is never synced. */
export interface MachineSettings {
  libraryPath?: string;
  /** The width the reader gave the workspace in the reading view, in CSS pixels. */
  workspaceWidth?: number;
  /** The folders of the note tree the reader collapsed, by book ID. */
  collapsedNoteFolders?: Readonly<Record<string, readonly NotePath[]>>;
  /** The side panels the reader collapsed in a wide window, for all books. */
  collapsedSidePanels?: readonly SidePanel[];
  /** Whether the editor of a note checks the spelling. */
  spellcheck?: boolean;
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
 * Changes some settings and keeps the others. The change gets the settings as they are. Callers
 * must not change the settings concurrently: one change could overwrite the other.
 */
export async function updateMachineSettings(
  appDataPath: string,
  change: (settings: MachineSettings) => Partial<MachineSettings>,
): Promise<void> {
  const current = await readMachineSettings(appDataPath);
  const settings = { ...current, ...change(current) };
  await mkdir(appDataPath, { recursive: true });
  await writeFileAtomically(join(appDataPath, settingsFile), JSON.stringify(settings, null, 2));
}

/**
 * Unreadable settings count as not set: the reader then simply chooses the library again, the
 * workspace gets its usual width, or the spellcheck is on.
 */
function parseMachineSettings(content: string): MachineSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return {};
  }
  if (!isObject(parsed)) return {};
  const { libraryPath, workspaceWidth, collapsedNoteFolders, collapsedSidePanels, spellcheck } =
    parsed;
  const settings: MachineSettings = {};
  if (typeof libraryPath === 'string') settings.libraryPath = libraryPath;
  if (isWidth(workspaceWidth)) settings.workspaceWidth = workspaceWidth;
  if (isObject(collapsedNoteFolders)) {
    settings.collapsedNoteFolders = parseCollapsedNoteFolders(collapsedNoteFolders);
  }
  if (Array.isArray(collapsedSidePanels)) {
    settings.collapsedSidePanels = parseSidePanels(collapsedSidePanels);
  }
  if (typeof spellcheck === 'boolean') settings.spellcheck = spellcheck;
  return settings;
}

/** Keeps the books with a list of folders, and of each list the folders that are text. */
function parseCollapsedNoteFolders(
  byBook: Record<string, unknown>,
): Record<string, readonly NotePath[]> {
  const parsed: Record<string, readonly NotePath[]> = {};
  for (const [bookId, folders] of Object.entries(byBook)) {
    if (Array.isArray(folders)) {
      parsed[bookId] = folders.filter((folder): folder is string => typeof folder === 'string');
    }
  }
  return parsed;
}

/** Keeps the side panels Alexandria knows, each once. */
function parseSidePanels(panels: unknown[]): SidePanel[] {
  const known = panels.filter((panel): panel is SidePanel =>
    sidePanels.some((sidePanel) => sidePanel === panel),
  );
  return [...new Set(known)];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
