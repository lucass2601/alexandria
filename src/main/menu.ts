import { Menu, type MenuItemConstructorOptions } from 'electron';

/**
 * A German application menu. Electron's default menu is English. The edit menu also makes
 * copy and paste work on macOS, where those shortcuts only work through the menu.
 */
export function installApplicationMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Alexandria',
            submenu: [
              { role: 'about', label: 'Über Alexandria' },
              { type: 'separator' },
              { role: 'hide', label: 'Alexandria ausblenden' },
              { role: 'hideOthers', label: 'Andere ausblenden' },
              { role: 'unhide', label: 'Alle einblenden' },
              { type: 'separator' },
              { role: 'quit', label: 'Alexandria beenden' },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : [
          {
            label: 'Datei',
            submenu: [{ role: 'quit', label: 'Beenden' }],
          } satisfies MenuItemConstructorOptions,
        ]),
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Fenster',
      submenu: [
        { role: 'minimize', label: 'Minimieren' },
        { role: 'togglefullscreen', label: 'Vollbild' },
        ...(isMac
          ? ([{ role: 'close', label: 'Fenster schließen' }] satisfies MenuItemConstructorOptions[])
          : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
