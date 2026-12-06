import { contextBridge, ipcRenderer } from 'electron';
import { alexandriaApiMethods, apiChannel, type AlexandriaApi } from '../shared/api';

// Hands each API method one-to-one to the main process. The renderer sees `window.alexandria`.
const api = Object.fromEntries(
  alexandriaApiMethods.map((method) => [
    method,
    (...args: unknown[]) => ipcRenderer.invoke(apiChannel(method), ...args),
  ]),
) as unknown as AlexandriaApi;

contextBridge.exposeInMainWorld('alexandria', api);
