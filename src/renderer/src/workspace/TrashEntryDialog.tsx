import { useRef } from 'react';
import { ModalDialog } from '../ModalDialog';

/**
 * An entry of the note tree the reader is about to move to the trash, named as the tree shows it:
 * a note without `.md`.
 */
export type TrashedEntry =
  | { kind: 'note'; name: string }
  /** `fileCount`: how many files lie in the folder, in all its subfolders too. */
  | { kind: 'folder'; name: string; fileCount: number };

interface Props {
  entry: TrashedEntry;
  onTrash: () => void;
  onCancel: () => void;
}

/**
 * Asks the reader before a note or folder of the note tree goes to the system trash, naming how
 * many files a folder takes with it. The trash keeps them, so the reader can confirm with Enter as
 * in a file explorer; Escape cancels.
 */
export function TrashEntryDialog({ entry, onTrash, onCancel }: Props) {
  const trashRef = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog title={questionFor(entry)} onCancel={onCancel} initialFocus={trashRef}>
      <p className="mute small">Aus dem Papierkorb deines Systems kannst du es zurückholen.</p>
      <div className="actions">
        <button className="btn" onClick={onCancel}>
          Abbrechen
        </button>
        <button ref={trashRef} className="btn danger" onClick={onTrash}>
          In den Papierkorb
        </button>
      </div>
    </ModalDialog>
  );
}

function questionFor(entry: TrashedEntry): string {
  const { name } = entry;
  if (entry.kind === 'note') return `‚${name}‘ in den Papierkorb legen?`;
  const { fileCount } = entry;
  switch (fileCount) {
    case 0:
      return `Leeren Ordner ‚${name}‘ in den Papierkorb legen?`;
    case 1:
      return `Ordner ‚${name}‘ mit 1 Datei in den Papierkorb legen?`;
    default:
      return `Ordner ‚${name}‘ mit ${String(fileCount)} Dateien in den Papierkorb legen?`;
  }
}
