# MVP: Entscheidungen aus dem Grilling (2026-12-06)

Ergebnis des Grillings zum MVP. Diese Datei ist die Grundlage für das PRD, das als GitHub-Issue auf Deutsch geschrieben wird. Sie ist ein Zwischenstand: Sobald das PRD-Issue existiert, wird sie gelöscht. Dauerhaft gelten nur `GLOSSARY.md` und die ADRs.

Begriffe in **fett** stammen aus `GLOSSARY.md`.

## Umfang

Der MVP ist so schmal wie möglich: Ein **Buch** lesen und dabei **Notizen** schreiben. Dazu gehört der Weg, Bücher in die **Bibliothek** zu bringen.

**Nicht im MVP:** KI (**KI-Chat**, **Erklären**, **Fragen**, **Auszug**), **Textreferenz**, **Markierung**, Notizen über mehrere Bücher hinweg, Theme-Wahl, Dark Mode, Schriftgröße und andere Darstellungseinstellungen, Tastenkürzel, Auswahl-Popover, Suche im Buch, „‹ Zurück“ nach Sprüngen, Restzeit, Drag & Drop, Installer, automatische Updates, Linux, WSL, eigener Sync, Cloud-Warnung, andere Formate als EPUB, Mehrsprachigkeit.

## Plattform und Installation

- Electron-Desktop-App, direkt unter Windows und macOS (ADR 0009). Kein Linux, kein WSL.
- Installation nur aus dem Quellcode: `git clone`, `npm install`, `npm start`. Updates per `git pull`.
- Oberfläche auf Deutsch. Code, Git und alle Datei- und Ordnernamen, die die App festlegt, auf Englisch (siehe `CLAUDE.md`).

## Bibliothek und Bücher (ADR 0008)

- Die **Bibliothek** ist ein vom Nutzer gewählter Ordner, den er mit OneDrive, iCloud o. ä. zwischen seinen Rechnern synchronisieren darf. Darin: `notes/` mit den **Notizordnern**, `archive/` mit dem **Archiv**, `.alexandria/` mit internen Daten (**Lesefortschritt**, Titel, Autor und **Buch-ID** jedes Buchs, Zuordnung von Fingerabdruck zu Buch-ID für EPUBs ohne Kennung).
- Die Buchdateien liegen nicht in der Bibliothek. Beim Hinzufügen kopiert Alexandria die EPUB-Datei in einen lokalen Ordner `books/` im App-Datenordner des Rechners, der nie synchronisiert wird. Was danach mit dem Original passiert, spielt keine Rolle.
- Pro Rechner gemerkt (lokal, nicht synchronisiert): welche Bibliothek geöffnet ist, die lokalen Buchkopien, die Breite des Arbeitsbereichs.
- Alexandria hat keinen eigenen Sync. Es gibt keine Cloud-Warnung.

### Erster Start und Startfehler

- Ist auf einem Rechner noch keine Bibliothek gewählt, zeigt Alexandria wie Obsidian zwei Wege: „Bestehende Bibliothek öffnen“ und „Neue Bibliothek anlegen“. Gewählt wird über den Ordner-Dialog des Systems.
- Ist die gespeicherte Bibliothek beim Start nicht erreichbar: „Bibliothek nicht gefunden: <Pfad>“ mit [Erneut versuchen] und [Andere Bibliothek wählen]. Alexandria legt nie still eine neue Bibliothek an.

### Bibliotheksansicht (Startansicht)

- Schlichte Liste ohne Cover: Titel, Autor, Lesefortschritt in Prozent, sortiert nach „zuletzt geöffnet“. Ein Klick öffnet die Leseansicht.
- Darüber der Button „Buch hinzufügen“ (Dateiauswahl).
- Ein Buch, das in der Bibliothek steht, aber auf diesem Rechner fehlt, ist ausgegraut: „Auf diesem Rechner nicht vorhanden – Datei auswählen“. Nach der Auswahl liest der Nutzer an der gespeicherten Stelle weiter.
- Unter der Liste ein unauffälliger Link „Archiv (n)“, nur wenn das Archiv nicht leer ist.

### Buch hinzufügen

- Nur EPUB ohne DRM. Andere Dateien werden abgelehnt:
  - „Format nicht unterstützt – Alexandria liest nur EPUB“
  - „Dieses Buch ist kopiergeschützt (DRM) und kann nicht geöffnet werden“
- Dieselbe Datei noch einmal: „Dieses Buch existiert bereits“.
- Andere Datei mit derselben Buch-ID (z. B. korrigierte Fassung): Rückfrage, ob die Datei ersetzt werden soll. Notizen und Lesefortschritt bleiben erhalten.
- Liegt zur Buch-ID etwas im Archiv, holt Alexandria Notizordner und Lesefortschritt automatisch zurück und meldet „Notizen aus dem Archiv wiederhergestellt“.
- Der Notizordner entsteht sofort beim Hinzufügen (siehe Notizordner).

### Buch entfernen

- Über ein „…“-Menü am Eintrag in der Bibliotheksliste: „Buch entfernen“.
- Dialog: „‚<Titel>‘ entfernen? Das Buch verschwindet auf allen Rechnern aus der Bibliothek.“ mit [Notizen archivieren] (vorausgewählt), [Alles löschen], [Abbrechen].
  - Archivieren: Notizordner und Lesefortschritt wandern samt Titel, Autor und Buch-ID nach `archive/`.
  - Alles löschen: Notizordner und Lesefortschritt kommen in den Papierkorb des Systems.
- Die lokale Buchkopie wird gelöscht. Andere Rechner löschen ihre lokale Kopie beim nächsten Start still.
- Ohne diese ausdrückliche Wahl löscht Alexandria nie Notizen.

### Archiv-Ansicht

- Liste mit Titel, Autor und Datum der Archivierung, je Eintrag [Wiederherstellen] und [Endgültig löschen].
- Wiederherstellen: Notizordner und Lesefortschritt kommen zurück. Das Buch steht wieder ausgegraut in der Bibliotheksliste, bis die Datei gewählt wird.
- Endgültig löschen: Rückfrage „Notizen zu ‚<Titel>‘ endgültig löschen? Das lässt sich in Alexandria nicht rückgängig machen.“, danach Papierkorb des Systems.
- Archivierte Einträge laufen nie automatisch ab.

## Leseansicht (ADR 0007, Prototyp `prototypes/leseansicht.prototype.html`)

- Layout wie Variante B des Prototyps, aber **ohne KI-Chat**: links eine feste Leiste, in der Mitte der Buchtext, rechts der Arbeitsbereich mit Notizbaum und Editor. Die Trennlinie zum Arbeitsbereich ist ziehbar, die Breite wird pro Rechner gemerkt und gilt für alle Bücher.
- Linke Leiste: „‹ Bibliothek“, Titel, Autor, Inhaltsverzeichnis (Klick springt zum Kapitel), Lesefortschritt in Prozent fürs ganze Buch, aktuelles Kapitel hervorgehoben. Keine Theme-Knöpfe.
- Unter 1000 px Breite entfallen linke Leiste und Notizbaum (ADR 0007).
- Scrollen statt Blättern, nahtlos über Kapitelgrenzen hinweg.
- Bilder werden angezeigt. Interne Links (Fußnoten, Verweise) springen zur Zielstelle, externe Links öffnen sich im Standardbrowser.
- Ein festes, helles Design wie im Prototyp: Alexandria setzt seine eigene Grundgestaltung durch (Schrift Literata, Farben, Zeilenlänge, Zeilenhöhe) und behält die Struktur des Buchs (Kursiv, Fett, Überschriften, Einrückungen, Bilder). Die Schrift wird mitgeliefert, nicht aus dem Internet geladen.
- Kein Auswahl-Popover. Kopieren mit Strg+C bzw. Rechtsklick.
- Lesefortschritt: wird beim Scrollen automatisch gemerkt und beim Öffnen wiederhergestellt. Bei gleichzeitigem Lesen auf zwei Rechnern gewinnt der zuletzt gespeicherte Stand.

## Notizen

### Notizordner

- Liegt unter `notes/<Buchtitel>/` in der Bibliothek. Der Titel wird 1:1 übernommen, auch mit Umlauten. Nur Zeichen, die das Dateisystem verbietet, werden ersetzt, sehr lange Titel gekürzt. Gibt es den Titel schon, kommt „ – <Autor>“ dazu.
- Entsteht sofort beim Hinzufügen des Buchs, auch leer.
- Enthält eine versteckte Kennungsdatei mit der Buch-ID. Alexandria findet den Ordner so auch, wenn er außerhalb umbenannt oder verschoben wurde.
- Alexandria benennt Notizordner nie selbst um.
- Jede **Notiz** gehört zu genau einem Buch.

### Notizbaum

- Zeigt nur Ordner und `.md`-Dateien. Andere Dateien sind unsichtbar und werden nie angefasst. Kein Hinweis darauf.
- Im MVP: neue Notiz anlegen (Name direkt im Baum), neuen Unterordner anlegen, Ordner auf- und zuklappen. Umbenennen, Verschieben und Löschen erledigt der Nutzer im Datei-Explorer.
- Der Baum aktualisiert sich automatisch, wenn sich im Notizordner etwas ändert. Es gibt keinen „Aktualisieren“-Knopf.

### Editor

- Markdown-Quelltext in Festbreitenschrift, ohne Vorschau und ohne Formatierungsleiste.
- Speichert automatisch etwa 1 Sekunde nach der letzten Eingabe und zeigt „gespeichert“.
- Beim Öffnen eines Buchs ist die zuletzt offene Notiz dieses Buchs offen. Ohne Notiz: leerer Editor mit dem Hinweis „Noch keine Notiz – lege links eine an“.
- Beim Schließen der App werden offene Notiz und Lesefortschritt sofort gespeichert, ohne Rückfrage.

### Änderungen außerhalb von Alexandria

- Alexandria bemerkt Änderungen an der offenen Notiz sofort.
- Ohne eigene ungespeicherte Änderungen: still neu laden (wie VS Code und Obsidian).
- Mit eigenen ungespeicherten Änderungen: Konflikt-Rückfrage wie bei VS Code, [Datei-Fassung laden] (eigene Änderung geht verloren) oder [Meine Fassung behalten] (überschreibt die Datei). Bis zur Entscheidung wird nicht gespeichert.

## Noch offen für das PRD

- **Test-Seams:** `/to-spec` schlägt vor dem Schreiben die Stellen vor, an denen getestet wird, und stimmt sie mit dem Nutzer ab.
- **Bücherliste des Nutzers:** Welche Formate er besitzt und ob DRM darauf ist, entscheidet nur, welches Format nach dem MVP als Nächstes kommt. Für den MVP gilt „nur EPUB ohne DRM“.

## Nach dem MVP vorgemerkt

KI-Funktionen mit **KI-Chat** unter der Notiz (ADR 0005, 0007; dann Claude Code nativ statt in WSL), **Textreferenz**, **Markierung**, buchübergreifende Notizen, KI-Antwort in Notiz übernehmen, Darstellungseinstellungen und Themes, Markdown-Vorschau mit Bildern, Umbenennen/Löschen im Notizbaum, Lösung für Umlaute bei Sync zwischen Windows und Mac, Installer mit Signatur und Updates, eigener Sync, weitere Formate.
