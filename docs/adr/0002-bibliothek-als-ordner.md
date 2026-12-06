---
status: superseded by ADR-0008
---

# Die Bibliothek ist ein frei gewählter Ordner, Bücher werden hineinkopiert

Eine Bibliothek ist ein Ordner, den der Nutzer wie einen Obsidian-Vault selbst auswählt oder anlegt. Darin liegen `Bücher/` (flach), `Notizen/<Buch>/` und `.alexandria/` für interne Daten. Bücher werden per Drag & Drop oder über einen Button in `Bücher/` kopiert. Alles in einem Ordner heißt: Backup und Umzug bestehen aus dem Kopieren dieses einen Ordners.

## Considered Options

- **Bestehende Ordner beobachten, ohne zu kopieren:** Verworfen, weil verschobene oder umbenannte Dateien außerhalb der App Notizen und Fortschritt „in der Luft hängen“ lassen. Außerdem ist die Live-Überwachung von Windows-Pfaden unter WSL unzuverlässig.
- **Jedes Projekt als eigener Vault, mit einem oder mehreren Büchern plus Notizen:** Bewusst verworfen zugunsten einer Bibliothek für alle Bücher. Mehrere Bibliotheken mit Umschalter und buchübergreifende Notizen bleiben als spätere Erweiterung möglich.

## Konsequenzen

- Im MVP gibt es genau eine Bibliothek und keine Unterordner in `Bücher/`.
- Dateien, die direkt in den Ordner gelegt werden, erkennt die App beim Start und über „Aktualisieren“, nicht live.
- Die App verändert Buchdateien nie, und Notizen werden nie automatisch gelöscht, auch nicht beim Entfernen eines Buchs.
