import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import {
  askingBeforeCloseChannel,
  closeAnsweredChannel,
  closeRequestedChannel,
  type CloseAnswer,
} from '../shared/api';

/**
 * How long the window waits for the renderer before it closes anyway (e.g. renderer hangs). Does
 * not count while the renderer shows the reader a warning.
 */
const rendererTimeout = 5000;

interface Closing {
  /** Runs after the renderer agreed to close, before the window goes. */
  afterRenderer: () => Promise<void>;
  /** The reader chose „Abbrechen“ in a warning of the renderer: the window stays open. */
  onCanceled: () => void;
}

/**
 * Lets the window close only after the renderer agreed: it first saves what the reader has not
 * saved yet (reading progress, the open note) and, only if the reader's input would get lost
 * anyway, asks them. While it asks, the window waits as long as the reader takes. Then
 * `afterRenderer` runs. Saving that fails without the reader being asked does not keep the window
 * open, nor does a renderer that does not answer in time.
 */
export function closeWhenRendererAgrees(window: BrowserWindow, closing: Closing): void {
  let waiting = false;
  let agreed = false;
  window.on('close', (event) => {
    if (agreed) return;
    event.preventDefault();
    // Closing again while the renderer is still at it, e.g. while the reader sees a warning.
    if (waiting) return;
    waiting = true;
    void rendererAnswer(window).then(async (answer) => {
      waiting = false;
      if (answer === 'cancel') {
        closing.onCanceled();
        return;
      }
      try {
        await closing.afterRenderer();
      } catch (error) {
        console.error('Saving before closing failed:', error);
      }
      agreed = true;
      if (!window.isDestroyed()) window.close();
    });
  });
}

/** Asks the renderer whether the window may close and waits for its answer. */
function rendererAnswer(window: BrowserWindow): Promise<CloseAnswer> {
  const { webContents } = window;
  if (webContents.isCrashed()) return Promise.resolve('close');
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      answered('close');
    }, rendererTimeout);
    function onAsking(event: IpcMainEvent) {
      // The reader decides; there is no time limit on that.
      if (event.sender === webContents) clearTimeout(timer);
    }
    function onAnswer(event: IpcMainEvent, answer: unknown) {
      if (event.sender === webContents) answered(answer === 'cancel' ? 'cancel' : 'close');
    }
    function onRendererGone() {
      answered('close');
    }
    function answered(answer: CloseAnswer) {
      clearTimeout(timer);
      ipcMain.removeListener(askingBeforeCloseChannel, onAsking);
      ipcMain.removeListener(closeAnsweredChannel, onAnswer);
      webContents.removeListener('render-process-gone', onRendererGone);
      resolve(answer);
    }
    ipcMain.on(askingBeforeCloseChannel, onAsking);
    ipcMain.on(closeAnsweredChannel, onAnswer);
    // Nobody is left to answer, e.g. the renderer crashed while it showed a warning.
    webContents.once('render-process-gone', onRendererGone);
    webContents.send(closeRequestedChannel);
  });
}
