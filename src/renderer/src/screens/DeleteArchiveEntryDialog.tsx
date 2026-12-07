import { useRef } from 'react';
import { ModalDialog } from '../ModalDialog';

interface Props {
  /** The title of the archived book. */
  title: string;
  onDelete: () => void;
  onCancel: () => void;
}

/**
 * Asks the reader before an archive entry is deleted for good. Canceling is preselected, so that a
 * hasty Enter never deletes notes.
 */
export function DeleteArchiveEntryDialog({ title, onDelete, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog
      title={`Notizen zu ‚${title}‘ endgültig löschen?`}
      onCancel={onCancel}
      initialFocus={cancelRef}
    >
      <p>Das lässt sich in Alexandria nicht rückgängig machen.</p>
      <p className="mute small">Die Notizen landen im Papierkorb deines Systems.</p>
      <div className="actions">
        <button ref={cancelRef} className="btn" onClick={onCancel}>
          Abbrechen
        </button>
        <button className="btn danger" onClick={onDelete}>
          Endgültig löschen
        </button>
      </div>
    </ModalDialog>
  );
}
