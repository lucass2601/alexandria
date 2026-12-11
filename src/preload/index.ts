import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  alexandriaApiMethods,
  apiChannel,
  askingBeforeCloseChannel,
  closeAnsweredChannel,
  closeRequestedChannel,
  noteFolderChangedChannel,
  noteTreeMenuChosenChannel,
  saveRequestedChannel,
  type AlexandriaApi,
  type AlexandriaEvents,
  type AlexandriaFiles,
  type CloseAnswer,
  type NoteFolderChange,
  type NoteTreeMenuChoice,
} from '../shared/api';

// Hands each API method one-to-one to the main process. The renderer sees `window.alexandria`.
const api = Object.fromEntries(
  alexandriaApiMethods.map((method) => [
    method,
    (...args: unknown[]) => ipcRenderer.invoke(apiChannel(method), ...args),
  ]),
) as unknown as AlexandriaApi;

// What the renderer registered to be done or asked before the app closes.
type CloseQuestion = (askingReader: () => void) => Promise<CloseAnswer>;
const questionsBeforeClose = new Set<CloseQuestion>();

ipcRenderer.on(closeRequestedChannel, () => {
  function askingReader() {
    ipcRenderer.send(askingBeforeCloseChannel);
  }
  // Failed work must not keep the app from closing; only the reader's „Abbrechen“ does.
  void Promise.allSettled([...questionsBeforeClose].map((question) => question(askingReader))).then(
    (answers) => {
      const canceled = answers.some(
        (answer) => answer.status === 'fulfilled' && answer.value === 'cancel',
      );
      const answer: CloseAnswer = canceled ? 'cancel' : 'close';
      ipcRenderer.send(closeAnsweredChannel, answer);
    },
  );
});

function askBeforeClose(question: CloseQuestion): () => void {
  questionsBeforeClose.add(question);
  return () => {
    questionsBeforeClose.delete(question);
  };
}

const events: AlexandriaEvents = {
  beforeClose(work) {
    return askBeforeClose(async () => {
      await work();
      return 'close';
    });
  },

  askBeforeClose,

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

  onNoteTreeMenuChoice(listener) {
    function onChoice(_event: unknown, choice: NoteTreeMenuChoice) {
      listener(choice);
    }
    ipcRenderer.on(noteTreeMenuChosenChannel, onChoice);
    return () => {
      ipcRenderer.removeListener(noteTreeMenuChosenChannel, onChoice);
    };
  },
};

const files: AlexandriaFiles = {
  pathOfFile: (file) => webUtils.getPathForFile(file),
};

contextBridge.exposeInMainWorld('alexandria', { ...api, ...events, ...files });
