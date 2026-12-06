// The typed interface between the renderer and the main process.
// The preload script exposes it as `window.alexandria`; the main process implements it.

/** Result of opening the library this machine remembers, at app start. */
export type SavedLibraryOpening =
  | { status: 'opened'; libraryPath: string }
  /** No library has been chosen on this machine yet (first start). */
  | { status: 'none' }
  /** A library is remembered, but its folder cannot be reached (e.g. the sync client is not ready). */
  | { status: 'unreachable'; libraryPath: string };

/** Result of opening a folder the reader chose as an existing library. */
export type ExistingLibraryOpening =
  | { status: 'opened'; libraryPath: string }
  /** The folder holds no library. Nothing was created in it. */
  | { status: 'notALibrary'; libraryPath: string };

/** Result of creating a new library in a folder the reader chose. */
export interface NewLibraryCreation {
  status: 'opened';
  libraryPath: string;
}

/** The reader closed the system folder dialog without choosing a folder. */
export interface FolderChoiceCanceled {
  status: 'canceled';
}

export interface AlexandriaApi {
  openSavedLibrary(): Promise<SavedLibraryOpening>;
  chooseExistingLibrary(): Promise<ExistingLibraryOpening | FolderChoiceCanceled>;
  chooseNewLibrary(): Promise<NewLibraryCreation | FolderChoiceCanceled>;
}

export type AlexandriaApiMethod = keyof AlexandriaApi;

/** Every method of {@link AlexandriaApi}; the type check below fails if one is missing. */
export const alexandriaApiMethods = [
  'openSavedLibrary',
  'chooseExistingLibrary',
  'chooseNewLibrary',
] as const satisfies readonly AlexandriaApiMethod[];

type MissingApiMethod = Exclude<AlexandriaApiMethod, (typeof alexandriaApiMethods)[number]>;
// If this line fails to compile, add the missing method name to `alexandriaApiMethods`.
export const allApiMethodsListed: [MissingApiMethod] extends [never] ? true : never = true;

/** IPC channel that carries one API method. */
export function apiChannel(method: AlexandriaApiMethod): string {
  return `alexandria:${method}`;
}
