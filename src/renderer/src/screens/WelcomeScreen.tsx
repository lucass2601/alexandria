import { useState } from 'react';

interface Props {
  onOpened: (libraryPath: string) => void;
  onFailure: (error: unknown) => void;
}

/** First start: the reader opens an existing library or creates a new one. */
export function WelcomeScreen({ onOpened, onFailure }: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

  async function choose(kind: 'existing' | 'new') {
    setBusy(true);
    setNotice(undefined);
    try {
      const result =
        kind === 'existing'
          ? await window.alexandria.chooseExistingLibrary()
          : await window.alexandria.chooseNewLibrary();
      switch (result.status) {
        case 'opened':
          onOpened(result.libraryPath);
          break;
        case 'notALibrary':
          setNotice(`In diesem Ordner liegt keine Alexandria-Bibliothek: ${result.libraryPath}`);
          break;
        case 'canceled':
          break;
      }
    } catch (error) {
      onFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="centered">
      <div className="card">
        <h1>Willkommen bei Alexandria</h1>
        <p className="mute">
          Deine Bibliothek ist ein Ordner mit deinen Notizen und deinem Lesefortschritt. Du darfst
          ihn mit OneDrive oder iCloud zwischen deinen Rechnern abgleichen. Die Bücher selbst
          bleiben auf jedem Rechner.
        </p>
        <div className="actions">
          <button className="btn" disabled={busy} onClick={() => void choose('existing')}>
            Bestehende Bibliothek öffnen
          </button>
          <button className="btn primary" disabled={busy} onClick={() => void choose('new')}>
            Neue Bibliothek anlegen
          </button>
        </div>
        {notice !== undefined && (
          <p className="notice" role="alert">
            {notice}
          </p>
        )}
      </div>
    </main>
  );
}
