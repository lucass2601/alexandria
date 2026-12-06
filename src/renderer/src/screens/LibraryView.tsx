interface Props {
  libraryPath: string;
}

/** The library view: the list of books. */
export function LibraryView({ libraryPath }: Props) {
  return (
    <main className="library">
      <header className="library-header">
        <h1>Bibliothek</h1>
        <p className="mute small" title={libraryPath}>
          {libraryPath}
        </p>
      </header>
      <p className="empty">Noch keine Bücher in der Bibliothek.</p>
    </main>
  );
}
