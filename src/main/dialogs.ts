import { dialog, type BrowserWindow } from 'electron';
import type { ChooseFolder } from './app-api';

const folderDialogTexts = {
  existingLibrary: { title: 'Bestehende Bibliothek öffnen', buttonLabel: 'Bibliothek öffnen' },
  newLibrary: { title: 'Ordner für die neue Bibliothek wählen', buttonLabel: 'Bibliothek anlegen' },
} as const;

/** The system folder dialog. End-to-end tests replace `dialog.showOpenDialog` in the main process. */
export function systemFolderDialog(window: () => BrowserWindow | undefined): ChooseFolder {
  return async (purpose) => {
    const options: Electron.OpenDialogOptions = {
      ...folderDialogTexts[purpose],
      properties: ['openDirectory', 'createDirectory'],
    };
    const parent = window();
    const result = await (parent
      ? dialog.showOpenDialog(parent, options)
      : dialog.showOpenDialog(options));
    return result.canceled ? undefined : result.filePaths[0];
  };
}
