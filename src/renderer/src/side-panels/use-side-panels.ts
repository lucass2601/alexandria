import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { SidePanel } from '../../../shared/api';

/** Below this window width, in CSS pixels, the side panels are drawers (ADR 0007). */
const narrowWindowWidth = 1000;
const narrowWindow = `(width < ${String(narrowWindowWidth)}px)`;

/**
 * How a side panel shows: in a wide window `docked` beside the content or `collapsed`, giving its
 * room to the content; in a narrow window `collapsed` or as a `drawer` over the content.
 */
export type SidePanelShown = 'docked' | 'collapsed' | 'drawer';

/** One side panel of the reading view, as its toggle and its content see it. */
export interface SidePanelControl {
  shown: SidePanelShown;
  /** The reader clicked the panel's toggle. */
  toggle: () => void;
  /** Closes the panel if it is a drawer, e.g. once the reader chose something in it. */
  closeDrawer: () => void;
}

/**
 * The side panels of the reading view: the rail and the note tree. In a wide window, the reader
 * collapses and expands them, and this machine remembers that for all books; the app does not
 * close before it is saved. In a narrow window, both start collapsed, and a toggle lays its panel
 * over the content as a drawer; that is never saved, and at most one drawer is open.
 */
export function useSidePanels(
  savedCollapsed: readonly SidePanel[],
  onFailure: (error: unknown) => void,
): { narrow: boolean; rail: SidePanelControl; noteTree: SidePanelControl } {
  const [narrow, setNarrow] = useState(() => matchMedia(narrowWindow).matches);
  const [collapsed, setCollapsed] = useState<ReadonlySet<SidePanel>>(() => new Set(savedCollapsed));
  const [drawer, setDrawer] = useState<SidePanel>();
  const saving = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => window.alexandria.beforeClose(() => saving.current), []);

  useEffect(() => {
    const query = matchMedia(narrowWindow);
    const follow = () => {
      setNarrow(query.matches);
      // A drawer belongs to the narrow window it was opened in.
      setDrawer(undefined);
    };
    query.addEventListener('change', follow);
    return () => {
      query.removeEventListener('change', follow);
    };
  }, []);

  // Writes the ref only when the reader toggles, never while rendering.
  const toggleCollapsed = useCallback(
    (panel: SidePanel) => {
      const next = new Set(collapsed);
      if (!next.delete(panel)) next.add(panel);
      setCollapsed(next);
      saving.current = window.alexandria.saveCollapsedSidePanels([...next]).catch(onFailure);
    },
    [collapsed, onFailure],
  );

  function control(panel: SidePanel): SidePanelControl {
    if (narrow) {
      return {
        shown: drawer === panel ? 'drawer' : 'collapsed',
        toggle: () => {
          setDrawer((open) => (open === panel ? undefined : panel));
        },
        closeDrawer: () => {
          setDrawer((open) => (open === panel ? undefined : open));
        },
      };
    }
    return {
      shown: collapsed.has(panel) ? 'collapsed' : 'docked',
      toggle: () => {
        toggleCollapsed(panel);
      },
      closeDrawer: () => undefined,
    };
  }

  return { narrow, rail: control('rail'), noteTree: control('noteTree') };
}

/**
 * Closes a drawer once the reader presses Escape or clicks beside it, also into the book text.
 * `inside` are the drawer and its toggle: the toggle closes the drawer itself. A modal dialog the
 * drawer led to (e.g. the question before deleting) is not beside it, and Escape that something
 * else used, e.g. the field for a name to cancel naming, does not close it.
 */
export function useDrawerDismissal(
  panel: SidePanelControl,
  inside: readonly RefObject<HTMLElement | null>[],
): void {
  const isDrawer = panel.shown === 'drawer';

  const closeIfBeside = useEffectEvent((target: EventTarget | null) => {
    if (!(target instanceof Node) || isInDialog(target)) return;
    if (inside.some((element) => element.current?.contains(target))) return;
    panel.closeDrawer();
  });
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || isInDialog(event.target)) return;
    panel.closeDrawer();
  });

  useEffect(() => {
    if (!isDrawer) return;
    const onPointerDown = (event: PointerEvent) => {
      closeIfBeside(event.target);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      closeOnEscape(event);
    };
    // A click into the book text goes to the frame of a section, not to this document; the
    // frame takes the focus from the window.
    const onWindowBlur = () => {
      const focused = document.activeElement;
      if (focused instanceof HTMLIFrameElement) closeIfBeside(focused);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [isDrawer]);
}

function isInDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog') !== null;
}
