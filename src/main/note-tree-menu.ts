import { Menu, type BrowserWindow } from 'electron';
import type { NoteTreeCommand } from '../shared/api';

/** What the reader can choose in the menu of the note tree. */
export type NoteTreeMenuItem = NoteTreeCommand | 'showInFileManager';

/**
 * Shows the system's context menu of the note tree in the window. The same for a subfolder, a note
 * and the free area: what a command acts on is up to the caller.
 */
export function popUpNoteTreeMenu(
  window: BrowserWindow,
  choose: (item: NoteTreeMenuItem) => void,
): void {
  Menu.buildFromTemplate([
    {
      label: 'Neue Notiz',
      click: () => {
        choose('newNote');
      },
    },
    {
      label: 'Neuer Ordner',
      click: () => {
        choose('newFolder');
      },
    },
    { type: 'separator' },
    {
      // Named as the system names its file manager.
      label: process.platform === 'darwin' ? 'Im Finder zeigen' : 'Im Datei-Explorer zeigen',
      click: () => {
        choose('showInFileManager');
      },
    },
  ]).popup({ window });
}
