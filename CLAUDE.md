# alexandria

## Arbeitsablauf

Das Projekt folgt einem festen Ablauf in sieben Phasen (Idee → Recherche → Prototyp → PRD → Kanban-Board → Umsetzung → QA). Vor jeder Arbeit lesen: `docs/agents/workflow.md`. Eine neue Phase beginnt nur auf ausdrückliche Freigabe des Nutzers.

## Codequalität

Alexandria ist kein Prototyp, sondern eine App, die über Jahre benutzt und gepflegt wird. Wartbarkeit geht vor Tempo. Jede Abkürzung wird zur Last für den nächsten Durchlauf, und die Muster, die jetzt entstehen, werden kopiert. Hinterlasse den Code besser, als du ihn vorgefunden hast. Ausnahme: `prototypes/` ist Wegwerf-Code und kein Vorbild für Code.

## Feedback-Schleifen

Vor jedem Commit müssen alle diese Checks grün sein:

- Noch keine. Ticket #9 legt sie an und trägt die Befehle hier ein (Typprüfung, Linter, Unit-Tests, Oberflächen-Tests, Pre-commit-Hook).

## Agent skills

### Issue tracker

Issues werden als GitHub Issues in `lucass2601/alexandria` geführt (über die `gh` CLI). Siehe `docs/agents/issue-tracker.md`.

### Triage labels

Standard-Vokabular: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. Siehe `docs/agents/triage-labels.md`.

### Domain docs

Single-context: eine `GLOSSARY.md` und `docs/adr/` im Repo-Root. Siehe `docs/agents/domain.md`.

## Sprache

Faustregel: **Technisches ist Englisch, Inhaltliches ist Deutsch.**

- **Englisch:** Commit-Nachrichten, PR-Titel und PR-Beschreibungen, Code (Bezeichner, Kommentare) und alle Datei- und Ordnernamen, die die App selbst festlegt (z. B. `notes/`, `archive/`, `books/`).
- **Deutsch:** alle Doku (Glossar, ADRs, Recherche, Issues, PRD) und alles, was der Nutzer in der Oberfläche sieht (im MVP nur Deutsch).

Das gilt auch, wenn die Unterhaltung auf Deutsch ist.
