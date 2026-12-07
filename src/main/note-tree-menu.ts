import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';
import type { NoteTreeCommand, NoteTreeTarget } from '../shared/api';

/** What the reader can choose in the menu of the note tree. */
export type NoteTreeMenuItem = NoteTreeCommand | 'showInFileManager';

/**
 * Shows the system's context menu of the note tree in the window, for what the reader
 * right-clicked: a subfolder or a note can also be renamed and deleted, the free area cannot. What a command
 * acts on is up to the caller.
 */
export function popUpNoteTreeMenu(
  window: BrowserWindow,
  target: NoteTreeTarget,
  choose: (item: NoteTreeMenuItem) => void,
): void {
  function item(label: string, chosen: NoteTreeMenuItem): MenuItemConstructorOptions {
    return {
      label,
      click: () => {
        choose(chosen);
      },
    };
  }
  const forEntry: MenuItemConstructorOptions[] =
    target.kind === 'noteFolder'
      ? []
      : [{ type: 'separator' }, item('Umbenennen', 'rename'), item('Löschen', 'delete')];
  Menu.buildFromTemplate([
    item('Neue Notiz', 'newNote'),
    item('Neuer Ordner', 'newFolder'),
    ...forEntry,
    { type: 'separator' },
    // Named as the system names its file manager.
    item(
      process.platform === 'darwin' ? 'Im Finder zeigen' : 'Im Datei-Explorer zeigen',
      'showInFileManager',
    ),
  ]).popup({ window });
}
