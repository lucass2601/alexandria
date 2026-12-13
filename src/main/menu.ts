import { Menu, type MenuItemConstructorOptions } from 'electron';

/** What the menu asks the app to do. */
export interface MenuActions {
  /** The reader wants the open note saved at once. */
  save: () => void;
  /** The reader turned the spellcheck on or off. */
  setSpellcheck: (on: boolean) => void;
}

/** What the menu shows when the app starts. */
export interface MenuState {
  /** Whether the spellcheck is on. */
  spellcheck: boolean;
}

/**
 * A German application menu. Electron's default menu is English. The edit menu also makes
 * copy and paste work on macOS, where those shortcuts only work through the menu; likewise
 * „Speichern“ makes Cmd+S work there.
 */
export function installApplicationMenu(actions: MenuActions, state: MenuState): void {
  const isMac = process.platform === 'darwin';
  const save: MenuItemConstructorOptions = {
    label: 'Speichern',
    accelerator: 'CmdOrCtrl+S',
    click: actions.save,
  };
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
          // „Ablage“ is the German name of the file menu on macOS.
          { label: 'Ablage', submenu: [save] } satisfies MenuItemConstructorOptions,
        ]
      : [
          {
            label: 'Datei',
            submenu: [save, { type: 'separator' }, { role: 'quit', label: 'Beenden' }],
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
        { type: 'separator' },
        {
          label: 'Rechtschreibprüfung',
          type: 'checkbox',
          checked: state.spellcheck,
          // The menu ticks or clears the entry itself before the click arrives.
          click: (entry) => {
            actions.setSpellcheck(entry.checked);
          },
        },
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
