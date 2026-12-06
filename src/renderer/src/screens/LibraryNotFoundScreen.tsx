interface Props {
  libraryPath: string;
  onRetry: () => void;
  onChooseOther: () => void;
}

/** The remembered library cannot be reached at start. Alexandria never creates a new one here. */
export function LibraryNotFoundScreen({ libraryPath, onRetry, onChooseOther }: Props) {
  return (
    <main className="centered">
      <div className="card">
        <h1>Bibliothek nicht gefunden: {libraryPath}</h1>
        <p className="mute">
          Vielleicht ist der Ordner noch nicht synchronisiert oder das Laufwerk nicht verbunden.
        </p>
        <div className="actions">
          <button className="btn primary" onClick={onRetry}>
            Erneut versuchen
          </button>
          <button className="btn" onClick={onChooseOther}>
            Andere Bibliothek wählen
          </button>
        </div>
      </div>
    </main>
  );
}
