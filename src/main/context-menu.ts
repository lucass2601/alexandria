import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron';

/**
 * Shows a German context menu on right-click: „Kopieren“ for selected text, such as a quote from
 * the book, and the usual editing commands in text fields. Electron shows none of its own.
 */
export function offerContextMenu(window: BrowserWindow): void {
  const { webContents } = window;
  webContents.on('context-menu', (_event, { isEditable, selectionText, editFlags }) => {
    const copy: MenuItemConstructorOptions = {
      label: 'Kopieren',
      enabled: editFlags.canCopy,
      click: () => {
        webContents.copy();
      },
    };
    let template: MenuItemConstructorOptions[] = [];
    if (isEditable) {
      template = [
        {
          label: 'Ausschneiden',
          enabled: editFlags.canCut,
          click: () => {
            webContents.cut();
          },
        },
        copy,
        {
          label: 'Einfügen',
          enabled: editFlags.canPaste,
          click: () => {
            webContents.paste();
          },
        },
        { type: 'separator' },
        {
          label: 'Alles auswählen',
          enabled: editFlags.canSelectAll,
          click: () => {
            webContents.selectAll();
          },
        },
      ];
    } else if (selectionText.trim() !== '') {
      template = [copy];
    }
    if (template.length > 0) Menu.buildFromTemplate(template).popup({ window });
  });
}
