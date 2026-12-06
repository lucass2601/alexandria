import { useEffect, useId, useRef } from 'react';

interface Props {
  /** The name of the note, as the note tree shows it. */
  noteName: string;
  onLoadFileVersion: () => void;
  onKeepOwnVersion: () => void;
}

/**
 * Asks the reader which version of the open note counts, after it was changed outside Alexandria
 * while they had unsaved input. Modal: until they decide, nothing else can happen in the window,
 * so neither version gets lost on the way.
 */
export function ConflictDialog({ noteName, onLoadFileVersion, onKeepOwnVersion }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape would close it without a decision.
        event.preventDefault();
      }}
    >
      <h2 id={titleId}>Notiz von außen geändert</h2>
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
    </dialog>
  );
}
