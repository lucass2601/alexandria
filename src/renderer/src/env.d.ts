import type { AlexandriaApi } from '../../shared/api';

declare global {
  interface Window {
    /** Provided by the preload script. */
    readonly alexandria: AlexandriaApi;
  }
}
