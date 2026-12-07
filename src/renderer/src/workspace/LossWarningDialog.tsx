import { useRef } from 'react';
import { ModalDialog } from '../ModalDialog';
import type { LeavingAction, LossWarning } from './use-open-note';

/** The button with which the reader goes on although their input gets lost. */
const goOnAnywayLabel: Record<LeavingAction, string> = {
  closeApp: 'Trotzdem schließen',
  leaveReadingView: 'Trotzdem verlassen',
  openOtherNote: 'Trotzdem öffnen',
  renameEntry: 'Trotzdem umbenennen',
  moveEntry: 'Trotzdem verschieben',
  deleteEntry: 'Trotzdem löschen',
};

/**
 * Asks the reader before their input in the open note gets lost. Shown only when saving it at
 * once did not work; otherwise Alexandria goes on without asking. „Abbrechen“ is the answer that
 * loses nothing: it has the focus first, and Escape chooses it.
 */
export function LossWarningDialog({ warning }: { warning: LossWarning }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog title="Nicht gespeichert" onCancel={warning.cancel} initialFocus={cancelRef}>
      <p>Deine Änderungen an ‚{warning.noteName}‘ konnten nicht gespeichert werden.</p>
      <div className="actions">
        <button className="btn" ref={cancelRef} onClick={warning.cancel}>
          Abbrechen
        </button>
        <button className="btn danger" onClick={warning.goOnAnyway}>
          {goOnAnywayLabel[warning.action]}
        </button>
      </div>
    </ModalDialog>
  );
}
