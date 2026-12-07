# Bilder in Notizen kommen über ein eigenes Protokoll aus dem Notizordner

Eine **Notiz** zeigt Bilder, die im **Notizordner** ihres **Buchs** liegen und mit relativem Pfad eingebunden sind (`![Karte](bilder/karte.png)`). Das Fenster ist abgeschottet (`sandbox`, keine Node-Integration) und kann keine Dateien lesen. Deshalb registriert der Hauptprozess ein eigenes Protokoll `alexandria-note:` (`src/main/note-images.ts`). Eine Bild-URL nennt **Buch-ID** und Pfad im Notizordner (`alexandria-note://image/<Buch-ID>/bilder/karte.png?v=3`, gebaut und gelesen in `src/shared/note-images.ts`). Ausgeliefert wird nur, was das **Bibliotheks-Modul** mit `readNoteImage` freigibt:

- nur das Buch, das gerade zum Lesen geöffnet ist (zuletzt mit `openBook` geöffnet),
- nur Bilddateien nach Endung (png, jpg/jpeg, gif, webp, svg, avif), auch am Ziel eines Verweises (Symlink),
- nur Dateien, die nach Auflösen aller Verweise wirklich im Notizordner liegen, keine versteckten Einträge.

Alles andere ist für das Fenster „nicht gefunden“ (404). Die Content-Security-Policy erlaubt Bilder nur aus der App selbst, `data:`, `blob:` und `alexandria-note:`, nie aus dem Netz (ADR 0001).

Die Oberfläche löst den Pfad relativ zum Ordner der Notiz auf (`workspace/note-links.ts`, auch für Links zwischen Notizen gedacht). Führt er aus dem Notizordner hinaus, fragt sie gar nicht erst an und zeigt „Bild nicht gefunden: <Pfad>“. Bilder mit einer URL (`https:` usw.) bleiben Markdown-Quelltext. Ändert sich etwas im Notizordner, bekommen alle Bilder der offenen Notiz eine neue URL (`?v=`) und laden neu; der Hauptprozess antwortet mit `Cache-Control: no-store`.

## Considered Options

- **Bilder als `data:`- oder `blob:`-URL über die bestehende IPC-Schnittstelle laden:** Verworfen. Der Editor müsste jedes Bild selbst anfordern, umwandeln und wieder freigeben; ein eigenes Protokoll lässt das Fenster ganz normal `<img src>` laden.
- **`file:`-URLs erlauben (`webSecurity` lockern):** Verworfen. Das Fenster könnte dann jede Datei des Rechners laden, nicht nur Bilder im Notizordner.
- **Bilder aus dem ganzen Bibliotheksordner ausliefern:** Verworfen. Eine Notiz sieht nur ihren Notizordner; so bleibt die Grenze dieselbe wie im **Notizbaum**.

## Konsequenzen

- Die Prüfung liegt im Bibliotheks-Modul und ist dort getestet (Seam 1); die Auflösung in der Oberfläche ist nur eine zweite Schranke.
- Nach jeder Änderung im Notizordner, auch nach dem eigenen Speichern, lädt der Editor die Bilder neu. Das alte Bild bleibt stehen, bis das neue geladen ist.
- Bilder einzufügen (Strg+V, Hineinziehen) braucht später eine eigene Schreib-Operation; das Protokoll bleibt nur lesend.
