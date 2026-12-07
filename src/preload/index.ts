import { contextBridge, ipcRenderer } from 'electron';
import {
  alexandriaApiMethods,
  apiChannel,
  closeRequestedChannel,
  noteFolderChangedChannel,
  readyToCloseChannel,
  saveRequestedChannel,
  type AlexandriaApi,
  type AlexandriaEvents,
  type NoteFolderChange,
} from '../shared/api';

// Hands each API method one-to-one to the main process. The renderer sees `window.alexandria`.
const api = Object.fromEntries(
  alexandriaApiMethods.map((method) => [
    method,
    (...args: unknown[]) => ipcRenderer.invoke(apiChannel(method), ...args),
  ]),
) as unknown as AlexandriaApi;

// Work the renderer registered to be done before the app closes.
const workBeforeClose = new Set<() => Promise<void>>();

ipcRenderer.on(closeRequestedChannel, () => {
  // Failed work must not keep the app from closing; the main process closes anyway.
  void Promise.allSettled([...workBeforeClose].map((work) => work())).then(() => {
    ipcRenderer.send(readyToCloseChannel);
  });
});

const events: AlexandriaEvents = {
  beforeClose(work) {
    workBeforeClose.add(work);
    return () => {
      workBeforeClose.delete(work);
    };
  },

  onNoteFolderChange(listener) {
    function onChange(_event: unknown, change: NoteFolderChange) {
      listener(change);
    }
    ipcRenderer.on(noteFolderChangedChannel, onChange);
    return () => {
      ipcRenderer.removeListener(noteFolderChangedChannel, onChange);
    };
  },

  onSaveRequested(listener) {
    function onRequest() {
      listener();
    }
    ipcRenderer.on(saveRequestedChannel, onRequest);
    return () => {
      ipcRenderer.removeListener(saveRequestedChannel, onRequest);
    };
  },
};

contextBridge.exposeInMainWorld('alexandria', { ...api, ...events });
