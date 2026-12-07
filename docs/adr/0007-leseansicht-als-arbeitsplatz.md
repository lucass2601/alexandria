# Die Leseansicht ist ein Arbeitsplatz: Buch und Notiz stehen gleichberechtigt nebeneinander

Die Leseansicht zeigt das Buch und den Notizordner dauerhaft nebeneinander und gibt beiden etwa gleich viel Platz. Das Buch wird gescrollt, nicht geblättert. Links steht eine feste Leiste mit Inhaltsverzeichnis und Lesefortschritt. Rechts liegen der Editor für die offene Notiz und darunter der KI-Chat, sobald über Erklären oder Fragen einer beginnt. Notiz und KI-Chat sind also gleichzeitig sichtbar. Der Grund: In Alexandria gehören Lesen und eigenes Schreiben zusammen. Die Notiz ist kein Beiwerk, das man bei Bedarf einblendet, sondern gleichrangig mit dem Text. Entschieden wurde das anhand eines UI-Prototyps mit vier Varianten (Issue #3, Branch `prototype/leseansicht`).

## Considered Options

- **Drei Zonen mit Panel-Tabs** (Empfehlung der Recherche, `docs/research/ebook-reader-designprinzipien.md` Abschnitt 7.2): Blättern, Inhaltsverzeichnis als Schublade, rechts ein einklappbares Panel mit den Tabs Notizen und KI-Chat. Verworfen, weil Notiz und KI-Chat nie gleichzeitig sichtbar sind und das Panel als Zusatz zum Lesen wirkt statt als gleichrangiger Teil.
- **Fokusansicht mit Overlays:** Vollbild mit zwei Spalten, KI-Chat als Popover an der Auswahl, Notizen als überlagerndes Sheet. Verworfen, weil die Notiz den Text verdeckt und nicht neben ihm steht.
- **KI-Chat im Textfluss:** Der Chat öffnet sich unter dem Absatz, die Notizen liegen in einer Schublade unten. Verworfen, weil die Notiz auch hier nur bei Bedarf erscheint.

## Konsequenzen

- Damit sind zwei offene Fragen der Recherche beantwortet: Scrollen ist der Standard, und Notiz und KI-Chat sind gleichzeitig sichtbar. Blättern, das bei EPUB-Readern üblich ist, ist nicht vorgesehen.
- Weil der Arbeitsbereich dauerhaft Platz braucht, ist die Leseansicht für breite Fenster am Desktop gedacht. Bei schmalem Fenster klappen zuerst die linke Leiste und der Notizbaum ein; über ihre Knöpfe legen sie sich bei Bedarf über den Text. Die Lesespalte behält ihre begrenzte Zeilenlänge.
- Die Platzierung des KI-Chats unter der Notiz ist ein Startpunkt, kein endgültiges Design.
