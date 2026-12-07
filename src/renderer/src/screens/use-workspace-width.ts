import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The width of the workspace in the reading view, in CSS pixels, starting from the width saved on
 * this machine; `undefined` gives the workspace its usual width. `keep` saves a width the reader
 * chose, for all books; the app does not close before it is saved.
 */
export function useWorkspaceWidth(
  savedWidth: number | undefined,
  onFailure: (error: unknown) => void,
): {
  width: number | undefined;
  /** Shows a width without saving it, e.g. while the reader drags the divider. */
  show: (width: number) => void;
  /** Shows and saves the width the reader chose. */
  keep: (width: number) => void;
} {
  const [width, setWidth] = useState(savedWidth);
  const saving = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => window.alexandria.beforeClose(() => saving.current), []);

  const keep = useCallback(
    (chosen: number) => {
      setWidth(chosen);
      saving.current = window.alexandria.saveWorkspaceWidth(chosen).catch(onFailure);
    },
    [onFailure],
  );

  return { width, show: setWidth, keep };
}
