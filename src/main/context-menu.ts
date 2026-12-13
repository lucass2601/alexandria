import {
  Menu,
  type BrowserWindow,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron';

/** How many suggestions for a misspelled word the menu offers at most. */
const maxSuggestions = 5;

/**
 * Shows a German context menu on right-click: „Kopieren“ for selected text, such as a quote from
 * the book, and the usual editing commands in text fields, below what the spellcheck offers for a
 * misspelled word. Electron shows none of its own.
 */
export function offerContextMenu(window: BrowserWindow): void {
  const { webContents } = window;
  webContents.on('context-menu', (_event, params) => {
    const { isEditable, selectionText, editFlags, misspelledWord, dictionarySuggestions } = params;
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
        ...(misspelledWord === ''
          ? []
          : spellingItems(webContents, misspelledWord, dictionarySuggestions)),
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

/** What the menu offers for a misspelled word: suggestions, if any, and the dictionary. */
function spellingItems(
  webContents: WebContents,
  misspelledWord: string,
  suggestions: readonly string[],
): MenuItemConstructorOptions[] {
  return [
    ...suggestions.slice(0, maxSuggestions).map((suggestion) => ({
      label: suggestion,
      click: () => {
        // The right-click selected the word. Not `replaceMisspelling`: it does nothing once the
        // word has lost its red line, as when the live preview redraws the line for the cursor.
        webContents.replace(suggestion);
      },
    })),
    {
      label: 'Zum Wörterbuch hinzufügen',
      click: () => {
        // The dictionary of the session; on Windows and macOS also the one of the system.
        if (!webContents.session.addWordToSpellCheckerDictionary(misspelledWord)) {
          console.error('Adding a word to the dictionary failed.');
        }
      },
    },
    { type: 'separator' },
  ];
}
