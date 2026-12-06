import { ipcMain } from 'electron';
import { alexandriaApiMethods, apiChannel, type AlexandriaApi } from '../shared/api';

type ApiHandlers = Record<keyof AlexandriaApi, (...args: unknown[]) => Promise<unknown>>;

/** Serves every method of the API to the renderer, one IPC channel per method. */
export function serveApi(api: AlexandriaApi): void {
  const handlers = api as unknown as ApiHandlers;
  for (const method of alexandriaApiMethods) {
    ipcMain.handle(apiChannel(method), (_event, ...args: unknown[]) => handlers[method](...args));
  }
}
