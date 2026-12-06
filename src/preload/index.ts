import { contextBridge, ipcRenderer } from 'electron';
import {
  alexandriaApiMethods,
  apiChannel,
  closeRequestedChannel,
  readyToCloseChannel,
  type AlexandriaApi,
  type AlexandriaEvents,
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
};

contextBridge.exposeInMainWorld('alexandria', { ...api, ...events });
