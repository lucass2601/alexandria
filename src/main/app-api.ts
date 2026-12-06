import type { AlexandriaApi } from '../shared/api';
import type { Library } from './library/library';

/** Asks the reader for a folder. Resolves to `undefined` if the reader cancels. */
export type ChooseFolder = (
  purpose: 'existingLibrary' | 'newLibrary',
) => Promise<string | undefined>;

/** The API the renderer sees: the library module plus the system dialogs it needs. */
export function createAppApi(library: Library, chooseFolder: ChooseFolder): AlexandriaApi {
  return {
    openSavedLibrary: () => library.openSavedLibrary(),

    async chooseExistingLibrary() {
      const folder = await chooseFolder('existingLibrary');
      if (folder === undefined) return { status: 'canceled' };
      return library.openExistingLibrary(folder);
    },

    async chooseNewLibrary() {
      const folder = await chooseFolder('newLibrary');
      if (folder === undefined) return { status: 'canceled' };
      return library.createNewLibrary(folder);
    },
  };
}
