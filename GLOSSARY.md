# Alexandria

Ein lokaler Reader für digitale Bücher, der Lesen, eigene Notizen und KI-Hilfe zu Textstellen in einem Fenster vereint. Bücher verlassen dabei nie den eigenen Rechner.

_Code_ nennt den englischen Namen des Begriffs im Code. _Avoid_ gilt für deutsche Texte wie Doku und Oberfläche.

## Bibliothek und Bücher

**Bibliothek**:
Ein vom Nutzer gewählter, synchronisierbarer Ordner mit allen **Notizordnern** und dem **Lesefortschritt** aller **Bücher**. Die **Bücher** selbst liegen nicht darin.
_Code_: `library`
_Avoid_: Vault, Projekt, Sammlung

**Buch**:
Eine digitale Buchdatei (zunächst nur EPUB), die lokal auf dem jeweiligen Rechner liegt und von der App nie verändert wird. Auf dem Mac kann sie auch ein Ordner mit der Endung `.epub` sein, wie Apple Books ihn ablegt; Alexandria liest ihn wie die EPUB-Datei, für die er steht, auch wenn er unterwegs als Ganzes gezippt wurde.
_Code_: `book`
_Avoid_: Dokument, Datei, Titel

**Buch-ID**:
Die dauerhafte Kennung eines **Buchs**, über die **Notizordner** und **Lesefortschritt** mit ihm verbunden bleiben, auch wenn Dateiname oder Inhalt sich ändern.
_Code_: `bookId`
_Avoid_: ISBN, Hash

**Fingerabdruck**:
Ein Hash über den Inhalt einer Buchdatei. Er erkennt dieselbe Datei wieder und ordnet ein **Buch** ohne eingebettete Kennung auf jedem Rechner seiner **Buch-ID** zu.
_Code_: `fingerprint`
_Avoid_: Prüfsumme, Buch-ID

**Lokale Kopie**:
Die Kopie einer Buchdatei im **App-Datenordner**, eine pro **Buch-ID**. Ein **Buch** ist genau dann auf diesem Rechner vorhanden, wenn es seine lokale Kopie gibt. Fehlt sie, etwa auf einem zweiten Rechner, reicht der Leser die Buchdatei nach: Alexandria nimmt sie nur an, wenn sie dieselbe **Buch-ID** hat oder, ohne Kennung, einen bekannten **Fingerabdruck** des Buchs.
_Code_: `localCopy`; Nachreichen: `supplyBookFile`
_Avoid_: Original, Cache

**Lesefortschritt**:
Die zuletzt gelesene Stelle in einem **Buch**.
_Code_: `readingProgress`
_Avoid_: Lesezeichen, Position

**App-Datenordner**:
Der Ordner des Systems, in dem Alexandria ablegt, was nur diesen Rechner betrifft und nie synchronisiert wird: welche **Bibliothek** geöffnet ist, wie breit der Leser den **Arbeitsbereich** gezogen hat, welche Ordner im **Notizbaum** eines **Buchs** zugeklappt sind (pro **Buch-ID**), ob die Rechtschreibprüfung im Editor an ist (zu Beginn an), und die lokalen Kopien der **Bücher**.
_Code_: `appData`
_Avoid_: Profil, Cache, Einstellungsordner

**Archiv**:
Der Teil der **Bibliothek**, in dem **Notizordner** und **Lesefortschritt** entfernter **Bücher** aufbewahrt werden, bis das **Buch** wieder hinzugefügt oder endgültig gelöscht wird.
_Code_: `archive`
_Avoid_: Papierkorb, Ablage

**Archiv-Eintrag**:
Ein Ordner im **Archiv** für genau ein entferntes **Buch**, benannt nach seinem Titel. Darin liegen der **Notizordner** (`notes/`) und die Buchdaten samt Archivierungsdatum (`book.json`).
_Code_: `archiveEntry`
_Avoid_: Backup, Sicherung

**Papierkorb**:
Der Papierkorb des Systems, nicht der **Bibliothek**. Was Alexandria löscht (**Notizen** und Unterordner im **Notizbaum**, **Notizordner** beim Entfernen eines **Buchs**, **Archiv-Einträge**), landet dort, damit der Nutzer es zurückholen kann; Alexandria löscht nie endgültig. Vorher fragt Alexandria immer nach.
_Code_: `trash`, `moveToTrash`
_Avoid_: Archiv, endgültig löschen

## Notizen

**Notizordner**:
Der zu genau einem **Buch** gehörende Ordner, in dem der Nutzer **Notizen** und Unterordner frei anlegt.
_Code_: `noteFolder`
_Avoid_: Buchnotiz, Notizbereich

**Notiz**:
Eine vom Nutzer selbst geschriebene Markdown-Datei in einem **Notizordner**.
_Code_: `note`
_Avoid_: Kommentar, Annotation

**Notizbaum**:
Die Unterordner und **Notizen** eines **Notizordners**, wie der **Arbeitsbereich** sie zeigt. Einträge, die mit einem Punkt beginnen, und andere Dateien gehören nicht dazu.
_Code_: `noteTree`
_Avoid_: Dateibaum, Explorer

**Auswahl** (im **Notizbaum**):
Der zuletzt angeklickte Eintrag des **Notizbaums**, ein Unterordner oder eine **Notiz**; nach einem Klick auf die freie Fläche ist nichts ausgewählt. Neue Einträge entstehen im ausgewählten Ordner bzw. im Ordner der ausgewählten **Notiz**, sonst in der obersten Ebene. Die Auswahl ist nicht dasselbe wie die offene **Notiz**: Ein Rechtsklick wählt aus, öffnet aber nichts.
_Code_: `selected`
_Avoid_: Fokus, Markierung

**Namensregeln** (im **Notizbaum**):
Was ein Name für eine **Notiz** oder einen Unterordner sein darf, beim Anlegen, Umbenennen und Verschieben gleich: nicht leer, ohne `/ \ : * ? " < > |` und Steuerzeichen, kein unter Windows reservierter Name, kein Punkt am Ende und keiner am Anfang (sonst wäre der Eintrag unsichtbar). Grund: Die **Bibliothek** wird zwischen Windows und macOS synchronisiert (ADR 0008). Ein Name ist **vergeben**, wenn ein anderer Eintrag im selben Ordner ihn ohne Beachtung der Groß- und Kleinschreibung trägt; Alexandria nummeriert dann nie still um und überschreibt nie. Anders bei Namen, die Alexandria selbst vergibt, etwa für ein eingefügtes Bild (`Bild 2026-12-10 1430.png`): Ist der Name vergeben, hängt Alexandria ` (2)`, ` (3)` usw. an. Die Endung `.md` gehört nicht zum Namen, den der Nutzer sieht und tippt.
_Code_: `noteFileName`, `subfolderName`, `isSameName`
_Avoid_: Dateinamen-Validierung

**Arbeitsbereich**:
Der Teil der Leseansicht rechts neben dem Buchtext, mit dem **Notizbaum** des **Buchs** und dem Editor für die offene **Notiz**.
_Code_: `workspace`
_Avoid_: Seitenleiste, Panel

**Leiste**:
Einer der beiden Teile der Leseansicht, die der Leser mit ihrem Knopf ein- und ausklappt: die linke Leiste mit Inhaltsverzeichnis und Lesefortschritt, und der **Notizbaum** im **Arbeitsbereich**. Im breiten Fenster (ab 1000 px) gibt eine eingeklappte Leiste ihren Platz dem Buchtext bzw. dem Editor; dieser Rechner merkt sich das für alle **Bücher**. Im schmalen Fenster sind beide eingeklappt und legen sich auf Knopfdruck als **Schublade** über den Inhalt.
_Code_: `SidePanel` (`rail`, `noteTree`)
_Avoid_: Sidebar, Panel

**Schublade**:
Eine **Leiste**, die im schmalen Fenster über dem Inhalt liegt, bis der Leser darin ein Kapitel oder eine **Notiz** gewählt, Esc gedrückt oder daneben geklickt hat. Was der Leser als Schublade öffnet, merkt sich Alexandria nicht.
_Code_: `drawer`
_Avoid_: Overlay, Popover

**Live-Vorschau**:
Wie der Editor eine **Notiz** zeigt: formatiert, die Markdown-Zeichen nur in den Zeilen, in denen der Nutzer gerade schreibt (Cursor oder Auswahl, solange der Editor den Fokus hat); bei Zitaten, Codeblöcken und Tabellen im ganzen Block. Sie ändert nur die Darstellung, nie den Text der Datei (ADR 0014). Den Text ändert nur der Nutzer, auch mit einem Klick auf eine Checkbox (`- [ ]` wird `- [x]`): eine Eingabe wie jede andere, rückgängig zu machen. Tabellen erscheinen als Raster mit Kopfzeile und der Spaltenausrichtung aus dem Markdown; ist eine breiter als der Editor, scrollt sie waagerecht. Ein Klick in eine Zelle setzt den Cursor ans Ende ihres Texts im Quelltext.
_Code_: `livePreview`
_Avoid_: WYSIWYG, Vorschaumodus, Rendern

**Fassungskennung**:
Ein Hash über den Inhalt einer **Notiz**, wie er in ihrer Datei steht. Alexandria schreibt eine **Notiz** nur, wenn die Datei noch die Fassung hat, von der die Eingaben ausgingen; sonst ist es ein Konflikt, und der Nutzer entscheidet, welche Fassung gilt.
_Code_: `NoteVersion`
_Avoid_: Revision, Prüfsumme, Fingerabdruck

**Speicherzustand**:
Wie weit die Eingaben in der offenen **Notiz** auf der Platte sind: _gespeichert_, _ungespeichert_ (Eingaben ausstehend, gespeichert etwa eine Sekunde nach der letzten Eingabe), _Speichern fehlgeschlagen_ (Eingaben ausstehend, der letzte Versuch ist gescheitert; Alexandria versucht es von selbst wieder), _Konflikt_ (siehe **Fassungskennung**) oder _entfernt_ (die Datei wurde außerhalb gelöscht oder verschoben). Der Kopf des Editors zeigt ihn immer an.
_Code_: `EditorContent['status']`
_Avoid_: Dirty-Flag, Sync-Status

**Verlustwarnung**:
Die Rückfrage, bevor Eingaben in der offenen **Notiz** verloren gingen: „Deine Änderungen an ‚<Name>‘ konnten nicht gespeichert werden.“ mit [Abbrechen] und [Trotzdem <Aktion>]. Bevor der Nutzer die **Notiz** verlässt (App schließen, Leseansicht verlassen, andere **Notiz** öffnen), speichert Alexandria sofort; die Rückfrage kommt nur, wenn danach noch etwas verloren ginge, d. h. im **Speicherzustand** _Speichern fehlgeschlagen_, _Konflikt_ oder _entfernt_. „Trotzdem“ schreibt im Konflikt nichts.
_Code_: `LossWarning`, `saveBeforeLeaving`
_Avoid_: Ungespeichert-Dialog, Schließen-Bestätigung

**Notiz-Link**:
Ein Markdown-Link in einer **Notiz** auf eine andere **Notiz** desselben **Notizordners**, als Pfad relativ zum Ordner der **Notiz**, z. B. `[siehe hier](../Teil%201/kapitel-2.md)`. Strg+Klick (macOS: Cmd+Klick) öffnet sie im Editor wie ein Klick im **Notizbaum**. Links, die aus dem **Notizordner** hinausführen, öffnen nichts.
_Code_: `linkTargetOf`, `openLink`
_Avoid_: Wikilink, Verweis, Textreferenz

**Textreferenz** _(noch nicht konzipiert, nach dem MVP)_:
Ein Verweis aus einer **Notiz** auf genau eine Stelle in einem **Buch**.
_Code_: `textReference`
_Avoid_: Link, Zitat, Begriff

**Anmerkung** _(nach dem MVP)_:
Eine Textstelle in einem **Buch** mit einem kurzen eigenen Text. Der Buchtext hebt sie hervor, und eine Liste pro **Buch** führt zu ihr. Sie liegt in der **Bibliothek**, ist aber anders als eine **Notiz** keine Datei im **Notizordner**.
_Code_: `annotation`
_Avoid_: Lesezeichen, Kommentar, Notiz

**Markierung** _(nach dem MVP)_:
Eine farbig hervorgehobene Textstelle in einem **Buch**, ohne eigenen Text.
_Code_: `highlight`
_Avoid_: Highlight, Unterstreichung

## KI _(nach dem MVP)_

**Auszug**:
Eine vom Nutzer markierte Textstelle, die als einziger Buchinhalt an einen **KI-Anbieter** gesendet wird.
_Code_: `excerpt`
_Avoid_: Snippet, Zitat, Markierung

**KI-Chat**:
Ein flüchtiges Gespräch über genau einen **Auszug**, das beim Schließen verschwindet.
_Code_: `aiChat`
_Avoid_: Konversation, Session

**Erklären**:
Die KI-Aktion, die einen **KI-Chat** mit der Bitte beginnt, den **Auszug** in einfachen Worten zu erklären.
_Code_: `explain`

**Fragen**:
Die KI-Aktion, die einen leeren **KI-Chat** öffnet, in dem der Nutzer eine eigene Frage zum **Auszug** stellt.
_Code_: `ask`

**KI-Anbieter**:
Der Dienst oder das Modell, das die Antworten in einem **KI-Chat** erzeugt (zunächst das lokal installierte Claude Code).
_Code_: `aiProvider`
_Avoid_: Provider, Backend
