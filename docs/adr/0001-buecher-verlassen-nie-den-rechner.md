# Bücher verlassen nie den Rechner, an die KI gehen nur Auszüge

Alexandria lädt niemals ganze Bücher in eine Cloud hoch, weder zur Speicherung noch zur Verarbeitung. An einen KI-Anbieter geht ausschließlich der vom Nutzer markierte Auszug, im MVP ohne umgebende Absätze oder Buchmetadaten. Das ist eine Grundbedingung des Projekts und keine technische Abwägung: Jede neue Funktion, die Buchinhalte nach außen schickt (etwa „ganzes Kapitel zusammenfassen“), muss sich an dieser Grenze messen lassen.

## Konsequenzen

- Die App warnt, wenn die gewählte Bibliothek in einem synchronisierten Ordner liegt (OneDrive, Dropbox o. ä.), weil die Bücher sonst unbemerkt in der Cloud landen würden. _Entfällt laut ADR 0008: Die Bibliothek enthält keine Bücher mehr und darf synchronisiert werden._
- Lokale Modelle, die ganze Bücher verarbeiten könnten, sind mit dieser Regel vereinbar, aber nachrangig.
