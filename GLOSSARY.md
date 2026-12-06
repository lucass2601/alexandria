# Alexandria

Ein lokaler Reader für digitale Bücher, der Lesen, eigene Notizen und KI-Hilfe zu Textstellen in einem Fenster vereint. Bücher verlassen dabei nie den eigenen Rechner.

## Bibliothek und Bücher

**Bibliothek**:
Ein vom Nutzer gewählter, synchronisierbarer Ordner mit allen **Notizordnern** und dem **Lesefortschritt** aller **Bücher**. Die **Bücher** selbst liegen nicht darin.
_Avoid_: Vault, Projekt, Sammlung

**Buch**:
Eine digitale Buchdatei (zunächst nur EPUB), die lokal auf dem jeweiligen Rechner liegt und von der App nie verändert wird.
_Avoid_: Dokument, Datei, Titel

**Buch-ID**:
Die dauerhafte Kennung eines **Buchs**, über die **Notizordner** und **Lesefortschritt** mit ihm verbunden bleiben, auch wenn Dateiname oder Inhalt sich ändern.
_Avoid_: ISBN, Hash

**Lesefortschritt**:
Die zuletzt gelesene Stelle in einem **Buch**.
_Avoid_: Lesezeichen, Position

**Archiv**:
Der Teil der **Bibliothek**, in dem **Notizordner** und **Lesefortschritt** entfernter **Bücher** aufbewahrt werden, bis das **Buch** wieder hinzugefügt oder endgültig gelöscht wird.
_Avoid_: Papierkorb, Ablage

## Notizen

**Notizordner**:
Der zu genau einem **Buch** gehörende Ordner, in dem der Nutzer **Notizen** und Unterordner frei anlegt.
_Avoid_: Buchnotiz, Notizbereich

**Notiz**:
Eine vom Nutzer selbst geschriebene Markdown-Datei in einem **Notizordner**.
_Avoid_: Kommentar, Annotation

**Textreferenz** _(noch nicht konzipiert, nach dem MVP)_:
Ein Verweis aus einer **Notiz** auf genau eine Stelle in einem **Buch**.
_Avoid_: Link, Zitat, Begriff

**Markierung** _(nach dem MVP)_:
Eine farbig hervorgehobene Textstelle in einem **Buch**, ohne eigenen Text.
_Avoid_: Highlight, Unterstreichung

## KI _(nach dem MVP)_

**Auszug**:
Eine vom Nutzer markierte Textstelle, die als einziger Buchinhalt an einen **KI-Anbieter** gesendet wird.
_Avoid_: Snippet, Zitat, Markierung

**KI-Chat**:
Ein flüchtiges Gespräch über genau einen **Auszug**, das beim Schließen verschwindet.
_Avoid_: Konversation, Session

**Erklären**:
Die KI-Aktion, die einen **KI-Chat** mit der Bitte beginnt, den **Auszug** in einfachen Worten zu erklären.

**Fragen**:
Die KI-Aktion, die einen leeren **KI-Chat** öffnet, in dem der Nutzer eine eigene Frage zum **Auszug** stellt.

**KI-Anbieter**:
Der Dienst oder das Modell, das die Antworten in einem **KI-Chat** erzeugt (im MVP das lokal installierte Claude Code).
_Avoid_: Provider, Backend
