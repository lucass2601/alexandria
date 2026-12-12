# Notizen werden in einer Live-Vorschau geschrieben, die das Markdown unverändert lässt

Der Editor im Arbeitsbereich zeigt die Formatierung einer **Notiz** direkt beim Schreiben, nach dem Vorbild der Live-Vorschau von Obsidian: Überschriften, Hervorhebungen, Listen, Checkboxen, Zitate, Code, Links und Bilder erscheinen formatiert, die Markdown-Zeichen sind nur in der Zeile mit dem Cursor zu sehen. Die Datei bleibt dabei Zeichen für Zeichen das, was der Nutzer tippt: Der Editor arbeitet auf dem Markdown-Text selbst und legt die Formatierung nur als Darstellung darüber. Grundlage ist CodeMirror 6. Das ersetzt die Entscheidung des MVP, Notizen als Quelltext in Festbreitenschrift ohne Vorschau zu schreiben (PRD #7, Punkt 61), weil der reine Quelltext sich in der Nutzung nicht wie ein richtiger Editor anfühlte.

## Considered Options

- **Quelltext mit Hervorhebung:** Überschriften größer, Fettes fett, die Zeichen bleiben sichtbar. Verworfen, weil der Nutzer ausdrücklich die Live-Vorschau wollte.
- **WYSIWYG-Editor auf einem eigenen Dokumentmodell (z. B. ProseMirror/TipTap, Milkdown):** Verworfen. Solche Editoren lesen das Markdown in ein Modell ein und schreiben es beim Speichern neu. Dabei ändern sie Dateien, die der Nutzer nicht angefasst hat (Listenzeichen, Leerzeilen, Escapes), was ADR 0003 widerspricht: Notizen gehören dem Nutzer und sollen mit jedem Editor gleich aussehen.
- **Umschalter zwischen Quelltext und Vorschau:** Vorerst verworfen. Ein einziger Modus genügt, solange die Live-Vorschau die Zeichen an der Cursorzeile zeigt.

## Konsequenzen

- Notizen erscheinen in der Schrift der Oberfläche (Inter), nur Code bleibt in Festbreitenschrift.
- Was die Live-Vorschau nicht darstellt, bleibt als Quelltext sichtbar und wird nie umgeschrieben.
- Tabellen ersetzt die Live-Vorschau als Ganzes durch ein Raster. Einen Ersatz über mehrere Zeilen nimmt CodeMirror nur aus dem Zustand des Editors an, nicht aus einem View-Plugin. Deshalb haben Tabellen ein eigenes Zustandsfeld neben der zeilenweisen Vorschau, und der Zustand weiß auch, ob der Editor den Fokus hat: Beide folgen derselben Regel, wo der Nutzer gerade schreibt.
- Bilder im Notizordner anzuzeigen braucht einen eigenen, auf die Bibliothek beschränkten Zugriff des Renderers auf Dateien; das Fenster lädt weiterhin nichts aus dem Netz.
