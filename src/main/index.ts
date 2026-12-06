import { join } from 'node:path';
import { app, BrowserWindow, shell } from 'electron';
import { createAppApi } from './app-api';
import { systemFolderDialog } from './dialogs';
import { serveApi } from './ipc';
import { createLibrary } from './library/library';
import { installApplicationMenu } from './menu';

// End-to-end tests start the app with a temporary app data folder.
const appDataOverride = process.env.ALEXANDRIA_APP_DATA_DIR;
if (appDataOverride) app.setPath('userData', appDataOverride);

let mainWindow: BrowserWindow | undefined;

function createMainWindow(): BrowserWindow {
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
  window.on('closed', () => {
    mainWindow = undefined;
  });

  // The window only ever shows the app itself.
  window.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return window;
}

void app.whenReady().then(() => {
  const library = createLibrary({
    appDataPath: app.getPath('userData'),
    moveToTrash: (path) => shell.trashItem(path),
    now: () => new Date(),
  });
  serveApi(
    createAppApi(
      library,
      systemFolderDialog(() => mainWindow),
    ),
  );
  installApplicationMenu();
  mainWindow = createMainWindow();

  app.on('activate', () => {
    mainWindow ??= createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
