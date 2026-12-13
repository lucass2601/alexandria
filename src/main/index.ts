import { join } from 'node:path';
import { app, BrowserWindow, session, shell } from 'electron';
import {
  noteFolderChangedChannel,
  noteTreeMenuChosenChannel,
  saveRequestedChannel,
} from '../shared/api';
import { createAppApi } from './app-api';
import { closeWhenRendererAgrees } from './closing';
import { offerContextMenu } from './context-menu';
import { systemDialogs } from './dialogs';
import { serveApi } from './ipc';
import { createLibrary, type Clock, type Library } from './library/library';
import { installApplicationMenu } from './menu';
import { registerNoteImageScheme, serveNoteImages } from './note-images';
import { popUpNoteTreeMenu } from './note-tree-menu';
import { startSpellcheck } from './spellcheck';

// End-to-end tests start the app with a temporary app data folder.
const appDataOverride = process.env.ALEXANDRIA_APP_DATA_DIR;
if (appDataOverride) app.setPath('userData', appDataOverride);

registerNoteImageScheme();

const systemClock: Clock = {
  now: () => new Date(),
  setTimer: (delayMilliseconds, action) => {
    const timer = setTimeout(action, delayMilliseconds);
    return () => {
      clearTimeout(timer);
    };
  },
};

let mainWindow: BrowserWindow | undefined;
let quitting = false;

function createMainWindow(library: Library): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 480,
    title: 'Alexandria',
    backgroundColor: '#fbfaf7',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => {
    window.show();
  });
  // Nothing the reader has done gets lost: first the renderer hands over what is pending, or asks
  // the reader if their input would get lost anyway, then the library writes what it still holds
  // back.
  closeWhenRendererAgrees(window, {
    afterRenderer: () => library.flushReadingProgress(),
    onCanceled: () => {
      // The reader kept the app open; closing the window later must not quit it on macOS.
      quitting = false;
    },
  });
  window.on('closed', () => {
    mainWindow = undefined;
    // Closing the window held up quitting; on macOS the app would otherwise stay open.
    if (quitting) app.quit();
  });

  // The window only ever shows the app itself, and its frames only the book's sections, which the
  // app loads as `blob:` documents. Links from books go to the system's browser (openExternalLink).
  window.webContents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame || !event.url.startsWith('blob:')) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  offerContextMenu(window);

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return window;
}

void app.whenReady().then(async () => {
  const library = createLibrary({
    appDataPath: app.getPath('userData'),
    moveToTrash: (path) => shell.trashItem(path),
    clock: systemClock,
  });
  serveApi(
    createAppApi(library, {
      dialogs: systemDialogs(() => mainWindow),
      // End-to-end tests replace `shell.openExternal` in the main process.
      browser: { open: (url) => shell.openExternal(url) },
      // End-to-end tests replace `shell.showItemInFolder` and the menu's `popup`.
      fileManager: {
        showItem: (path) => {
          shell.showItemInFolder(path);
        },
      },
      menus: {
        showNoteTreeMenu: (target, choose) => {
          if (mainWindow) popUpNoteTreeMenu(mainWindow, target, choose);
        },
      },
      events: {
        noteFolderChanged: (change) => {
          mainWindow?.webContents.send(noteFolderChangedChannel, change);
        },
        noteTreeMenuChosen: (choice) => {
          mainWindow?.webContents.send(noteTreeMenuChosenChannel, choice);
        },
      },
    }),
  );
  serveNoteImages(library);
  // Settings the app cannot read count as not set: the spellcheck is on.
  const spellcheck = await library.readSpellcheck().catch(() => true);
  startSpellcheck(session.defaultSession, spellcheck);
  installApplicationMenu(
    {
      save: () => {
        mainWindow?.webContents.send(saveRequestedChannel);
      },
      setSpellcheck: (on) => {
        session.defaultSession.setSpellCheckerEnabled(on);
        library.saveSpellcheck(on).catch((error: unknown) => {
          console.error('Remembering the spellcheck failed:', error);
        });
      },
    },
    { spellcheck },
  );
  mainWindow = createMainWindow(library);

  app.on('activate', () => {
    mainWindow ??= createMainWindow(library);
  });
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
