import { useRef } from 'react';
import type { BookRemovalMode } from '../../../shared/api';
import { ModalDialog } from '../ModalDialog';

interface Props {
  /** The title of the book to remove. */
  title: string;
  onRemove: (mode: BookRemovalMode) => void;
  onCancel: () => void;
}

/**
 * Asks the reader before a book is removed: it goes on every machine, and they choose what happens
 * to its notes. Archiving is preselected, so that a hasty Enter never deletes notes.
 */
export function RemoveBookDialog({ title, onRemove, onCancel }: Props) {
  const archiveRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog title={`„${title}“ entfernen?`} onCancel={onCancel} initialFocus={archiveRef}>
      <p>
        Das Buch verschwindet auf allen deinen Rechnern aus der Bibliothek. Was soll mit deinen
        Notizen und dem Lesefortschritt geschehen?
      </p>
      <p className="mute small">
        Archivierte Notizen kannst du später wiederherstellen. „Alles löschen“ legt sie in den
        Papierkorb deines Systems.
      </p>
      <div className="actions">
        <button className="btn" onClick={onCancel}>
          Abbrechen
        </button>
        <button
          className="btn"
          onClick={() => {
            onRemove('deleteEverything');
          }}
        >
          Alles löschen
        </button>
        <button
          ref={archiveRef}
          className="btn primary"
          onClick={() => {
            onRemove('archiveNotes');
          }}
        >
          Notizen archivieren
        </button>
      </div>
    </ModalDialog>
  );
}
