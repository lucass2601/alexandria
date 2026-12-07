import { ModalDialog } from '../ModalDialog';

interface Props {
  /** The name of the note, as the note tree shows it. */
  noteName: string;
  onLoadFileVersion: () => void;
  onKeepOwnVersion: () => void;
}

/**
 * Asks the reader which version of the open note counts, after it was changed outside Alexandria
 * while they had unsaved input. Modal, and Escape does not close it: until they decide, nothing
 * else can happen in the window, so neither version gets lost on the way.
 */
export function ConflictDialog({ noteName, onLoadFileVersion, onKeepOwnVersion }: Props) {
  return (
    <ModalDialog title="Notiz von außen geändert">
      <p>
        „{noteName}“ wurde außerhalb von Alexandria geändert, während du hier noch nicht
        gespeicherte Eingaben hattest. Welche Fassung soll gelten?
      </p>
      <div className="actions">
        <button className="btn" onClick={onLoadFileVersion}>
          Datei-Fassung laden
        </button>
        {/* Neither is preselected: both versions are the reader's own work. */}
        <button className="btn" onClick={onKeepOwnVersion}>
          Meine Fassung behalten
        </button>
      </div>
    </ModalDialog>
  );
}
