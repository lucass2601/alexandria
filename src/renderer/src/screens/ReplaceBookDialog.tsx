import { useRef } from 'react';
import { ModalDialog } from '../ModalDialog';

interface Props {
  /** The title of the book in the library whose file would be replaced. */
  title: string;
  onReplace: () => void;
  onCancel: () => void;
}

/**
 * Asks the reader whether a file with the book ID of a book in the library, but other content
 * (e.g. a corrected edition), replaces that book's file. Notes and reading progress stay either way.
 */
export function ReplaceBookDialog({ title, onReplace, onCancel }: Props) {
  const replaceRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog title={`„${title}“ ersetzen?`} onCancel={onCancel} initialFocus={replaceRef}>
      <p>
        Diese Datei ist eine andere Fassung von „{title}“, zum Beispiel eine korrigierte Ausgabe.
        Soll sie die bisherige Datei in Alexandria ersetzen?
      </p>
      <p className="mute small">Deine Notizen und dein Lesefortschritt bleiben erhalten.</p>
      <div className="actions">
        <button className="btn" onClick={onCancel}>
          Abbrechen
        </button>
        <button ref={replaceRef} className="btn primary" onClick={onReplace}>
          Ersetzen
        </button>
      </div>
    </ModalDialog>
  );
}
