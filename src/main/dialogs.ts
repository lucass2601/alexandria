import { dialog, type BrowserWindow } from 'electron';
import type { SystemDialogs } from './app-api';

const folderDialogTexts = {
  existingLibrary: { title: 'Bestehende Bibliothek öffnen', buttonLabel: 'Bibliothek öffnen' },
  newLibrary: { title: 'Ordner für die neue Bibliothek wählen', buttonLabel: 'Bibliothek anlegen' },
} as const;

const bookFileDialogTexts = {
  bookToAdd: { title: 'Buch hinzufügen', buttonLabel: 'Hinzufügen' },
  missingBookFile: { title: 'Datei des Buchs auswählen', buttonLabel: 'Auswählen' },
} as const;

/** The dialogs of the system. End-to-end tests replace `dialog.showOpenDialog` in the main process. */
export function systemDialogs(window: () => BrowserWindow | undefined): SystemDialogs {
  async function chooseOne(options: Electron.OpenDialogOptions): Promise<string | undefined> {
    const parent = window();
    const result = await (parent
      ? dialog.showOpenDialog(parent, options)
      : dialog.showOpenDialog(options));
    return result.canceled ? undefined : result.filePaths[0];
  }

  return {
    chooseFolder: (purpose) =>
      chooseOne({
        ...folderDialogTexts[purpose],
        properties: ['openDirectory', 'createDirectory'],
      }),

    chooseBookFile: (purpose) =>
      chooseOne({
        ...bookFileDialogTexts[purpose],
        filters: [{ name: 'E-Books (EPUB)', extensions: ['epub'] }],
        properties: ['openFile'],
      }),
  };
}
