import type { AlexandriaApi, AlexandriaEvents, AlexandriaFiles } from '../../shared/api';

declare global {
  interface Window {
    /** Provided by the preload script. */
    readonly alexandria: AlexandriaApi & AlexandriaEvents & AlexandriaFiles;
  }
}
