# Runde 3: Entscheidungen

Ergebnis der Fragerunden (Phase 1 und Randfälle für Phase 4) vom 10.12.2026. Grundlage für das PRD von Rubrik A. Die Datei gilt nur für diese Runde und wird gelöscht, wenn die Entscheidungen im PRD, im Glossar oder in ADRs stehen.

## Rubriken

Die Wünsche des Nutzers sind in fünf Rubriken aufgeteilt. Jede wird eine eigene Runde mit eigenem PRD, in dieser Reihenfolge:

| | Rubrik | Inhalt |
| --- | --- | --- |
| A | Notiz-Editor | Rechtschreibprüfung, Tabellen in der Live-Vorschau, Bilder einfügen |
| B | Bibliothek | Buchcover in der Bibliothek, Buchinfos (ISBN usw.), Speicherort der Bibliothek nachträglich ändern |
| C | Im Buch arbeiten | **Anmerkungen** (siehe Glossar); offene Frage: Freihand-Zeichnen auf der Buchseite |
| D | Übersetzen | Markierte Textstelle in die Muttersprache übersetzen; Dienst (DeepL oder anderes) klärt die Recherche |
| E | Anleitung | Hilfe in der App, z. B. wie man Notizen verlinkt |

Gründe für die Reihenfolge: A und B sind klein und bauen auf vorhandenem Code auf. C ist die größte Frage im Fachmodell (Dinge an Textstellen hängen, obwohl der Text umbricht). D braucht dieselbe Grundlage wie C (Text markieren, Aktion wählen). E beschreibt, was dann fertig ist.

Verworfen oder verschoben:

- **Listen im Editor:** gestrichen, funktioniert bereits seit Runde 2.
- **Skizzen in Notizen (Whiteboard):** verworfen. Gemeint war Zeichnen auf der Buchseite; das ist wegen des Umbruchs zerbrechlich und wird in Rubrik C als offene Frage geprüft, notfalls mit Prototyp.
- **KI-Aktionen** (_Erklären_, _Fragen_): bleiben Zukunftsthema, auch nicht Teil von Rubrik D.
- **Mobile Ansicht:** vorerst keine Priorität (Diskussions-Issue #36 gelöscht).

## Rubrik A: Notiz-Editor

Recherche und Prototyp entfallen: keine schwer zugänglichen Abhängigkeiten, keine offenen Geschmacksfragen (Tabellen übernehmen die Gestaltung der Live-Vorschau).

### Rechtschreibprüfung

- Nur im Editor einer **Notiz**, nie im Buchtext.
- Prüft Deutsch und Englisch gleichzeitig, mit der Rechtschreibprüfung des Systems.
- Fehler bekommen eine rote Wellenlinie.
- Nicht geprüft werden Codeblöcke, Inline-Code und Link-Adressen (URLs, Pfade). Alles andere schon, auch Überschriften, Zitate und Tabellenzellen.
- Rechtsklick auf ein falsch geschriebenes Wort: oben bis zu fünf Vorschläge (Klick ersetzt das Wort), darunter „Zum Wörterbuch hinzufügen“, dann ein Trennstrich und die bisherigen Einträge (Ausschneiden, Kopieren, Einfügen, Alles auswählen).
- Das Wörterbuch gehört dem System bzw. dem Rechner und wird nicht synchronisiert.
- Ein- und ausschalten im Menü „Bearbeiten“. Zu Beginn an. Jeder Rechner merkt sich die Einstellung im **App-Datenordner**, nicht in der **Bibliothek**.

### Tabellen in der Live-Vorschau

- Eine Markdown-Tabelle erscheint als Raster mit Kopfzeile.
- Die Spaltenausrichtung aus dem Markdown gilt (`:---` links, `:---:` mittig, `---:` rechts).
- Formatierung in Zellen wird dargestellt: fett, kursiv, Code, Links.
- Ist eine Tabelle breiter als der Editor, scrollt sie waagerecht und bricht nicht um.
- Steht der Cursor in der Tabelle, zeigt sie den Quelltext, im ganzen Block wie bei Zitaten und Codeblöcken.
- Ein Klick in die dargestellte Tabelle setzt den Cursor in die angeklickte Zelle, ans Ende ihres Texts.
- Eine unvollständige Tabelle (z. B. ohne Trennzeile `|---|`) bleibt normaler Text.

### Bilder einfügen

- **Strg+V** (macOS: Cmd+V): Enthält die Zwischenablage nur ein Bild (Screenshot, „Bild kopieren“ im Browser), legt Alexandria eine Datei `Bild <JJJJ-MM-TT HHMM>.png` im Ordner der **Notiz** an und fügt den Link ein. Ist Text dabei, wird wie bisher Text eingefügt.
- **Hineinziehen** von Bilddateien aus Explorer oder Finder: Die Datei wird in den Ordner der **Notiz** kopiert, das Original bleibt. Der Link entsteht an der Stelle, an der losgelassen wird, nicht am Cursor.
  - Der Dateiname bleibt erhalten. Verstößt er gegen die **Namensregeln** (z. B. `.versteckt.png`, `CON.png`), heißt die Kopie `Bild <JJJJ-MM-TT HHMM>.<Endung>`.
  - Liegt die Datei schon im Ordner der **Notiz**, wird nicht kopiert, nur verlinkt.
  - Mehrere Dateien: je eine eigene Zeile, in der Reihenfolge, die das System liefert.
  - Andere Dateien als Bilder werden mit einem kurzen Hinweis abgelehnt.
- Als Bild gelten dieselben Endungen, die eine **Notiz** anzeigen kann (ADR 0015): png, jpg/jpeg, gif, webp, svg, avif. Keine Größenbegrenzung.
- Ist ein Name vergeben, hängt Alexandria ` (2)`, ` (3)` usw. an. Das gilt nur für Namen, die Alexandria selbst vergibt (siehe **Namensregeln**).
- Der Link steht in einer eigenen Zeile: `![Bild 2026-12-10 1430](Bild%202026-12-10%201430.png)`. Der Alternativtext ist der Dateiname ohne Endung, Leerzeichen im Pfad werden `%20`.
- Bilder landen immer im selben Ordner wie die **Notiz**. Wie alle Bilder erscheinen sie nicht im **Notizbaum**.
- Strg/Cmd+Z nimmt den Link zurück. Die Bilddatei bleibt; Alexandria löscht nichts still.
- Scheitert das Anlegen der Datei (z. B. schreibgeschützter Ordner), bleibt die **Notiz** unverändert, und im Hinweisbereich unter dem Editor steht „Das Bild konnte nicht eingefügt werden.“
- Im **Speicherzustand** _Konflikt_ liegt der Konflikt-Dialog über dem Editor, bei _entfernt_ gibt es keinen Editor. Einfügen ist in beiden Fällen nicht möglich; dafür braucht es nichts Eigenes.
- Das Bild-Protokoll aus ADR 0015 bleibt nur lesend. Das Anlegen der Bilddatei ist eine eigene Schreib-Operation des **Bibliotheks-Moduls**.
