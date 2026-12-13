# EPUB-Metadaten liest der Hauptprozess mit fflate und xmldom

Beim Hinzufügen eines **Buchs** liest das Bibliotheks-Modul im Hauptprozess die EPUB-Datei selbst: Das ZIP öffnet `fflate`, `mimetype`, `META-INF/container.xml` und das OPF-Paket parst `@xmldom/xmldom` als XML mit Namensräumen. Beide sind kleine, verbreitete Bibliotheken ohne eigene Abhängigkeiten und ohne native Teile. Die Datei wird einmal in den Speicher gelesen; aus genau diesen Bytes entstehen Metadaten, **Fingerabdruck** und **lokale Kopie**, damit der Fingerabdruck sicher zur Kopie passt. Auch die Test-EPUBs baut `fflate`.

## Considered Options

- **`yauzl` zum Lesen, eigenes Werkzeug zum Schreiben der Test-EPUBs:** Verworfen. Zwei Bibliotheken für ZIP, und `yauzl` lohnt sich erst bei Dateien, die nicht in den Speicher passen. EPUBs tun das.
- **`fast-xml-parser`:** Verworfen. Kennt keine Namensräume (`dc:` ließe sich nur über das Präfix finden, das ein Buch frei wählen darf) und bringt inzwischen sechs eigene Abhängigkeiten mit.
- **Den EPUB-Renderer der Leseansicht auch fürs Einlesen nutzen:** Verworfen. Er läuft in der Oberfläche, das Einlesen gehört aber ins Bibliotheks-Modul im Hauptprozess, das ohne Electron testbar bleiben muss.

## Konsequenzen

- Dateinamen von Buchdaten (`.alexandria/books/`) und lokalen Kopien sind der SHA-256 der **Buch-ID**: auf jedem Dateisystem gültig, auf jedem Rechner gleich, auch wenn sich Buch-IDs nur in Groß- und Kleinschreibung unterscheiden.
- Sehr große EPUBs (mehrere hundert MB) belegen beim Hinzufügen kurz so viel Arbeitsspeicher. Für Bücher ist das hinnehmbar.
- Apple Books legt **Bücher** entpackt ab, als Ordner mit der Endung `.epub`, den macOS wie eine Datei anzeigt. Einen solchen Ordner packt das Bibliotheks-Modul beim Einlesen im Speicher zu einer EPUB-Datei; aus deren Bytes entstehen wie sonst Metadaten, **Fingerabdruck** und **lokale Kopie**. Das Packen ist unkomprimiert und immer gleich (feste Reihenfolge und Zeit, ohne das, was macOS dazulegt, wie `.DS_Store`), damit derselbe Ordner denselben **Fingerabdruck** ergibt. Ebenso liest es ein ZIP, in dem genau ein solcher Ordner als Ganzes steckt (`<Titel>.epub/mimetype` statt `mimetype`), wie es beim Übertragen auf ein anderes System entstehen kann. Dasselbe **Buch** als fertige EPUB-Datei hat einen anderen: Ohne eingebettete Kennung gelten die beiden als verschiedene **Bücher**.
