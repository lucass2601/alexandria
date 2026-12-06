import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { closeRequestedChannel, readyToCloseChannel } from '../shared/api';

/** How long the window waits for the renderer before it closes anyway (e.g. renderer hangs). */
const rendererTimeout = 5000;

/**
 * Lets the window close only after the renderer has saved what the reader has not saved yet
 * (reading progress, later the open note) and `afterRenderer` has run. The reader is never
 * asked anything; the window closes even if saving fails.
 */
export function saveBeforeClosing(window: BrowserWindow, afterRenderer: () => Promise<void>): void {
  let saving = false;
  let saved = false;
  window.on('close', (event) => {
    if (saved) return;
    event.preventDefault();
    if (saving) return;
    saving = true;
    rendererSaves(window)
      .then(afterRenderer)
      .catch((error: unknown) => {
        console.error('Saving before closing failed:', error);
      })
      .finally(() => {
        saved = true;
        window.close();
      });
  });
}

/** Asks the renderer to do its work before closing and waits until it is done. */
function rendererSaves(window: BrowserWindow): Promise<void> {
  const { webContents } = window;
  if (webContents.isCrashed()) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(done, rendererTimeout);
    function onReady(event: IpcMainEvent) {
      if (event.sender === webContents) done();
    }
    function done() {
      clearTimeout(timer);
      ipcMain.removeListener(readyToCloseChannel, onReady);
      resolve();
    }
    ipcMain.on(readyToCloseChannel, onReady);
    webContents.send(closeRequestedChannel);
  });
}
