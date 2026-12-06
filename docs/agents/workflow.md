# Arbeitsablauf

So entsteht Alexandria: in sieben Phasen, die nacheinander durchlaufen werden. Jede Phase hat ein festes Ergebnis. Eine Phase beginnt erst, wenn der Nutzer das ausdrücklich freigibt. Der Agent springt nicht von selbst in die nächste Phase.

| Phase | Zweck | Ergebnis | Ort im Repo |
| --- | --- | --- | --- |
| 1. Idee | Festlegen, was gebaut wird | Geschärfte Problembeschreibung | Glossar, ADRs |
| 2. Recherche (optional) | Schwer zugängliches Wissen zwischenspeichern | Recherche-Datei | `docs/research/` |
| 3. Prototyp (optional) | Geschmacksfragen und Unsicheres klären | Gewinner-Variante | `prototypes/` |
| 4. PRD | Den Endzustand beschreiben | PRD als Issue | GitHub-Issue (Label `ready-for-agent`) |
| 5. Kanban-Board | PRD in Tickets mit Abhängigkeiten zerlegen | Tickets | Sub-Issues des PRD mit Blocker-Kanten |
| 6. Umsetzung | Tickets in einer Schleife abarbeiten | Funktionierender Code | `main` |
| 7. QA | Ergebnis prüfen | QA-Plan, neue Tickets | GitHub-Issues |

Die Phasen 5 bis 7 werden mehrmals durchlaufen: QA erzeugt neue Tickets, die wieder in die Umsetzung gehen, bis das Produkt fertig ist.

## Wo steht das Projekt?

Der aktuelle Stand steht nicht in dieser Datei, er lässt sich jederzeit ablesen:

- Offene PRDs und Tickets: `gh issue list --state open`.
- Tickets, die als Nächstes dran sind: `loop/frontier.sh` (offen, `ready-for-agent`, ohne offene Blocker).
- Was die Schleife zuletzt getan hat: `progress.txt` und `git log`.

## Phase 1: Idee

Die Idee kann eine ganze App, ein Feature, ein Bugfix oder ein Umbau sein. Bevor recherchiert oder prototypisiert wird, fragt der Agent den Nutzer zu jeder offenen Entscheidung aus, bis die Idee konkret ist. Geklärte Begriffe kommen ins `GLOSSARY.md`, dauerhafte Entscheidungen als ADR nach `docs/adr/`.

## Phase 2: Recherche (optional)

Nur nötig, wenn die Idee an externen Abhängigkeiten hängt oder die Erkundung mühsam ist (fremde APIs, schwer erreichbare Doku, Fachwissen). Das Ergebnis wird als Datei in `docs/research/` abgelegt, damit Agenten in frischem Kontext es nicht neu suchen müssen.

Recherche-Dateien gelten nur für die laufende Runde. Danach werden sie gelöscht oder ausdrücklich als dauerhaft markiert, weil veraltete Recherche Agenten in die Irre führt.

## Phase 3: Prototyp (optional)

Nötig, wenn der Nutzer seinen Geschmack einbringen muss: Gestaltung und Verhalten der Oberfläche, Architekturfragen, Tests gegen externe Dienste. Der Agent baut mehrere Varianten als Wegwerf-Code, der Nutzer wählt. Die Gewinner-Variante wird in `prototypes/` abgelegt und dient in der Umsetzung als Vorlage für die Gestaltung, nicht für die Codequalität.

## Phase 4: PRD

Das PRD beschreibt den Endzustand: was der Nutzer sieht und wie es sich verhält, nicht den Weg dorthin. Beim Schreiben fragt der Agent den Nutzer zu jedem Entscheidungspunkt aus, bis der ganze Entscheidungsbaum abgegangen ist und die Randfälle geklärt sind. Das PRD wird als GitHub-Issue angelegt.

## Phase 5: Kanban-Board

Das PRD wird in Tickets zerlegt. Jedes Ticket ist ein Sub-Issue des PRD und hat:

- einen durchgehenden, prüfbaren Ausschnitt des Verhaltens (Ende-zu-Ende, nicht Schicht für Schicht),
- Akzeptanzkriterien als Checkliste,
- native Blocker-Kanten zu den Tickets, auf denen es aufbaut,
- das Label `ready-for-agent`, sobald es vollständig beschrieben ist.

Tickets ohne offene Blocker können parallel bearbeitet werden. Wie Issues, Sub-Issues und Blocker angelegt werden, steht in `issue-tracker.md`.

## Phase 6: Umsetzung

Die Umsetzung läuft als Schleife: Immer derselbe Prompt (`loop/prompt.md`) wird wiederholt in frischem Kontext ausgeführt. Jeder Durchlauf bearbeitet genau ein Ticket.

### Ein Durchlauf

1. Stand lesen: `progress.txt`, `git log`, Glossar, betroffene ADRs.
2. Ein Ticket wählen. Der Agent wählt selbst aus den freien Tickets, nicht unbedingt das erste. Reihenfolge:
   1. Architektur und Kern-Abstraktionen
   2. Schnittstellen zwischen Modulen
   3. Unbekanntes, bei dem offen ist, ob es klappt
   4. Normale Features
   5. Feinschliff und schnelle Erfolge
3. Ticket und PRD lesen, umsetzen. Testgetrieben, in kleinen Schritten, nach jedem Schritt die Feedback-Schleifen.
4. Alle Feedback-Schleifen grün. Sonst wird nicht committet. Checks und Tests werden nie abgeschwächt, um sie grün zu bekommen.
5. Fortschritt an `progress.txt` anhängen, committen, pushen.
6. Ist das Ticket fertig: Abschluss-Kommentar auf Deutsch (was gebaut wurde, wie jedes Akzeptanzkriterium erfüllt ist, was QA von Hand prüfen muss), dann Ticket schließen.
7. Aufhören. Sind keine Tickets mehr übrig, gibt der Agent `<promise>COMPLETE</promise>` aus.

Ist ein Ticket zu groß für einen Durchlauf, wird ein in sich stimmiger, grüner Teil committet und der Rest in `progress.txt` notiert. Widerspricht ein Ticket einer ADR oder ist es falsch, weicht der Agent nicht still ab, sondern hält es fest und hört auf.

### Feedback-Schleifen

Die Qualität der Schleife hängt an ihren Checks: Typen, Linter, Unit-Tests, Oberflächen-Tests und ein Pre-commit-Hook, der Commits mit roten Checks blockiert. Welche Befehle das sind, steht in `CLAUDE.md` unter „Feedback-Schleifen“.

### Fortschrittsdatei

`progress.txt` im Repo-Root ist das Gedächtnis zwischen den Durchläufen: erledigtes Ticket, Entscheidungen und Gründe, geänderte Dateien, Hindernisse und Hinweise für den nächsten Durchlauf. Kurz, Grammatik egal. Sie gilt nur für die laufende Runde und wird danach gelöscht. Dauerhafte Entscheidungen gehören in ADRs und das Glossar, nicht nur in `progress.txt`.

### Zwei Betriebsarten

| Betriebsart | Ablauf | Wofür | Skript |
| --- | --- | --- | --- |
| Beobachtet | Ein Durchlauf, der Nutzer schaut zu und greift ein | Riskante Tickets, Architektur, Prompt verbessern | `loop/once.sh` |
| Unbeobachtet | Mehrere Durchläufe hintereinander, mit Obergrenze | Routine-Tickets auf stabiler Grundlage | `loop/afk.sh <Anzahl>` |

Begonnen wird beobachtet. Riskante Tickets (Architektur, Schnittstellen, Unbekanntes) laufen immer beobachtet, weil ihr Code bleibt und Abkürzungen sich durch alles ziehen. Unbeobachtet läuft die Schleife erst, wenn die Grundlage steht und der Prompt sich bewährt hat. Danach prüft der Nutzer die Commits.

Unbeobachtete Durchläufe haben immer eine Obergrenze an Iterationen und laufen in der eingebauten Sandbox von Claude Code, die Dateizugriffe und Netzwerk einschränkt.

Die Sandbox ist in `loop/sandbox.json` eingestellt:

- Schreiben nur im Repo und im temporären Ordner der Sitzung. Lesen überall.
- Netzwerk nur zu GitHub und zur npm-Registry.
- Lokale Unix-Sockets sind frei, sonst erreicht Electron in den Oberflächen-Tests das Display von WSLg nicht.
- `git push` läuft als einziger Befehl außerhalb der Sandbox, weil SSH nicht durch ihren Proxy geht.
- Befehle, die eine Rückfrage bräuchten, werden ohne Rückfrage abgelehnt.

Unter Linux und WSL braucht die Sandbox `sudo apt install bubblewrap socat`. Fehlt sie, bricht der Durchlauf ab, statt ungeschützt zu laufen.

### Wohin committet wird

Vorerst direkt auf `main`, ohne Branch und PR. Ein Branch-Ablauf kann später eingeführt werden.

## Phase 7: QA

Nach der Umsetzung schreibt der Agent einen QA-Plan für den Nutzer: konkrete Testszenarien, Randfälle und die Akzeptanzkriterien, die nur von Hand prüfbar sind (z. B. Windows und macOS). Dazu kommt ein Code-Review durch den Menschen: Logikfehler, Sicherheit, Performance, Wartbarkeit, Einhaltung der Muster im Projekt.

1. Agent schreibt den QA-Plan.
2. Nutzer prüft und testet.
3. Nutzer findet Fehler, Bedienprobleme oder Verbesserungen.
4. Daraus werden neue Tickets (Phase 5).
5. Zurück in die Umsetzung (Phase 6).

Am Ende einer Runde werden `progress.txt` und nicht mehr gültige Recherche-Dateien gelöscht.
