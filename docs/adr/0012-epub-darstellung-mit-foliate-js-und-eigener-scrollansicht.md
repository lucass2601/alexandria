# Die Leseansicht zeigt EPUBs mit foliate-js und einer eigenen fortlaufenden Scrollansicht

Die Leseansicht liest das **Buch** mit drei Modulen von [foliate-js](https://github.com/johnfactotum/foliate-js): `epub.js` (Abschnitte, Inhaltsverzeichnis, Ressourcen als `blob:`-URLs, Schrift-Verschleierung), `epubcfi.js` (Stellen als EPUB-CFI) und `progress.js` (aktueller Eintrag im Inhaltsverzeichnis, Fortschritt in Prozent nach Größe der Abschnitte). Die Darstellung selbst übernimmt eine eigene, kleine Scrollansicht (`src/renderer/src/reader/scrolling-book-view.ts`): Jeder Abschnitt der Lesereihenfolge bekommt einen eigenen Frame, alle stehen untereinander in einem einzigen Scrollbereich, und jeder Frame ist genau so hoch wie sein Dokument. So scrollt der Text nahtlos über Kapitelgrenzen. Der Grund: foliate-js ist der einzige gepflegte, schlanke EPUB-Leser ohne Server, sein eigener Seitenumbruch (`paginator.js`) kann aber kein fortlaufendes Scrollen über Kapitelgrenzen („currently there's no support for continuous scrolling“, README), und genau das verlangt ADR 0007.

Skripte im Buch laufen nie, abgesichert dreifach: Die Frames sind mit `sandbox="allow-same-origin"` ohne `allow-scripts` eingebunden, sie erben die Content-Security-Policy der App (`script-src 'self'`), und Skript-Ressourcen des Buchs werden gar nicht erst geladen.

foliate-js liegt als unveränderte Kopie unter `vendor/foliate-js/` (Commit und Aktualisierung siehe dortige `README.md`). Es hat keine Releases; der Autor empfiehlt, das Repository einzubinden. Das npm-Paket `foliate-js` stammt nicht vom Autor, sondern von einem Dritten, und kommt deshalb nicht infrage.

## Considered Options

- **foliate-js komplett mit `<foliate-view>` und `paginator.js` im Modus `scrolled`:** Verworfen. Zeigt immer nur einen Abschnitt, am Kapitelende ist Schluss statt weiterzuscrollen.
- **epub.js (futurepress) mit dem `continuous`-Manager:** Kann fortlaufend scrollen, wird aber seit Jahren nicht mehr gepflegt (letzte Version 0.3.93). Fortschritt in Prozent braucht dort eine teure Vorberechnung aller „Locations“.
- **Readium (ts-toolkit Navigator):** Verworfen. Erwartet eine vorab aufbereitete Publikation (Readium-Manifest, üblicherweise von einem Streamer-Server), viel Aufwand für eine lokale App.
- **Buchtext ohne Frames direkt ins Fenster einfügen:** Verworfen. Die Stile des Buchs würden die App treffen und umgekehrt, und EPUB-CFIs beziehen sich auf das Dokument jedes Abschnitts.

## Konsequenzen

- Das Buch wird beim Öffnen vollständig geladen: Die App liest die **lokale Kopie** im Hauptprozess und gibt ihren Inhalt an die Oberfläche, die ihn im Speicher entpackt und alle Abschnitte auf einmal in Frames lädt. Für übliche Bücher ist das schnell genug. Werden sehr große Bücher zu langsam, lässt sich das Laden auf Abschnitte nahe der sichtbaren Stelle beschränken.
- Höhen der Frames werden nachgemessen, wenn Bilder oder Schriften geladen sind und wenn sich die Breite ändert. Die Ansicht setzt dafür im Dokument jedes Abschnitts `height: auto` für `html` und `body` durch.
- Klicks auf Links im Buch werden vorerst abgefangen, damit kein Abschnitt aus seinem Frame verschwindet. Interne und externe Links, Bilder und die eigene Gestaltung (Literata) kommen mit ihrem eigenen Ticket dazu.
- Die Lesestelle lässt sich später als EPUB-CFI festhalten: Die Ansicht kennt für die oberste sichtbare Textstelle Abschnitt und `Range`, `epubcfi.js` macht daraus die CFI und umgekehrt.
