import type {
  ExistingLibraryOpening,
  NewLibraryCreation,
  SavedLibraryOpening,
} from '../../shared/api';
import { createLibraryFolders, isLibraryFolder } from './library-folder';
import { readMachineSettings, updateMachineSettings } from './machine-settings';

/** Everything the library module needs from the outside world. Tests replace these. */
export interface LibraryDependencies {
  /** The app data folder of this machine. Never synced. */
  appDataPath: string;
  /** Moves a file or folder to the system trash. */
  moveToTrash: (path: string) => Promise<void>;
  /** The clock. */
  now: () => Date;
}

/**
 * The library module: all logic for the library, its books, the archive, reading progress
 * and notes. Runs in the main process; the renderer reaches it only through the preload API.
 */
export interface Library {
  /** Opens the library this machine remembers. Never creates anything. */
  openSavedLibrary(): Promise<SavedLibraryOpening>;
  /** Opens a folder as an existing library and remembers it. Never creates anything. */
  openExistingLibrary(libraryPath: string): Promise<ExistingLibraryOpening>;
  /** Creates the library folders in the given folder, opens it and remembers it. */
  createNewLibrary(libraryPath: string): Promise<NewLibraryCreation>;
}

export function createLibrary(dependencies: LibraryDependencies): Library {
  const { appDataPath } = dependencies;

  async function remember(libraryPath: string): Promise<void> {
    await updateMachineSettings(appDataPath, { libraryPath });
  }

  return {
    async openSavedLibrary() {
      const { libraryPath } = await readMachineSettings(appDataPath);
      if (libraryPath === undefined) return { status: 'none' };
      if (!(await isLibraryFolder(libraryPath))) return { status: 'unreachable', libraryPath };
      return { status: 'opened', libraryPath };
    },

    async openExistingLibrary(libraryPath) {
      if (!(await isLibraryFolder(libraryPath))) return { status: 'notALibrary', libraryPath };
      await remember(libraryPath);
      return { status: 'opened', libraryPath };
    },

    async createNewLibrary(libraryPath) {
      await createLibraryFolders(libraryPath);
      await remember(libraryPath);
      return { status: 'opened', libraryPath };
    },
  };
}
