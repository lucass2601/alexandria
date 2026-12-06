# alexandria

## Arbeitsablauf

Das Projekt folgt einem festen Ablauf in sieben Phasen (Idee → Recherche → Prototyp → PRD → Kanban-Board → Umsetzung → QA). Vor jeder Arbeit lesen: `docs/agents/workflow.md`. Eine neue Phase beginnt nur auf ausdrückliche Freigabe des Nutzers.

## Codequalität

Alexandria ist kein Prototyp, sondern eine App, die über Jahre benutzt und gepflegt wird. Wartbarkeit geht vor Tempo. Jede Abkürzung wird zur Last für den nächsten Durchlauf, und die Muster, die jetzt entstehen, werden kopiert. Hinterlasse den Code besser, als du ihn vorgefunden hast. Ausnahme: `prototypes/` ist Wegwerf-Code und kein Vorbild für Code.

## Feedback-Schleifen

Vor jedem Commit müssen alle diese Checks grün sein:

- `npm run typecheck`: Typprüfung (`tsc --noEmit`, `strict`)
- `npm run lint`: ESLint und Prettier (`npm run format` formatiert)
- `npm test`: Unit-Tests (Vitest, Seam 1: Bibliotheks-Modul gegen echte temporäre Ordner)
- `npm run test:e2e`: Oberflächen-Tests (baut die App, dann Playwright mit Electron, Seam 2)
- `npm run check`: alles nacheinander. Vor jedem Commit ausführen.

Der Pre-commit-Hook (Husky, richtet sich bei `npm install` ein) führt `npm run check:commit` aus (Typprüfung, Linter, Unit-Tests) und blockiert den Commit, wenn etwas fehlschlägt. Die Oberflächen-Tests laufen nicht im Hook, weil sie Fenster öffnen; vor dem Commit gehören sie trotzdem dazu (`npm run check`).

Unter Linux (WSL mit WSLg) braucht Electron zusätzlich Systembibliotheken: `sudo apt install libnss3 libasound2t64`.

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
