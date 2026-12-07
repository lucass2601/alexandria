import { useRef, type RefObject } from 'react';

interface Props {
  /** The grid of the reading view; its last column is the workspace. */
  layout: RefObject<HTMLElement | null>;
  /** While the reader drags: the width the workspace should get, unchecked. */
  onResize: (width: number) => void;
  /** When the reader lets go: the width the workspace got, within the limits of the layout. */
  onResized: (width: number) => void;
}

/**
 * The divider between book text and workspace. Dragging it to the left widens the workspace,
 * dragging it to the right narrows it. The layout keeps both within their limits.
 */
export function WorkspaceDivider({ layout, onResize, onResized }: Props) {
  // Where the drag started: the pointer, and the width the workspace had then.
  const dragStart = useRef<{ x: number; width: number }>(undefined);

  function shownWorkspaceWidth(): number | undefined {
    if (!layout.current) return undefined;
    // The resolved column widths, e.g. "200px 640px 6px 434px".
    const columns = getComputedStyle(layout.current).gridTemplateColumns.split(' ');
    const width = Math.round(Number.parseFloat(columns.at(-1) ?? ''));
    return Number.isFinite(width) ? width : undefined;
  }

  return (
    <div
      className="workspace-divider"
      role="separator"
      aria-orientation="vertical"
      aria-label="Breite des Arbeitsbereichs"
      onPointerDown={(event) => {
        const width = shownWorkspaceWidth();
        if (event.button !== 0 || width === undefined) return;
        // No text selection while dragging; the divider gets every move, also over the book text.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragStart.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (!dragStart.current) return;
        onResize(dragStart.current.width - (event.clientX - dragStart.current.x));
      }}
      // Also when the drag is canceled, e.g. by the system: the workspace keeps what it shows.
      onLostPointerCapture={() => {
        if (!dragStart.current) return;
        dragStart.current = undefined;
        const width = shownWorkspaceWidth();
        if (width !== undefined) onResized(width);
      }}
    />
  );
}
