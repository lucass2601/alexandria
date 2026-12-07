import type { Ref } from 'react';
import type { SidePanelControl } from './use-side-panels';

interface Props {
  /** Name and tooltip, e.g. „Notizbaum ein-/ausblenden“. */
  label: string;
  panel: SidePanelControl;
  className: string;
  ref?: Ref<HTMLButtonElement>;
}

/** The button that collapses and expands a side panel, or lays it over the content as a drawer. */
export function SidePanelToggle({ label, panel, className, ref }: Props) {
  return (
    <button
      ref={ref}
      className={`side-panel-toggle ${className}`}
      title={label}
      aria-label={label}
      aria-expanded={panel.shown !== 'collapsed'}
      onClick={panel.toggle}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
        <line x1="6" y1="2.5" x2="6" y2="13.5" />
      </svg>
    </button>
  );
}
