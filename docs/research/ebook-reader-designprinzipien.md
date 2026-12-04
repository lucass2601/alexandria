# Designprinzipien von E-Book-Readern: Grundlage für das Designkonzept von Alexandria

Stand der Recherche: 2026-12-04. Begriffe wie **Bibliothek**, **Buch**, **Notizordner**, **Notiz**, **Textreferenz**, **Markierung**, **Auszug**, **KI-Chat**, **Erklären**, **Fragen**, **KI-Anbieter** und **Lesefortschritt** haben die Bedeutung aus [`GLOSSARY.md`](../../GLOSSARY.md). Wo andere Produkte eigene Begriffe verwenden („Highlight“, „Annotation“), stehen sie in Anführungszeichen, damit sie nicht mit Alexandria-Begriffen verwechselt werden.

**Kennzeichnung:**

- **[Beleg]**: Die Aussage stammt aus der verlinkten Quelle, also aus Herstellerhilfe, offizieller Dokumentation, Quellcode, Spezifikation oder Studie.
- **[Ableitung]**: Eigene Schlussfolgerung oder Empfehlung, die nicht direkt in einer Quelle steht.

Quellcode-Zitate verweisen auf feste Commits, damit sie nachprüfbar bleiben.

---

## 1. Kurzfassung

1. **Praktisch alle Reader setzen die gleiche Leseansicht um** [Beleg, Abschnitt 3]: ein zentrierter Textblock, eine Bedienleiste, die sich zurückzieht oder erst bei Bedarf erscheint, und ein Einstellungsmenü („Aa“). Dieses Menü bietet Schrift, Größe, Zeilenabstand, Ränder bzw. Zeilenbreite, ein oder zwei Spalten und drei bis vier Farbthemen (hell, Sepia, dunkel).
2. **Seiten und Scrollen gibt es fast überall als Umschalter.** Bei EPUB ist Blättern meist voreingestellt: bei Readium CSS, Zotero und Readwise sowie in Foliate (`scrolled: false`) [Beleg]. Die Studienlage zum Scrollen ist uneinheitlich (Abschnitt 6).
3. **Auf eine Auswahl im Text folgt ein kleines Kontextmenü direkt an der Auswahl.** Es enthält Kopieren, Hervorheben, Notiz, Nachschlagen oder Suchen und inzwischen oft eine KI-Aktion (Apple Books, Hypothesis, Zotero, calibre, Foliate, KOReader, Readwise, Kindle, Play Books) [Beleg].
4. **Notizen sind fast überall an eine Textstelle verankert**, als „Highlight + Note“. Gesammelt erscheinen sie in einer Liste oder einem „Notebook“, von dem aus man zur Textstelle springt [Beleg]. Alexandrias Modell mit freien Markdown-Dateien im Notizordner ähnelt nicht diesen Readern. Es ähnelt **Zotero** (Notizen als eigene Dokumente neben dem Reader, „Add to Note“ und „Show on Page“) und der Dokument-Notiz in **Readwise Reader** [Beleg].
5. **Notizen in einem Seitenpanel rechts neben dem Text sind das verbreitetste Desktop-Muster**: Readwise (Notebook- und Chat-Tab), Zotero (Notes-Pane), Hypothesis (Sidebar), Kindle Scribe (Expandable Margin, angedockt oder überlagernd) [Beleg].
6. **Für den Bezug zwischen Notiz und Textstelle gibt es einen offenen Standard.** Das W3C Web Annotation Data Model und das Readium-Annotationsmodell empfehlen mehrere Selektoren zugleich, damit ein Verweis auch nach Änderungen am Buch wiedergefunden wird: EPUB CFI, Textzitat mit Präfix und Suffix sowie Position oder Fortschritt. Hypothesis zeigt Verweise, die nicht mehr verankert werden können, in einem eigenen Tab „Unanchored“ [Beleg]. Das ist direkt relevant für die noch nicht konzipierte **Textreferenz** und für ADR-0004 (korrigierte Buchfassungen).
7. **KI-Funktionen in Readern gibt es in zwei Formen** [Beleg]. Die eine ist auswahlbasiert: Auswahl, dann KI-Aktion, dann Chat mit Folgefragen (Readwise „Chat about this“ bzw. Taste `G`, Kindle „Ask this Book“, Play Books „Book insights“, KOReader-Plugin „AI Assistant“). Die andere wirkt auf das ganze Buch, etwa Zusammenfassungen bis zur Leseposition („Story So Far“, „Catch me up“). Die großen Anbieter nutzen dafür Buchtext über die Auswahl hinaus. Das wäre für Alexandria nach ADR-0001 ausgeschlossen.
8. **Antworten erscheinen auf dem Desktop in einer Seitenleiste** (Readwise: rechte Leiste, Tab „Chat“), mobil in einem Sheet über dem Text oder in einem Dialog [Beleg]. Vorgeschlagene Fragen bzw. vorgefertigte Prompts sind Standard [Beleg]. Das passt zu **Erklären** (vorgefertigter Prompt) und **Fragen** (eigene Frage).
9. **Typografische Eckwerte aus Primärquellen** [Beleg]:
   - Zeilenlänge 45–90 Zeichen (Butterick), höchstens etwa 70 Zeichen (Literaturübersicht Nanavati und Bias), höchstens 80 Zeichen (WCAG 1.4.8)
   - Zeilenabstand 1,2–1,45 (Butterick); 1,5 als Grundwert in Readium CSS und Foliate; ein Zeilenabstand von 1,5 muss einstellbar sein (WCAG 1.4.12)
   - Fließtext im Web 15–25 px (Butterick); Readwise nutzt 20 px als Standard
   - Blocksatz nur zusammen mit Silbentrennung (Readium, Butterick)
10. **Menschen lesen längere Zeilen auf dem Bildschirm schneller, bevorzugen aber mittlere Zeilen um 55 Zeichen** (Dyson und Kipping 1998) [Beleg]. Für ein Lese-Werkzeug spricht das für eine mittlere Standardbreite, die sich verstellen lässt [Ableitung].
11. **Exporte warnen vor zwei Fehlern** [Beleg]. Play Books überschreibt eigene Änderungen im Drive-Dokument, sobald neue „Annotations“ hinzukommen. Viele Exporte (Kobo, Kindle) sind an Konto oder Verlag gebunden. Alexandrias Ansatz mit Markdown-Dateien, die dem Nutzer gehören (ADR-0003), vermeidet beides, solange die App eine Notiz nie automatisch neu schreibt [Ableitung].
12. **Empfehlung für Alexandria** [Ableitung, Abschnitt 7]: dreiteiliges Layout mit Inhaltsverzeichnis als einblendbarer Schublade links, Leseansicht mit begrenzter Zeilenlänge in der Mitte und einem einklappbaren rechten Panel mit den Tabs **Notizen** (Notizordner-Baum und Markdown-Editor) und **KI-Chat**. An der Auswahl öffnet sich ein Popover mit **Erklären**, **Fragen** und Kopieren. Der KI-Chat zeigt den gesendeten Auszug immer sichtbar an.

---

## 2. Untersuchte Reader

| Reader | Plattform | Notizen | KI | Besonderheit (belegt, Details in Abschnitt 3–5) |
|---|---|---|---|---|
| Apple Books | macOS, iOS | ja („Add Note“ an Auswahl) | in den gelesenen Hilfeseiten keine Books-eigene KI | Themes „Original/Quiet/Paper“, ein oder zwei Seiten je nach Fensterbreite, „Go Back“ nach Sprüngen |
| Amazon Kindle (App, Web, Scribe) | E-Reader, iOS, Android, Web | ja; Scribe zusätzlich Sticky Notes, Expandable Margin, Active Canvas | ja: „Ask this Book“, „Story So Far“ | Notebook-Liste; Fortschritt als Restzeit im Kapitel oder Buch |
| Kobo | E-Reader, Apps, Web | ja | in der Kobo-Hilfe nicht gefunden | Export als PDF, HTML, TXT, Markdown |
| Google Play Books | Android, iOS, Web | ja, Sync nach Google Drive | ja: „Book insights“ (Gemini) | Drive-Dokument verliert eigene Änderungen, wenn neue „Annotations“ hinzukommen |
| calibre E-book viewer | Desktop | ja („Highlights“ mit Notizen) | nein | Bedienelemente standardmäßig verborgen, frei konfigurierbare Kopf- und Fußzeilen |
| Foliate | Linux (GTK) | ja | nein (Wikipedia, Wiktionary, Übersetzen) | Renderer foliate-js; Export als Markdown, Org, HTML, JSON mit CFI |
| KOReader | E-Ink, Android | ja | nur über Drittanbieter-Plugin | Notiz-Markierung am Rand wählbar; Exporter u. a. für Markdown, Joplin, Readwise |
| Thorium Reader | Desktop | ja (Annotationspanel) | nicht gefunden | basiert auf Readium; Schwerpunkt Barrierefreiheit; Export als HTML und W3C-JSON |
| Readium (CSS, Annotations) | Toolkit | Datenmodell | – | Referenz für Nutzereinstellungen und Annotationsformat |
| Readwise Reader | Web, Desktop, Mobil | ja („Highlight“-Notizen, Dokument-Notiz im Notebook-Tab) | ja: Ghostreader | rechte Seitenleiste mit Tabs Notebook und Chat; stark per Tastatur bedienbar |
| Zotero 7 | Desktop | ja; Notizen als eigene Dokumente im rechten Bereich | nicht untersucht | „Add to Note“ und „Show on Page“; Themes und Seitenbreite im Quellcode |
| MarginNote | iOS, macOS | ja (Karten, Mindmap) | laut Website „AI-assistierte Q&A“ | Dokument und Mindmap nebeneinander |
| LiquidText | iPad, Mac, Windows | ja (Workspace, Kommentare) | nicht untersucht | Auszüge in eine Arbeitsfläche ziehen, „Ink Links“ |
| Hypothesis | Web (Overlay) | ja | nein | Auswahl-Popup „Adder“, Sidebar, Tab „Unanchored“ |
| Obsidian Annotator (Plugin) | Obsidian | ja, in einer Markdown-Notiz | nein | `annotation-target`; jede „Annotation“ ist ein Block in Markdown |

Nicht untersucht: reMarkable und Boox, weil Handschrift auf E-Ink für eine Browser-App ohne Stift kaum übertragbar ist. Dazu gehören auch die Bibliotheksansichten außer Apple Books, siehe Abschnitt 3.6.

---

## 3. Gemeinsame Designprinzipien des Lesemodus

### 3.1 Immersion: Bedienelemente treten zurück

- **Apple Books (Mac):** Man bewegt den Zeiger an den oberen Rand, um die Werkzeugleiste mit Inhaltsverzeichnis, Suche, Lesezeichen und „Highlights“ zu erreichen. Umgeblättert wird über Pfeile, die am linken oder rechten Rand erscheinen, sowie über Wischen und Pfeiltasten [Beleg: [Apple, Read books](https://support.apple.com/guide/books/read-books-ibks5f526382/mac)].
- **Kindle for Web:** „To reveal the menu bar, move your mouse pointer to the top of the app.“ [Beleg: [Amazon, Notebook in Kindle for Web](https://digprjsurvey.amazon.com/csad/help/node/TS3oZMNGd9T0s62hVd)]. Auf dem E-Reader tippt man oben auf den Bildschirm, um die Leisten einzublenden [Beleg: [Amazon, Notizen auf Kindle](https://digprjsurvey.amazon.com/csad/help/node/TjL0S8E711X6kzJtdk)].
- **calibre:** Die Bedienelemente sind verborgen, bis man sie per Rechtsklick, Esc oder Tippen ins obere Drittel aufruft [Beleg: [calibre-Handbuch, Viewer](https://manual.calibre-ebook.com/viewer.html)].
- **Foliate:** Kopf- und Navigationsleiste sitzen in „Revealern“ mit Funktion `autohide()`. Auch der Mauszeiger lässt sich automatisch ausblenden („Autohide Cursor“) [Beleg: [foliate/src/book-viewer.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/book-viewer.js#L423-L435), [book-viewer.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/book-viewer.ui)]. Das Leseschema färbt dabei auch die Leisten ein, nicht nur den Text (`add_css_class(name)` auf Header- und Navbar-Revealer) [Beleg: [book-viewer.js L568–573](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/book-viewer.js#L568-L573)].
- **Readwise Reader:** Die beiden Seitenleisten lassen sich mit `[` und `]` ausblenden. Ob sie beim Öffnen sichtbar sind, ist als Voreinstellung wählbar [Beleg: [Readwise, Appearance](https://docs.readwise.io/reader/docs/faqs/appearance), [Navigation](https://docs.readwise.io/reader/docs/faqs/navigation)].

**Gemeinsames Muster:** Im Ruhezustand bleibt nur Text sichtbar. Die Bedienung erscheint über eine Geste an den oberen Rand, per Klick oder Tastatur und verschwindet wieder.

### 3.2 Layout: Seiten, Scrollen, Spalten, Zeilenbreite

| Reader | Seiten / Scrollen | Spalten | Zeilenbreite / Ränder | Quelle |
|---|---|---|---|---|
| Apple Books (Mac) | Blättern | „Allow Multiple Columns“; ein oder zwei Seiten je nach Fensterbreite | über die Fensterbreite | [Apple, Appearance](https://support.apple.com/guide/books/change-a-books-appearance-ibks8923126d/mac) |
| Kindle for Web | Blättern | ein oder zwei Spalten | Rand schmal, mittel oder breit | [Amazon, Customize Kindle for Web](https://digprjsurvey.amazon.com/csad/help/node/TT200NNkr2BE4Jnsy9) |
| Kindle E-Reader | Blättern | – | Ränder, Zeilen- und Absatzabstand, Ausrichtung im Layout-Tab | [Amazon, Aa-Menü](https://digprjsurvey.amazon.com/csad/help/node/T5Y94BzSCGwm0vd75W) |
| Kobo Web Reader | Blättern | ein oder zwei Spalten | Rand schmal, mittel oder breit; Schalter „publisher default“ | [Kobo, Web Reader](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features) |
| Play Books | „Flowing text“ | Auto, eine oder zwei Seiten | – | [Google, Display options](https://support.google.com/googleplay/answer/9755756?hl=en&co=GENIE.Platform%3DAndroid) |
| calibre | „Paged“ oder „Flow“ (Strg+M) | Seiten pro Bildschirm | Ränder unter „Page layout“ | [calibre-Handbuch](https://manual.calibre-ebook.com/viewer.html) |
| Foliate | Blättern, umschaltbar auf „Scrolled Mode“ | bis zu 2 (`max-column-count: 2`) | `max-inline-size: 720` px, Spaltenabstand 6 % | [book-viewer.js L196–207](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/book-viewer.js#L196-L207) |
| Zotero 7 | „Paginated“ (Standard) oder „Scrolled“ | einfach oder doppelt | Seitenbreite: narrow 650 px, normal 800 px (Standard), full 100 % | [epub-view.ts](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/epub/epub-view.ts#L197-L202), [_scrolled.scss](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/epub/stylesheets/layout/_scrolled.scss#L19-L29), [appearance.ts](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/common/lib/appearance.ts#L15-L21) |
| Readwise Reader | „Paged scroll“ (bei EPUB Standard: vertikal geteilt, Tippen auf den Rand blättert) | – | Zeilenbreite einstellbar, Standard „medium“ (nur Web) | [Readwise, Appearance](https://docs.readwise.io/reader/docs/faqs/appearance) |
| Readium CSS | Seiten als Rückfallwert; `--USER__view` schaltet um | `--USER__colCount`, Standard 1 | `--USER__lineLength`; Standard `100 %` (seit 2.0, vorher `40rem`) | [CSS12 User Prefs](https://github.com/readium/readium-css/blob/develop/docs/CSS12-user_prefs.md), [Migration Guide](https://github.com/readium/readium-css/blob/c7c64cb34fc329673c52546f85841b36674d4b00/docs/CSS28-migration_guide.md#default-line-length-value-has-changed) |

**Gemeinsame Muster:**

- Es gibt einen Schalter zwischen Seiten und Scrollen.
- Die Zeilenlänge wird über Ränder bzw. Seitenbreite in drei Stufen (schmal, mittel, breit) oder eine maximale Breite begrenzt.
- Zwei Spalten erscheinen nur bei breitem Fenster.

**Unterschiede:** Apple und Kindle bieten wenige, grobe Stufen. Foliate, Zotero und calibre bieten feine Werte bis hin zu eigenem CSS.

### 3.3 Typografie-Einstellungen („Aa“-Menü)

- **Apple Books:**
  - Themes „Original, Quiet, Paper“ u. a.
  - Hintergrund hell, dunkel oder automatisch
  - unter „Customize“: Schrift, Fett, ein Abstand-Regler, Blocksatz, mehrere Spalten
  - Silbentrennung separat in den Einstellungen

  [Beleg: [Apple, Appearance](https://support.apple.com/guide/books/change-a-books-appearance-ibks8923126d/mac)]
- **Kindle E-Reader:** vier Tabs „Font, Layout, Themes, More“. In „Themes“ lassen sich die aktuellen Einstellungen als eigenes Theme speichern. In „More“ wählt man die Fortschrittsanzeige [Beleg: [Amazon, Aa-Menü](https://digprjsurvey.amazon.com/csad/help/node/T5Y94BzSCGwm0vd75W)].
- **Kindle for Web:** Bookerly, Amazon Ember, OpenDyslexic; 14 Größen; vier „Page Color“-Optionen; ein oder zwei Spalten; drei Randbreiten [Beleg: [Amazon, Customize Kindle for Web](https://digprjsurvey.amazon.com/csad/help/node/TT200NNkr2BE4Jnsy9)].
- **Kobo Web:** Optionen in „Basic“ und „Advanced“ getrennt. „Advanced“ enthält Schriftstärke, Zeilenabstand, Ausrichtung und „publisher default“ [Beleg: [Kobo, Web Reader](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features)].
- **Readwise:**
  - Schriften inklusive Atkinson Hyperlegible und OpenDyslexic
  - Größe 20 px als Standard, einstellbar von 14 bis 80 px
  - Zeilenabstand 1,4 als Standard
  - Hell, Dunkel und Auto; mobil zusätzlich sechs Themes

  [Beleg: [Readwise, Appearance](https://docs.readwise.io/reader/docs/faqs/appearance)]
- **Zotero 7:** Zeilenhöhe (Standard 1,2), Wort- und Zeichenabstand, Seitenbreite, Schalter „Use original font“, Themes Dark, Black, Snow und Sepia sowie eigene Themes [Beleg: [appearance-popup.js](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/components/modal-popup/appearance-popup.js), [defines.js L70–75](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/defines.js#L70-L75)].
- **Foliate:**
  - Standardwerte: Schriftgröße 16, Zeilenhöhe 1,5, Blocksatz und Silbentrennung an
  - Neun Themes (Default, Gray, Sepia, Grass, Cherry, Sky, Solarized, Gruvbox, Nord), jeweils in heller und dunkler Variante
  - Eigene Themes als JSON-Dateien

  [Beleg: [book-viewer.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/book-viewer.js#L189-L207), [themes.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/themes.js)]
- **Readium CSS** definiert die vollständigste Liste von Nutzereinstellungen [Beleg: [CSS12 User Prefs](https://github.com/readium/readium-css/blob/develop/docs/CSS12-user_prefs.md)]:
  - Schrift, Größe (empfohlen 75–250 %), Zeilenhöhe (empfohlen 1–2)
  - Absatzabstand und Einzug, Wort- und Zeichenabstand, Ausrichtung, Silbentrennung, Ligaturen
  - Text- und Hintergrundfarbe als Mindestpaar, Bildfilter für dunkle Themes

  Die Basis-Zeilenhöhe ist `1.5` [Beleg: [ReadiumCSS-base.css L30](https://github.com/readium/readium-css/blob/c7c64cb34fc329673c52546f85841b36674d4b00/css/src/modules/ReadiumCSS-base.css#L30)].

**Nutzerverhalten:** Weniger als 15 % behalten die Schrift des Verlags. Gefragt nach ihren Wünschen, nennt „die große Mehrheit“ die Grundeinstellungen Theme, Schrift und Größe vor allen erweiterten Optionen. Barrierefreie Schriften sollten von Anfang an mitgeliefert werden. Die Quelle bezeichnet sich selbst als informelle, möglicherweise verzerrte Umfrage [Beleg: [Readium CSS15 User Pref Insights](https://github.com/readium/readium-css/blob/develop/docs/CSS15-user_pref_insights.md)].

**Gemeinsames Muster:** Grundeinstellungen bleiben vorn, Erweitertes ist dahinter versteckt. Kindle mit „Themes“ als gespeicherten Voreinstellungen und Kobo mit „Basic/Advanced“ setzen das so um.

### 3.4 Themes und Farbmodi

Belegt ist, dass fast alle Reader mindestens Hell, Sepia und Dunkel anbieten:

| Reader | Themes |
|---|---|
| Play Books | Light, Sepia, Dark |
| Kobo | light, sepia, dark |
| Readwise | Hell, Dunkel, Auto; mobil Crisp, Sepia, Soft, Slate, Ink, Night |
| Kindle Web | vier Page Colors |
| Zotero | Dark, Black, Snow, Sepia |
| Foliate | neun Themes in hell und dunkel |

[Beleg: [Google](https://support.google.com/googleplay/answer/9755756?hl=en&co=GENIE.Platform%3DAndroid), [Kobo](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features), [Readwise](https://docs.readwise.io/reader/docs/faqs/appearance), [Kindle Web](https://digprjsurvey.amazon.com/csad/help/node/TT200NNkr2BE4Jnsy9), [Zotero](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/defines.js#L70-L75), [Foliate](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/themes.js)]

Konkrete Farbwerte aus dem Quellcode, Kontrast selbst nach der WCAG-Formel berechnet [Ableitung]:

| Theme | Text | Hintergrund | Kontrast |
|---|---|---|---|
| Zotero Sepia | `#5B4636` | `#F4ECD8` | 7,5 : 1 |
| Foliate Sepia (hell) | `#5b4636` | `#f1e8d0` | 7,2 : 1 |
| Zotero Dark | `#D8DEE9` | `#2E3440` | 9,2 : 1 |
| Foliate Default (dunkel) | `#e0e0e0` | `#222222` | 12,1 : 1 |
| Zotero Snow | `#3B4252` | `#ECEFF4` | 8,7 : 1 |

Alle liegen über 7 : 1, dem AAA-Wert der [WCAG 1.4.6](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html). Auffällig ist, dass Zotero und Foliate dieselbe Sepia-Textfarbe `#5B4636` verwenden.

Readium nennt Bildfilter (abdunkeln, invertieren) als **Opt-in pro Buch** [Beleg: [CSS14 User Settings Recs](https://github.com/readium/readium-css/blob/develop/docs/CSS14-user_settings_recs.md)]. Foliate bietet „Invert Colors in Dark Mode“, Zotero invertiert Bilder nur im Theme „Black“ [Beleg: Quellen oben].

### 3.5 Navigation: Inhaltsverzeichnis, Fortschritt, Suche, Sprünge

- **Inhaltsverzeichnis:** Alle untersuchten Reader öffnen es aus der Werkzeugleiste als Liste, aus der man springt. Dazu gehören Apple, Kobo, Kindle, calibre, Foliate und Thorium (Readme: „navigate via the table of contents or page list“) [Beleg: [Apple](https://support.apple.com/guide/books/read-books-ibks5f526382/mac), [Kobo](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features), [Thorium README](https://github.com/edrlab/thorium-reader)].
- **Fortschritt:**
  - Kindle for Web: „time left in chapter, page in book, and/or time left in book“
  - Kindle E-Reader: Fortschrittsanzeige wählbar im Tab „More“
  - Foliate: Schieberegler mit Prozent sowie „Time Left in Section“ und „Time Left in Book“, dazu Seite, Location und Abschnitt
  - calibre: frei belegbare Kopf- und Fußzeilen, z. B. Restlesezeit, Kapiteltitel, Position

  [Beleg: [Kindle Web](https://digprjsurvey.amazon.com/csad/help/node/TT200NNkr2BE4Jnsy9), [Kindle Aa](https://digprjsurvey.amazon.com/csad/help/node/T5Y94BzSCGwm0vd75W), [foliate navbar.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/navbar.ui), [calibre](https://manual.calibre-ebook.com/viewer.html)]
- **Suche:**
  - Apple: Suche über die Werkzeugleiste oder direkt aus der Auswahl; auch Seitenzahlen sind suchbar
  - Foliate: Suche in „All Sections“ oder „Current Section“, mit Optionen für ganze Wörter, Groß- und Kleinschreibung sowie Diakritika
  - calibre: Strg+F

  [Beleg: [Apple](https://support.apple.com/guide/books/read-books-ibks5f526382/mac), [foliate book-viewer.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/book-viewer.ui), [calibre](https://manual.calibre-ebook.com/viewer.html)]
- **Zurück nach einem Sprung:** Apple Books zeigt nach einem größeren Sprung „Go Back“ unten links und „Return“ unten rechts [Beleg: [Apple](https://support.apple.com/guide/books/read-books-ibks5f526382/mac)]. Foliate hat in der Navigationsleiste „Back“ und „Forward“ [Beleg: [navbar.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/navbar.ui)]. Das ist wichtig, sobald Sprünge aus Notizen heraus möglich werden [Ableitung].
- **Lesezeichen und Wiedereinstieg:** Kobo speichert die Leseposition automatisch geräteübergreifend [Beleg: [Kobo](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features)]. Das entspricht Alexandrias **Lesefortschritt**.

### 3.6 Bibliotheksansicht (nur am Rand untersucht)

Apple Books (Mac) gliedert die Bibliothek in einer Seitenleiste mit Sammlungen wie „All“, „Want to Read“ und „Finished“ sowie eigenen Sammlungen [Beleg: [Apple, Collections](https://support.apple.com/guide/books/organize-with-collections-ibks33867842/mac)]. Kindle bietet in der Bibliothek per langem Druck auf ein Buch „Read recap“ an [Beleg: [About Amazon](https://www.aboutamazon.com/news/books-and-authors/kindle-recaps-feature-ebook-series-refreshers)]. Weitergehende Primärquellen zum Bibliotheksdesign wurden nicht ausgewertet. Die Empfehlungen in Abschnitt 7 sind deshalb hier Ableitung.

### 3.7 Auswahl-Kontextmenü

| Reader | Aktionen an der Auswahl | Quelle |
|---|---|---|
| Apple Books (Mac) | Ctrl-Klick: Farbe, Unterstreichen, „Add Note“, Suchen | [Apple, Highlights](https://support.apple.com/guide/books/highlight-book-passages-and-add-notes-ibks3975f128/mac), [Read books](https://support.apple.com/guide/books/read-books-ibks5f526382/mac) |
| Hypothesis | „Adder“ mit zwei Buttons: Annotate, Highlight | [Hypothesis, Annotation Basics](https://web.hypothes.is/help/annotation-basics/) |
| Zotero 7 | Hervorheben oder Unterstreichen (Farben), „Add to Note“ | [selection-popup.js](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/components/view-popup/selection-popup.js), [Zotero PDF Reader](https://www.zotero.org/support/pdf_reader) |
| calibre | Popup-Leiste mit Highlight; Nachschlagen; Vorlesen optional | [calibre](https://manual.calibre-ebook.com/viewer.html) |
| Foliate | Copy, Highlight, Find, Speak, Copy with Citation, Copy Identifier (CFI), Print Selection; dazu Werkzeuge Wiktionary, Wikipedia, Translate | [selection-popover.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/selection-popover.ui), [selection-tools/](https://github.com/johnfactotum/foliate/tree/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/selection-tools) |
| KOReader | Select/Extend, Highlight, Copy, Add note, Wikipedia, Dictionary, Translate, Search, Share; Standardaktion bei langem Druck konfigurierbar | [readerhighlight.lua](https://github.com/koreader/koreader/blob/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/frontend/apps/reader/modules/readerhighlight.lua) |
| Readwise | Auswahl wird sofort zum „Highlight“ (abschaltbar), danach `N` für Notiz, `T` für Tag; „Chat about this“ oder `G` | [Readwise, Highlights](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes), [Ghostreader](https://docs.readwise.io/reader/guides/ghostreader/overview) |
| Kindle (iOS) | Auswahl führt zu „Ask this Book“ | [About Amazon](https://www.aboutamazon.com/news/books-and-authors/kindle-recaps-feature-ebook-series-refreshers) |
| Play Books | Auswahl führt zu „Book insights“ | [Google Play Books Partner Help](https://support.google.com/books/partner/answer/16994370?hl=en) |

**Gemeinsames Muster:** Ein kleines Popover erscheint direkt an der Auswahl mit 2–8 Aktionen. Kopieren, eine Notiz anlegen und Nachschlagen sind fast immer dabei, KI zunehmend auch.

Eine Ausnahme ist Readwise: Dort wird die Auswahl selbst schon zum „Highlight“. Für Alexandria ist das nicht passend, weil **Markierung** erst nach dem MVP kommt und eine Auswahl dort meist zum **Auszug** für die KI wird [Ableitung].

---

## 4. Notiz-Designmuster

### Muster N1: Verankerte Kurznotiz („Highlight + Note“)

- **Beispiele:**
  - Apple Books: „Add Note“ im Kontextmenü, Bearbeiten über „Edit Note“
  - Kindle, Kobo („Highlight“, dann Notiz-Symbol), Play Books („Add note“), calibre, KOReader („Add note“)
  - Readwise: `N` auf einem „Highlight“

  [Beleg: [Apple](https://support.apple.com/guide/books/highlight-book-passages-and-add-notes-ibks3975f128/mac), [Kobo](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features), [Google](https://support.google.com/googleplay/answer/3165868?hl=en&co=GENIE.Platform%3DDesktop), [calibre](https://manual.calibre-ebook.com/viewer.html), [KOReader](https://github.com/koreader/koreader/blob/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/frontend/apps/reader/modules/readerhighlight.lua), [Readwise](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes)]
- **Darstellung im Text:** Bei KOReader ist die Notiz-Markierung wählbar: keine, Unterstreichung, „Side line“ oder „Side mark“ am Rand [Beleg: [readerhighlight.lua L383–388](https://github.com/koreader/koreader/blob/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/frontend/apps/reader/modules/readerhighlight.lua#L383-L388)]. Kindle Scribe zeigt ein Notiz-Symbol an der Stelle [Beleg: [Amazon, Scribe](https://digprjsurvey.amazon.com/csad/help/node/T0MT2p2D8t046zUxih)].
- **Vorteile:** Der Bezug zur Stelle ist eindeutig und das Anlegen geht schnell.
- **Nachteile:** Die Notizen sind kurz und fragmentiert. Sie lassen sich kaum zu längeren Gedanken strukturieren und hängen am Datenformat des Readers [Ableitung].
- **Für Alexandria:** Eine **Notiz** ist hier etwas anderes, nämlich eine freie Markdown-Datei. N1 entspricht eher einer späteren **Markierung** mit Text. Für den MVP ist das Muster nicht vorgesehen [Ableitung].

### Muster N2: Gesammelte Liste mit Sprung („Notebook“, „Annotations“-Panel)

- **Beispiele:**
  - Kindle for Web: Notebook-Symbol öffnet „All highlights, notes, and bookmarks“; ein Klick springt zur Stelle
  - Kindle Scribe: konsolidierte Ansicht, Tippen springt zur Stelle
  - Apple: „Highlights“-Button
  - Kobo: „Annotations List“
  - Play Books: „Annotations“
  - calibre: „Highlights“-Panel nach Kapiteln
  - Hypothesis: Sidebar mit Tabs „Annotations“ und „Page Notes“ mit Zähler; ein Klick auf eine Karte scrollt zur Stelle, ein Klick auf die Stelle zeigt die Karte
  - Thorium: Annotationspanel mit Filter, Löschen und Export (nur aus Such-Snippets zum Thorium-Repo bekannt, nicht im Detail geprüft)

  [Beleg: [Kindle Web](https://digprjsurvey.amazon.com/csad/help/node/TS3oZMNGd9T0s62hVd), [Kindle Scribe](https://digprjsurvey.amazon.com/csad/help/node/TjL0S8E711X6kzJtdk), [Apple](https://support.apple.com/guide/books/highlight-book-passages-and-add-notes-ibks3975f128/mac), [Kobo](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features), [calibre](https://manual.calibre-ebook.com/viewer.html), [Hypothesis](https://web.hypothes.is/help/annotation-basics/), [Thorium Issue #3878](https://github.com/edrlab/thorium-reader/issues/3878)]
- **Vorteile:** Man bekommt einen Überblick und kann in beide Richtungen navigieren.
- **Nachteile:** Die Liste ist ein Index und kein Schreibort.
- **Für Alexandria:** Das Muster passt später zu „alle Textreferenzen dieses Buchs“ [Ableitung].

### Muster N3: Notizen am Rand neben dem Text

- **Beispiele:**
  - Readwise: Ist das Fenster breit genug, erscheinen Notizen und Tags am rechten Rand.
  - Kindle Scribe: „Expandable Margin“ mit Wahl zwischen „docked view (beside the text) or overlay view (on top of the text)“. Notizen werden automatisch an nahen Text geheftet und erscheinen bei geschlossenem Rand als Sticky Notes.
  - LiquidText: Kommentare ordnen sich laut Store-Text „so nah wie möglich an ihrem Bezugstext, aber ohne Überlappung“ an.

  [Beleg: [Readwise](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes), [Amazon, Expandable Margin](https://digprjsurvey.amazon.com/csad/help/node/TUWokwmo1I5RdrC3Mp), [LiquidText App Store](https://apps.apple.com/us/app/liquidtext/id922765270)]
- **Vorteile:** Notiz und Textstelle sind gleichzeitig sichtbar, wie Randnotizen auf Papier.
- **Nachteile:** Das Muster braucht Platz und hat Layoutprobleme bei vielen Notizen auf einer Seite (Überlappung). Bei paginiertem EPUB mit wechselndem Umbruch wird die Positionierung aufwendig [Ableitung].
- **Kindle-Lösung „docked oder overlay“:** Ein gutes Vorbild für schmale Fenster [Ableitung].

### Muster N4: Eigenständiges Notizdokument neben der Leseansicht (Split-View)

- **Zotero 7:**
  - Der Notes-Button oben rechts öffnet den Notes-Bereich.
  - „Annotations“ lassen sich in die offene Notiz ziehen oder per „Add to Note“ einfügen.
  - „Annotations added to notes will automatically include links back to the PDF page as well as citations.“
  - Ein Klick auf eine eingefügte „Annotation“ in der Notiz und „Show on Page“ springt zurück.
  - Notizen sind entweder einem Eintrag zugeordnet („child notes“) oder eigenständig.
  - EPUB-„Annotations“ lassen sich seit Zotero 7 „just as you've been able to for PDFs“ in Notizen übernehmen.

  [Beleg: [Zotero PDF Reader](https://www.zotero.org/support/pdf_reader), [Zotero Notes](https://www.zotero.org/support/notes), [Zotero 7](https://www.zotero.org/blog/zotero-7/)]
- **Zotero-Layout:** Im Quellcode gibt es einen eigenen `split-view-resizer` [Beleg: [zotero/reader components](https://github.com/zotero/reader/tree/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/components)].
- **Readwise:** Die Dokument-Notiz liegt im Notebook-Tab der rechten Seitenleiste (`Shift+N`) [Beleg: [Readwise](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes)].
- **MarginNote:** Original und Mindmap stehen nebeneinander. Karten behalten ihre Quelle und führen bei Bedarf zum Original zurück [Beleg: [marginnote.com](https://www.marginnote.com/)]. Laut Changelog ist das Teilungsverhältnis einstellbar [Beleg: [Softpedia-Changelog](https://mac.softpedia.com/progChangelog/MarginNote-Changelog-141543.html), Sekundärquelle].
- **LiquidText:** Auszüge werden in einen „Workspace“ gezogen. Ein Klick auf einen Auszug führt zur Originalstelle [Beleg: [App Store](https://apps.apple.com/us/app/liquidtext/id922765270), Herstellertext].
- **Vorteile:** Man kann längere, strukturierte Gedanken schreiben, und die Notiz gehört nicht zur Textstelle, sondern zum Nutzer. Verweise in den Text werden in die Notiz eingebettet.
- **Nachteile:** Der Bezug zur Stelle ist nur so gut wie der eingebettete Verweis. Die Leseansicht wird schmaler.
- **Für Alexandria:** **Das ist das passende Muster.** Notizen sind Dateien im Notizordner (ADR-0003). Die künftige **Textreferenz** entspricht Zoteros eingefügter „Annotation“ mit Rücksprung [Ableitung].

### Muster N5: Export bzw. Datei-Sidecar

- **Foliate** exportiert als `json`, `html`, `md` und `org`. Das Markdown-Format sieht so aus [Beleg: [annotations.js L670–720](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/annotations.js#L670-L720)]:
  - Überschrift mit dem Buchtitel
  - pro „Annotation“ ein Trenner `---`
  - Farbe und CFI in Backticks
  - Zitat als `>`-Block, darunter die Notiz
- **KOReader-Exporter:** Ziele sind HTML, Joplin, JSON, Markdown, My Clippings, Nextcloud, Readwise, Text und XMnote [Beleg: [exporter.koplugin/target](https://github.com/koreader/koreader/tree/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/plugins/exporter.koplugin/target)].
- **Kobo:** Export als PDF, HTML, TXT oder Markdown über kobo.com. Das geht nur für bei Kobo gekaufte Bücher, und die Datei bleibt 30 Tage abrufbar [Beleg: [Kobo, Export](https://help.kobo.com/hc/en-us/articles/29991333812631-Export-annotations-from-your-books); Einschränkungen laut Kobo-Hilfe in der Suchübersicht].
- **Readwise:** Notebook-Tab, dann Export und „Download annotations“ als Markdown, über eine editierbare Jinja2-Vorlage [Beleg: [Readwise, Exporting](https://docs.readwise.io/reader/docs/faqs/exporting)].
- **Play Books:** speichert „Annotations“ in ein Google-Drive-Dokument pro Buch. Laut Hilfe werden **eigene Änderungen gelöscht**, sobald man im selben Buch weitere „Annotations“ hinzufügt [Beleg: [Google, Bookmarks & Notes](https://support.google.com/googleplay/answer/3165868?hl=en&co=GENIE.Platform%3DDesktop)].
- **Thorium:** HTML-Export seit 3.2, dazu Rohdaten im W3C-JSON-Format [Beleg: [EDRLab Release 3.2](https://www.edrlab.org/2025/08/11/release-of-thorium-reader-for-desktop-3-2-elevating-your-reading-experience/), [Thorium v3.2.1](https://github.com/edrlab/thorium-reader/releases/tag/v3.2.1)].
- **Obsidian Annotator:** Pro Quelle gibt es eine Markdown-Notiz mit Eigenschaft `annotation-target`. „Every annotation is a block in an ordinary note“. Die Daten liegen als JSON in einem Kommentar, und Quelldateien werden nicht verändert [Beleg: [obsidian-annotator README](https://github.com/elias-sundqvist/obsidian-annotator)].
- **Für Alexandria:** Weil Notizen bereits Markdown-Dateien sind, braucht es keinen Export [Ableitung]. Die Lehre aus Play Books ist, dass Alexandria eine Notiz nie selbst neu generieren oder überschreiben darf. Das stützt ADR-0003 [Ableitung].

### Muster N6: Robuste Verankerung und Umgang mit verlorenen Bezügen

- **W3C Web Annotation Data Model:**
  - `TextQuoteSelector` mit `exact`, `prefix` und `suffix`
  - `TextPositionSelector`
  - `FragmentSelector` mit EPUB CFI
  - „Multiple Selectors can be given to describe the same Segment in different ways … to maximize the chances that it will be discoverable later“

  [Beleg: [W3C Annotation Model](https://www.w3.org/TR/annotation-model/)]
- **Readium Annotations:**
  - Empfohlene Kombination: `CssSelector` und `TextPositionSelector` sowie `ProgressionSelector` als Rückfall
  - `EPUBCFISelector` ist ebenfalls definiert
  - Reader sollen den präzisesten Selektor nehmen und auf die anderen zurückfallen, „if the publication has changed“
  - Für den Body-Text wird Markdown empfohlen

  [Beleg: [readium/annotations](https://github.com/readium/annotations)]
- **EPUB CFI:** soll laut Spezifikation „recover their target locations through parser variations and document revisions“, über ID- und Textpositions-Zusicherungen [Beleg: [EPUB CFI 1.1](https://w3c.github.io/epub-specs/epub33/epubcfi/)].
- **Hypothesis:** Ändert sich der Text oder verschwindet er, wandert die „Annotation“ in den Tab „Unanchored“ [Beleg: [Hypothesis](https://web.hypothes.is/help/annotation-basics/)].
- **Für Alexandria:** Eine **Textreferenz** sollte CFI und Textzitat mit Präfix und Suffix gemeinsam speichern. Gleicher `dc:identifier` mit korrigiertem Inhalt (ADR-0004) ist genau der Fall „publication has changed“. Nicht auflösbare Textreferenzen brauchen einen sichtbaren Zustand statt eines stillen Fehlers [Ableitung].

---

## 5. KI-Muster

### 5.1 Bestandsaufnahme

| Produkt | Auslöser | Umfang des Kontexts | Darstellung der Antwort | Quelle |
|---|---|---|---|---|
| Readwise Ghostreader | Auswahl, dann „Chat about this“ oder `G`; mobil das Ghost-Symbol in der Annotationsleiste. Bei 1–3 Wörtern mobil „Quick Lookup“ (Define, Lookup, Translate) | „has access to the document's content, its metadata, and your reading position“ | Desktop: rechte Seitenleiste, Tab „Chat“; mobil ein Sheet über dem Dokument; Folgefragen; Antwort per Symbol in die Dokument-Notiz speichern; „Clear“ löscht den Verlauf | [Overview](https://docs.readwise.io/reader/guides/ghostreader/overview), [Chat](https://docs.readwise.io/reader/guides/ghostreader/chat), [FAQ](https://docs.readwise.io/reader/docs/faqs/ghostreader) |
| Kindle „Ask this Book“ | Menü im Buch oder „simply highlight any passage“ | Antworten „up to your current reading position“, optional das ganze Buch | vorgeschlagene Fragen oder eigene Frage; Folgefragen | [About Amazon](https://www.aboutamazon.com/news/books-and-authors/kindle-recaps-feature-ebook-series-refreshers) |
| Kindle „Story So Far“ / Recaps | Drei-Punkte-Menü im Buch, „Read recap“ in der Bibliothek | Buch bis zur Leseposition | Zusammenfassung | [About Amazon](https://www.aboutamazon.com/news/books-and-authors/kindle-recaps-feature-ebook-series-refreshers) |
| Kindle Scribe | Notizbücher | eigene Notizen | Suche über Notizbücher mit KI-Zusammenfassung und Folgefragen | [About Amazon, Scribe](https://www.aboutamazon.com/news/devices/new-amazon-kindle-scribe-color) |
| Play Books „Book insights“ | Auswahl, dann „Book insights“, oder Glühbirnen-Symbol; Eingabefeld „Ask Play Books“; „Catch me up“ | Text bis zur aktuellen Position; Antworten „limited to a few paragraphs“; Verlage können pro Buch abschalten | vorgeschlagene Fragen zu Figur, Ort oder Phrase | [Google Partner Help](https://support.google.com/books/partner/answer/16994370?hl=en), [Google Blog](https://blog.google/products-and-platforms/platforms/google-play/book-insights-ios-million-ebooks/) |
| KOReader „AI Assistant“ (Drittanbieter-Plugin) | Tippen auf ein „Highlight“, dann „AI Assistant“ | Auswahl; „Term X-Ray“ nutzt frühere Erwähnungen im Buch | Dialog mit Quick Actions (Zusammenfassen, Vereinfachen, Erklären), Folgefragen im Kontext, Speichern als Markdown | [assistant.koplugin](https://github.com/omer-faruq/assistant.koplugin) |
| MarginNote | – | – | „AI-assistierte Q&A“, Ergebnisse „im Kontext des Originals prüfen“ | [marginnote.com](https://www.marginnote.com/) |
| Apple (systemweit) | Ctrl-Klick auf die Auswahl, „Writing Tools“, „Show Writing Tools“ | Auswahl | Summary, Key Points, Describe a change. Ob es eine Books-eigene KI gibt, ist in den gelesenen Hilfeseiten nicht belegt | [Apple, Writing Tools](https://support.apple.com/guide/mac-help/writing-tools-write-improve-summarize-mchldcd6c260/mac) |

### 5.2 Benannte Muster

- **K1, Auswahl als Einstieg:** Die KI hängt im selben Kontextmenü wie Kopieren und Notiz (Readwise, Kindle, Play Books, KOReader) [Beleg, siehe oben].
- **K2, Vorschläge statt leerem Feld:** Es gibt vorgeschlagene Fragen oder vorgefertigte Prompts, und das Angebot hängt von der Größe der Auswahl ab. Readwise bietet bei 1–3 Wörtern andere Prompts an (Definition, Lexikon), Play Books schlägt Fragen zu Figur, Ort oder Phrase vor [Beleg]. Für Alexandria entspricht **Erklären** einem vorgefertigten Prompt und **Fragen** einem leeren Feld [Ableitung].
- **K3, Chat im Seitenpanel (Desktop) bzw. Sheet (mobil):** Folgefragen bleiben am selben Ort [Beleg: Readwise].
- **K4, Ganzes Buch und Spoiler-Schutz:** Kindle und Play Books begrenzen den Kontext auf die Leseposition. Das löst ein anderes Problem als Alexandria, nämlich Spoiler statt Datenschutz. Für Alexandria ist das nach ADR-0001 ausgeschlossen, weil nur der Auszug gesendet wird [Ableitung].
- **K5, Antwort übernehmen:** Readwise speichert eine Antwort per Klick in die Dokument-Notiz, KOReader-Assistant als Markdown [Beleg]. Das steht in Spannung zum flüchtigen **KI-Chat** und ist eine offene Frage (Abschnitt 8).
- **K6, Kontext-Transparenz:** Nur Readwise legt in der FAQ offen, wie wenig Text beim „Define“ an OpenAI geht [Beleg: [FAQ](https://docs.readwise.io/reader/docs/faqs/ghostreader)]. Keiner der Reader zeigt laut den gelesenen Quellen im Chat selbst an, welcher Text gesendet wurde. Für Alexandria ist genau das ein Alleinstellungsmerkmal [Ableitung].

---

## 6. Typografie- und Lesbarkeitsgrundlagen

| Thema | Primärquelle | Aussage [Beleg] |
|---|---|---|
| Zeilenlänge | [Butterick, Line length](https://practicaltypography.com/line-length.html) | „an average line length of 45–90 characters, including spaces“; Grundlänge über Seitenränder festlegen |
| Zeilenlänge | [Nanavati & Bias 2005, Visible Language 39(2)](https://journals.uc.edu/index.php/vl/article/view/5765) | Die Forschung führt zur Empfehlung, „line length should not exceed about 70 characters per line“. Sehr kurze und sehr lange Zeilen stören die Augenbewegungen |
| Zeilenlänge, Bildschirm | [Dyson & Kipping 1998, Visible Language 32(2)](https://journals.uc.edu/index.php/vl/article/view/5671) | Lange Zeilen (100 Zeichen) werden schneller gelesen als sehr kurze (25), bei gleichem Verständnis. Mittlere Zeilen (ca. 55 Zeichen) werden als am leichtesten empfunden. Beim Scrollen zeigen sich unterschiedliche Lesemuster, die die Lesegeschwindigkeit beeinflussen |
| Zeilenlänge, Barrierefreiheit | [WCAG 2.2 SC 1.4.8 (AAA)](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html) | Es soll einen Mechanismus geben für: Farben wählbar, „no more than 80 characters“, kein Blocksatz, Zeilenabstand mindestens 1,5-zeilig, Absatzabstand mindestens das 1,5-Fache des Zeilenabstands, 200 % Vergrößerung ohne horizontales Scrollen |
| Abstände | [WCAG 2.2 SC 1.4.12 (AA)](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) | Kein Funktionsverlust bei Zeilenhöhe 1,5, Absatzabstand 2× Schriftgröße, Zeichenabstand 0,12 em, Wortabstand 0,16 em |
| Zeilenabstand | [Butterick, Line spacing](https://practicaltypography.com/line-spacing.html) | „between 120% and 145% of the point size“ |
| Schriftgröße | [Butterick, Point size](https://practicaltypography.com/point-size.html) | „On the web, the optimal size is 15–25 pixels.“ |
| Ausrichtung | [Butterick, Justified text](https://practicaltypography.com/justified-text.html) | Für Webseiten linksbündig, weil die Blocksatz-Engine des Browsers „rudimentary“ ist. Bei Blocksatz „you must also turn on hyphenation“ |
| Ausrichtung | [Readium CSS14](https://github.com/readium/readium-css/blob/develop/docs/CSS14-user_settings_recs.md) | „it is critical to hyphenate body copy with `text-align: justify`“. Überschriften, Tabellen und `pre` nicht in Blocksatz setzen |
| Silbentrennung im Browser | [Readium CSS12](https://github.com/readium/readium-css/blob/develop/docs/CSS12-user_prefs.md) | Rät von einer Silbentrennungs-Einstellung für Blink unter ChromeOS, Linux und Windows ab, weil `hyphens: auto` dort nicht implementiert sei. Der Stand ist zu prüfen, siehe Abschnitt 8 |
| Nutzer schlägt Autor | [Readium CSS14](https://github.com/readium/readium-css/blob/develop/docs/CSS14-user_settings_recs.md) | „Users' styles > Authors' styles > Implementers' styles“. Klare Absichten des Autors (z. B. Ausrichtung) nicht übersteuern |
| Barrierefreiheit | [Readium CSS13](https://github.com/readium/readium-css/blob/develop/docs/CSS13-a11y_settings_baseline.md) | Grundausstattung: Farben, Ausrichtung und Silbentrennung, Größe und Abstände, barrierefreie Schriften. Mindestens Animationen wie den Seitenwechsel abschaltbar machen |
| Plattform-Typografie | [Apple HIG, Typography](https://developer.apple.com/design/human-interface-guidelines/typography) | macOS: Standard 13 pt, Minimum 10 pt; iOS: 17 pt bzw. 11 pt. „when you display text in wide columns or long passages, more space between lines (loose leading) can make it easier for people to keep their place“. Leichte Schriftschnitte vermeiden. Bei großer Schrift weniger Spalten |
| Langtext-Struktur | [NN/g, Formatting Long-Form Content](https://www.nngroup.com/articles/formatting-long-form-content/) | Inhaltsverzeichnis und Sprunglinks helfen bei langen Inhalten. NN/g-Primärstudien zur Zeilenlänge wurden nicht gefunden |

**Hinweis zu Material Design:** Die Seiten von m2 und m3 ließen sich nicht ohne JavaScript abrufen. Ihre Aussagen sind deshalb nicht belegt und nicht verwendet.

**Synthese** [Ableitung]:

- Eine Standardbreite von etwa 60–75 Zeichen liegt in allen Empfehlungen (Butterick, Nanavati und Bias, WCAG) und nahe an der von Lesenden bevorzugten mittleren Länge (Dyson und Kipping).
- Breitere Einstellungen bis etwa 90 Zeichen sind als Option vertretbar.
- Zeilenhöhe 1,5 als Standard erfüllt WCAG 1.4.12/1.4.8 und entspricht Readium und Foliate. Sie liegt knapp über Buttericks Spanne, was der Apple-Empfehlung „loose leading for long passages“ entspricht.

---

## 7. Abgeleitetes Designkonzept für Alexandria (Empfehlung)

> **Alles in diesem Abschnitt ist [Ableitung]**: Empfehlungen auf Basis der Abschnitte 3–6, der ADRs und des Glossars. Nichts davon ist entschieden.

### 7.1 Leitsätze

1. **Text zuerst.** Im Ruhezustand sind nur Buchtext und eine dezente Fortschrittszeile sichtbar. Alles andere erscheint auf Abruf (Muster aus 3.1).
2. **Eine Seite, drei Zonen:**
   - links das Inhaltsverzeichnis als Schublade
   - in der Mitte die Leseansicht
   - rechts ein Panel für **Notizen** und **KI-Chat**

   Panels lassen sich mit `[` und `]` ein- und ausblenden (Vorbild Readwise).
3. **Die Notiz ist ein Dokument, keine Annotation** (ADR-0003, Muster N4). Das rechte Panel ist ein echter Markdown-Editor auf eine Datei im **Notizordner**.
4. **Transparenz an der Datenschutzgrenze** (ADR-0001). Der KI-Chat zeigt immer wörtlich den gesendeten **Auszug** und sonst nichts vom Buch.
5. **Ehrliche Wartezeit** (ADR-0005). Startverzögerung und Streaming werden sichtbar gemacht, statt ein „sofort“ vorzutäuschen.

### 7.2 Layout-Skizze: Leseansicht mit offenem Panel

```
┌────────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Bibliothek   Der Name der Rose · Kap. 3 „Prim“        Suche   Aa   Inhalt   Panel │ ← blendet sich aus
├───────────────┬───────────────────────────────────────────┬────────────────────────┤
│ INHALT        │                                           │ [Notizen] [KI-Chat ×]  │
│ (Schublade,   │      Lorem ipsum dolor sit amet, con-     │ ────────────────────── │
│  standardmäßig│      sectetur adipiscing elit, sed do     │ ▾ Notizordner          │
│  zu)          │      eiusmod tempor incididunt ut la-     │   ▸ Figuren/           │
│               │      bore et dolore magna aliqua. Ut      │   · Kapitel 1–3.md  ●  │
│ 1 Erster Tag  │      enim ad minim veniam, quis nos-      │   · Fragen.md          │
│ 2 Terz        │      trud ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓      │ ────────────────────── │
│ ▸ 3 Prim      │      ▓▓▓▓▓▓▓▓▓▓▓▓ ← aktuelle Auswahl      │ # Kapitel 1–3          │
│ 4 Sext        │      ┌──────────────────────────────┐     │                        │
│ …             │      │ Kopieren │ Erklären │ Fragen │     │ Adson beschreibt …     │
│               │      └──────────────────────────────┘     │                        │
│               │      Duis aute irure dolor in repre-      │ - Frage: warum …       │
│               │      henderit in voluptate velit …        │                        │
│               │         max. ~34em ≈ 65–75 Zeichen        │      (Markdown-Editor) │
├───────────────┴───────────────────────────────────────────┴────────────────────────┤
│ ‹ Zurück                    Kap. 3 · 42 % · noch ca. 12 Min. im Kapitel             │ ← dezent, abschaltbar
└────────────────────────────────────────────────────────────────────────────────────┘
```

**Verhalten:**

- **Breites Fenster:** Das Panel ist angedockt und in der Breite verstellbar (Vorbild Zotero `split-view-resizer` und Kindle Scribe „docked“). Die Lesespalte wird schmaler, behält aber ihre Maximalbreite und bleibt zentriert.
- **Schmales Fenster:** Das Panel legt sich über den Text (Kindle Scribe „overlay“). Die Leseansicht wird nie schmaler als etwa 45 Zeichen.
- **Zwei Spalten** nur, wenn das Panel zu ist und die Breite für zwei Spalten mit je mindestens 45 Zeichen reicht (Vorbild Apple „Allow Multiple Columns“, Foliate `max-column-count`).
- **„‹ Zurück“** erscheint nach jedem Sprung (Inhaltsverzeichnis, Suche, später Textreferenz), nach dem Vorbild von Apple „Go Back“ und Foliate Back/Forward.

### 7.3 KI-Chat im Panel

```
┌────────────────────────┐
│ [Notizen] [KI-Chat ×]  │
│ ────────────────────── │
│ GESENDETER AUSZUG      │
│ ┃ „Duis aute irure     │
│ ┃ dolor in reprehen-   │
│ ┃ derit …“             │
│ Nur dieser Auszug geht │
│ an Claude Code.  ↪Stelle│
│ ────────────────────── │
│ Du: Erkläre in ein-    │
│ fachen Worten.         │
│                        │
│ Claude: ▌ (streamt …)  │
│  ◌ Claude Code startet │
│ ────────────────────── │
│ [ Folgefrage …     ⏎ ] │
│ Chat schließen = weg   │
└────────────────────────┘
```

- **Erklären** öffnet den KI-Chat mit der festen Bitte und startet sofort (Muster K2). **Fragen** öffnet denselben Chat mit leerem, fokussiertem Eingabefeld.
- Der Auszug steht oben fest, mit „↪ Stelle“ als Sprung zurück. Während der Chat offen ist, bleibt die Stelle im Text dezent hinterlegt. Diese vorübergehende Hervorhebung ist keine **Markierung** im Sinne des Glossars.
- Der Tab trägt ein ×. Schließen beendet den KI-Chat endgültig, entsprechend dem Glossar („verschwindet beim Schließen“). Ein Hinweis im Footer macht das vorher klar.
- Pro Auszug gibt es einen Chat. Ein neues Erklären oder Fragen ersetzt den alten Chat. Ob vorher nachgefragt wird, ist offen (Abschnitt 8).
- Ladezustand in zwei Stufen: „Claude Code startet …“ (ADR-0005), dann gestreamte Antwort.
- Alternative: Popover direkt an der Auswahl. Verworfen als Standard, weil es den Text verdeckt und Folgefragen beengt. Readwise wählt auf dem Desktop ebenfalls die Seitenleiste.

### 7.4 Auswahl-Kontextmenü

- Erscheint direkt an der Auswahl, wie Hypothesis „Adder“, Zotero und Foliate.
- **MVP:** `Kopieren` · `Erklären` · `Fragen`.
- **Später:** `In Notiz zitieren` (erzeugt eine **Textreferenz** in der offenen Notiz, Vorbild Zotero „Add to Note“) · `Markieren` (nach dem MVP) · `Im Buch suchen`.
- **Tastenkürzel** bei aktiver Auswahl, z. B. `E` für Erklären und `F` für Fragen (Vorbild Readwise `G`). Die konkrete Belegung ist offen.
- **Keine Aktion ohne Klick.** Anders als Readwise' Auto-Highlight wird eine Auswahl nie automatisch gespeichert oder gesendet.

### 7.5 Notiz-Panel

- **Baum des Notizordners** oben, einklappbar. Darunter der Editor für eine Notiz. Neue Notiz und neuer Unterordner lassen sich direkt im Baum anlegen (ADR-0003: freie Struktur).
- **Editor:** Markdown als Quelltext mit leichter Formatierung, automatisch gespeichert. Ändert sich die Datei außerhalb der App, erscheint ein Hinweis statt stillem Überschreiben (ADR-0003; Lehre aus Play Books Drive, N5).
- **Typografie des Panels:** UI-Schrift statt Buchschrift, damit Buch und eigene Notiz optisch klar getrennt sind. Das Farbthema übernimmt das Panel aber vom Lese-Theme (Vorbild Foliate).
- **Textreferenz (später), Vorschlag für die Konzeption:**
  - In der Datei steht ein lesbares Zitat plus ein Link, damit die Notiz ohne Alexandria verständlich bleibt (ADR-0003). Ein Beispiel:

    ```markdown
    > Duis aute irure dolor in reprehenderit …
    > — [Kap. 3, 42 %](alexandria:<Buch-ID>#epubcfi(/6/14!/4/2/10,/1:0,/1:48))
    ```
  - Intern sollten mehrere Selektoren gespeichert werden: CFI plus Zitat mit Präfix und Suffix, nach W3C und Readium (N6). So überlebt der Verweis eine korrigierte Fassung mit derselben Buch-ID (ADR-0004).
  - Ein Klick springt zur Stelle, danach führt „‹ Zurück“ in die Notiz.
  - Eine nicht auflösbare Referenz wird sichtbar als „nicht gefunden“ gekennzeichnet (Vorbild Hypothesis „Unanchored“).

### 7.6 Themes

| Theme | Text | Hintergrund | Herkunft | Kontrast |
|---|---|---|---|---|
| Hell | `#1f1f1f` | `#fbfaf7` | eigener Vorschlag, leicht warm | 15,8 : 1 |
| Sepia | `#5B4636` | `#F4ECD8` | Zotero (Foliate fast gleich) | 7,5 : 1 |
| Dunkel | `#D8DEE9` | `#2E3440` | Zotero „Dark“ | 9,2 : 1 |
| System | folgt `prefers-color-scheme` zwischen Hell und Dunkel | | Apple „Automatic“, Readwise „auto“ | |

- Alle Themes liegen über 7 : 1 (WCAG AAA).
- Das Theme gilt für das ganze Fenster: Leseansicht, Leisten, Panel.
- Bilder werden im dunklen Theme nicht automatisch invertiert. Optional pro Buch (Readium-Empfehlung).

### 7.7 Typografie-Defaults

| Einstellung | Standard | Bereich / Optionen | Begründung |
|---|---|---|---|
| Schriftgröße | 20 px | 14–32 px in Stufen | Butterick 15–25 px; Readwise 20 px |
| Zeilenhöhe | 1,5 | 1,2–2,0 | Readium und Foliate 1,5; WCAG 1.4.12; Readium-Spanne 1–2 |
| Zeilenlänge | „Normal“ ≈ `max-inline-size: 34em` (≈ 65–75 Zeichen) | Schmal ≈ 28em, Normal, Breit ≈ 42em (≈ 85–90 Zeichen) | Butterick 45–90; Nanavati und Bias ≤ 70; WCAG ≤ 80; Dyson und Kipping ≈ 55 bevorzugt; drei Stufen wie Kindle, Kobo, Zotero. Die Umrechnung von em in Zeichen ist geschätzt und muss mit der gewählten Schrift geprüft werden |
| Schrift | Buchschrift des Verlags | plus je eine Serifen- und eine serifenlose Schrift sowie Atkinson Hyperlegible | Readium: < 15 % behalten die Verlagsschrift, barrierefreie Schrift mitliefern |
| Ausrichtung | linksbündig | Blocksatz nur zusammen mit Silbentrennung | Butterick; Readium; WCAG 1.4.8 |
| Seiten / Scrollen | Seiten, einspaltig | Scrollen | Readium, Zotero und Readwise blättern bei EPUB standardmäßig. Offene Frage siehe Abschnitt 8 |
| Animation | aus | an | calibre standardmäßig aus; Readium-A11y-Grundausstattung; `prefers-reduced-motion` |
| Fortschritt | Kapitel, Prozent, Restzeit im Kapitel | abschaltbar | Kindle, Foliate, calibre |

**Hinweis zum Renderer:** Die Attribute von foliate-js (`flow`, `max-inline-size`, `max-column-count`, `gap`, `margin`) und sein `overlayer.js` für SVG-Overlays bilden genau diese Einstellungen und eine spätere **Markierung** ab [Beleg: [foliate-js README](https://github.com/johnfactotum/foliate-js)]. Das ist eine Beobachtung und keine Entscheidung. ADR-0006 legt nur Web-Technik fest.

### 7.8 Bibliotheksansicht (kurz)

- Cover-Raster oder Liste mit „Weiterlesen“ ganz oben, sortiert nach zuletzt geöffnet und mit Lesefortschritt.
- Drag & Drop zum Hinzufügen und ein Button „Aktualisieren“ (ADR-0002).
- Ein Warnbanner, wenn die Bibliothek in einem synchronisierten Ordner liegt (ADR-0001).
- Das ist nicht durch Primärquellen zum Bibliotheksdesign abgesichert (siehe 3.6).

---

## 8. Offene Fragen für den Nutzer

1. **Seiten oder Scrollen als Standard?** Der Marktstandard bei EPUB ist Blättern. Mit Notiz-Panel und Arbeit am Desktop kann Scrollen pro Kapitel natürlicher wirken.
2. **Notiz und KI-Chat gleichzeitig sichtbar?** Die Skizze nutzt Tabs in einem Panel. Wer während des Chats mitschreiben will, braucht beides untereinander oder zwei Panels.
3. **Darf eine KI-Antwort in eine Notiz übernommen werden** (Knopf „In Notiz kopieren“, wie bei Readwise und KOReader)? Der KI-Chat bliebe flüchtig, aber das Glossar müsste klären, ob das gewollt ist.
4. **Neuer Auszug bei offenem Chat:** Soll der alte Chat ohne Nachfrage ersetzt werden?
5. **Kurze Auswahl (1–3 Wörter):** Soll Erklären dann wie ein Wörterbuch antworten (Readwise und Play Books unterscheiden nach Größe der Auswahl)? Braucht es eine Höchstlänge für Auszüge?
6. **Format der Textreferenz in der Markdown-Datei:** eigenes URI-Schema (`alexandria:`) oder etwas, das auch außerhalb der App klickbar bzw. lesbar ist? Wie viel Zitat gehört sichtbar in die Datei?
7. **Silbentrennung und Blocksatz:** Laut Readium CSS fehlt in Blink unter Windows und Linux die automatische Silbentrennung. Welcher Browser auf Windows wird genutzt? Der aktuelle Stand sollte vor einer Blocksatz-Option geprüft werden.
8. **Tastenkürzel** für Erklären und Fragen sowie zum Umschalten der Panels: Sollen sie mit anderen Werkzeugen übereinstimmen, die der Nutzer verwendet?
9. **Verlagsschrift oder einheitliche eigene Schrift als Standard?**
10. **Bibliothek:** Cover-Raster oder kompakte Liste?

---

## 9. Quellenverzeichnis

**Hersteller-Hilfe und -Ankündigungen**

- Apple: [Change a book's appearance](https://support.apple.com/guide/books/change-a-books-appearance-ibks8923126d/mac) · [Read books](https://support.apple.com/guide/books/read-books-ibks5f526382/mac) · [Highlight passages and add notes](https://support.apple.com/guide/books/highlight-book-passages-and-add-notes-ibks3975f128/mac) · [Organize with collections](https://support.apple.com/guide/books/organize-with-collections-ibks33867842/mac) · [Writing Tools (Mac)](https://support.apple.com/guide/mac-help/writing-tools-write-improve-summarize-mchldcd6c260/mac) · [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography)
- Amazon (Hilfeseiten über die Amazon-Domain `digprjsurvey.amazon.com`, weil `amazon.com/gp/help` beim Abruf 503 lieferte): [Customize Kindle for Web](https://digprjsurvey.amazon.com/csad/help/node/TT200NNkr2BE4Jnsy9) · [Kindle Aa-Menü](https://digprjsurvey.amazon.com/csad/help/node/T5Y94BzSCGwm0vd75W) · [Notebook in Kindle for Web](https://digprjsurvey.amazon.com/csad/help/node/TS3oZMNGd9T0s62hVd) · [Notizen abrufen (Scribe)](https://digprjsurvey.amazon.com/csad/help/node/TjL0S8E711X6kzJtdk) · [Expandable Margin](https://digprjsurvey.amazon.com/csad/help/node/TUWokwmo1I5RdrC3Mp) · [Handschrift, Active Canvas, Sticky Notes](https://digprjsurvey.amazon.com/csad/help/node/T0MT2p2D8t046zUxih) · [About Amazon: Recaps, Story So Far, Ask this Book](https://www.aboutamazon.com/news/books-and-authors/kindle-recaps-feature-ebook-series-refreshers) · [About Amazon: Kindle Scribe Lineup](https://www.aboutamazon.com/news/devices/new-amazon-kindle-scribe-color)
- Kobo: [Web Reader Navigation & Reading Features](https://help.kobo.com/hc/en-us/articles/35996239522967-Kobo-Web-Reader-Navigation-Reading-Features) · [Export annotations](https://help.kobo.com/hc/en-us/articles/29991333812631-Export-annotations-from-your-books)
- Google: [Bookmarks, notes & highlights (Computer)](https://support.google.com/googleplay/answer/3165868?hl=en&co=GENIE.Platform%3DDesktop) · [Display options](https://support.google.com/googleplay/answer/9755756?hl=en&co=GENIE.Platform%3DAndroid) · [Book insights (Partner Help)](https://support.google.com/books/partner/answer/16994370?hl=en) · [Google Blog: Book insights](https://blog.google/products-and-platforms/platforms/google-play/book-insights-ios-million-ebooks/)
- Readwise: [Appearance](https://docs.readwise.io/reader/docs/faqs/appearance) · [Highlights, tags, notes](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes) · [Exporting](https://docs.readwise.io/reader/docs/faqs/exporting) · [Navigation](https://docs.readwise.io/reader/docs/faqs/navigation) · [Ghostreader Overview](https://docs.readwise.io/reader/guides/ghostreader/overview) · [Ghostreader Chat](https://docs.readwise.io/reader/guides/ghostreader/chat) · [Ghostreader FAQ](https://docs.readwise.io/reader/docs/faqs/ghostreader)
- Zotero: [PDF Reader](https://www.zotero.org/support/pdf_reader) · [Notes](https://www.zotero.org/support/notes) · [Zotero 7 Ankündigung](https://www.zotero.org/blog/zotero-7/)
- calibre: [E-book viewer](https://manual.calibre-ebook.com/viewer.html)
- Hypothesis: [Annotation Basics](https://web.hypothes.is/help/annotation-basics/)
- MarginNote: [marginnote.com](https://www.marginnote.com/)
- LiquidText: [App-Store-Beschreibung](https://apps.apple.com/us/app/liquidtext/id922765270) (Herstellertext, keine Doku)
- EDRLab: [Thorium 3.2 Release](https://www.edrlab.org/2025/08/11/release-of-thorium-reader-for-desktop-3-2-elevating-your-reading-experience/)

**Quellcode und Repos** (feste Commits)

- Foliate @ `67b6676`: [book-viewer.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/book-viewer.js) · [themes.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/themes.js) · [annotations.js](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/annotations.js) · [selection-popover.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/selection-popover.ui) · [navbar.ui](https://github.com/johnfactotum/foliate/blob/67b6676d3f936c5edea91d4d903385ef39dd25c0/src/ui/navbar.ui) · [foliate-js README](https://github.com/johnfactotum/foliate-js)
- KOReader @ `6f377a4`: [readerhighlight.lua](https://github.com/koreader/koreader/blob/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/frontend/apps/reader/modules/readerhighlight.lua) · [exporter targets](https://github.com/koreader/koreader/tree/6f377a4e8ae0fa39911042a937a4d06537c1bf0b/plugins/exporter.koplugin/target) · [README](https://github.com/koreader/koreader)
- Zotero Reader @ `8772b0a`: [defines.js](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/defines.js) · [appearance.ts](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/common/lib/appearance.ts) · [appearance-popup.js](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/common/components/modal-popup/appearance-popup.js) · [_scrolled.scss](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/epub/stylesheets/layout/_scrolled.scss) · [epub-view.ts](https://github.com/zotero/reader/blob/8772b0acd415ae225d5baaf2b87732526ea8a546/src/dom/epub/epub-view.ts)
- Readium CSS @ `c7c64cb`: [ReadiumCSS-base.css](https://github.com/readium/readium-css/blob/c7c64cb34fc329673c52546f85841b36674d4b00/css/src/modules/ReadiumCSS-base.css) · Docs [CSS03](https://github.com/readium/readium-css/blob/develop/docs/CSS03-injection_and_pagination.md), [CSS08](https://github.com/readium/readium-css/blob/develop/docs/CSS08-defaults.md), [CSS12](https://github.com/readium/readium-css/blob/develop/docs/CSS12-user_prefs.md), [CSS13](https://github.com/readium/readium-css/blob/develop/docs/CSS13-a11y_settings_baseline.md), [CSS14](https://github.com/readium/readium-css/blob/develop/docs/CSS14-user_settings_recs.md), [CSS15](https://github.com/readium/readium-css/blob/develop/docs/CSS15-user_pref_insights.md), [CSS28](https://github.com/readium/readium-css/blob/c7c64cb34fc329673c52546f85841b36674d4b00/docs/CSS28-migration_guide.md)
- [Readium Annotations](https://github.com/readium/annotations) · [Thorium Reader README](https://github.com/edrlab/thorium-reader) · [Thorium Issue #3878](https://github.com/edrlab/thorium-reader/issues/3878) · [Thorium v3.2.1](https://github.com/edrlab/thorium-reader/releases/tag/v3.2.1)
- [obsidian-annotator](https://github.com/elias-sundqvist/obsidian-annotator) · [assistant.koplugin (Drittanbieter)](https://github.com/omer-faruq/assistant.koplugin)

**Spezifikationen und Richtlinien**

- [W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/)
- [EPUB Canonical Fragment Identifiers 1.1](https://w3c.github.io/epub-specs/epub33/epubcfi/)
- WCAG 2.2: [1.4.8 Visual Presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html) · [1.4.12 Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) · [1.4.6 Contrast (Enhanced)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html)

**Typografie und Studien**

- Butterick, Practical Typography: [Line length](https://practicaltypography.com/line-length.html) · [Line spacing](https://practicaltypography.com/line-spacing.html) · [Point size](https://practicaltypography.com/point-size.html) · [Justified text](https://practicaltypography.com/justified-text.html)
- Nanavati, A. A. & Bias, R. G. (2005): [Optimal Line Length in Reading: A Literature Review](https://journals.uc.edu/index.php/vl/article/view/5765). *Visible Language* 39(2).
- Dyson, M. C. & Kipping, G. J. (1998): [The Effects of Line Length and Method of Movement on Patterns of Reading from Screen](https://journals.uc.edu/index.php/vl/article/view/5671). *Visible Language* 32(2).
- Nielsen Norman Group: [5 Formatting Techniques for Long-Form Content](https://www.nngroup.com/articles/formatting-long-form-content/)

**Nicht verwendbar bzw. nicht abrufbar:** Material Design m2/m3 (nur per JavaScript gerendert), `amazon.com/gp/help` (503), Dyson & Haselgrove 2001 (Volltext nicht lesbar; nur über die Sekundärzusammenfassung bei [humanfactors.com](https://humanfactors.com/newsletters/optimal_line_length.html) bekannt und deshalb nicht als Beleg verwendet).
