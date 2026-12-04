# Issue-Tracker: GitHub

Issues und Specs dieses Repos liegen als GitHub Issues in `lucass2601/alexandria`. Verwende für alle Operationen die `gh` CLI.

## Konventionen

- **Issue anlegen**: `gh issue create --title "..." --body "..."`. Für mehrzeilige Bodies einen Heredoc verwenden.
- **Issue lesen**: `gh issue view <number> --json number,title,body,labels,comments`.
- **Issues auflisten**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` mit passenden `--label`- und `--state`-Filtern.
- **Issue als Sub-Issue eines Parents anlegen**: `gh issue create --parent <parent> ...` oder nachträglich `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). Ältere `gh`-Versionen: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (Datenbank-ID, wie unter **Blocker** beschrieben). Ohne Sub-Issues `Part of #<parent>` an den Anfang des Child-Bodys schreiben.
- **Blocker**: GitHubs **native Issue-Dependencies** sind die kanonische, in der UI sichtbare Darstellung. Eine Kante anlegen mit `gh issue create --blocked-by <n>,<n> ...` oder `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). Ältere `gh`-Versionen: `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, wobei `<blocker-db-id>` die numerische **Datenbank-ID** des Blockers ist (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _nicht_ die `#number` oder `node_id`). Wo Dependencies nicht verfügbar sind, stattdessen eine Zeile `Blocked by: #<n>, #<n>` an den Anfang des Child-Bodys schreiben. Ein Ticket ist entblockt, sobald alle Blocker geschlossen sind.
- **Offene Blocker zählen**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (nur offene Blocker; 0 heißt: kann begonnen werden). `gh issue view <n> --json blockedBy` listet auch geschlossene Blocker, daher filtern: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Issue kommentieren**: `gh issue comment <number> --body "..."`
- **Labels setzen / entfernen**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Schließen**: Erst die Begründung mit `gh issue comment <number> --body "..."` posten, dann `gh issue close <number>`. Bei einem bereits geschlossenen Issue verwirft `gh issue close --comment` den Kommentar und beendet trotzdem mit Exit-Code 0.

Das Repo wird aus `git remote -v` abgeleitet; `gh` macht das innerhalb eines Clones automatisch.

Issues nur im eigenen Repo des Users anlegen. Niemals in `mattpocock/skills` (das Repo, aus dem diese Skills stammen), außer der User besitzt es. In einem Fork kann `gh` auf das Upstream-Repo zeigen; prüfe daher vor dem ersten `gh issue create` einer Session das Ziel mit `gh repo view --json nameWithOwner` und bestätige es mit dem User, falls es nicht sein Repo ist.

## Pull Requests als Triage-Quelle

**PRs als Anfrage-Quelle: nein.** _(Auf `ja` setzen, wenn dieses Repo externe PRs als Feature-Anfragen behandelt; `/triage` liest dieses Flag.)_

Bei `ja` durchlaufen PRs dieselben Labels und Zustände wie Issues, mit den `gh pr`-Entsprechungen:

- **PR lesen**: `gh pr view <number>`, dann `gh pr view <number> --comments` (ohne TTY gibt `--comments` nur die Kommentare aus, nicht den Body), und `gh pr diff <number>` für den Diff.
- **Externe PRs für die Triage auflisten**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Kommentieren / Labeln / Schließen**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub nutzt einen gemeinsamen Nummernraum für Issues und PRs, ein bloßes `#42` kann also beides sein: mit `gh pr view 42` auflösen und auf `gh issue view 42` zurückfallen.

## Wenn ein Skill sagt „publish to the issue tracker“

Ein GitHub Issue anlegen.

## Wenn ein Skill sagt „fetch the relevant ticket“

Wie unter **Issue lesen** oben.

## Wayfinding-Operationen

Wird von `/wayfinder` verwendet. Die **Map** ist ein einzelnes Issue, die Tickets sind ihre **Child**-Issues.

- **Map**: ein einzelnes Issue mit dem Label `wayfinder:map`, dessen Body die Abschnitte Notes / Decisions-so-far / Fog enthält. `gh issue create --label wayfinder:map`.
- **Child-Ticket**: ein Issue, das als GitHub-Sub-Issue mit der Map verknüpft ist (siehe **Issue als Sub-Issue eines Parents anlegen**). Wo Sub-Issues nicht aktiviert sind, das Child in eine Task-Liste im Map-Body aufnehmen und `Part of #<map>` an den Anfang des Child-Bodys schreiben. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Sobald es übernommen wurde, wird das Ticket dem ausführenden Entwickler zugewiesen.
- **Blocker**: siehe **Blocker** unter Konventionen.
- **Frontier-Abfrage**: die offenen Children der Map auflisten (`gh issue list --state open`, beschränkt auf die Sub-Issues bzw. Task-Liste der Map), alle mit offenem Blocker (siehe **Offene Blocker zählen**, oder ein offenes Issue in der `Blocked by`-Zeile) oder mit Assignee verwerfen; das erste in Map-Reihenfolge gewinnt.
- **Übernehmen**: `gh issue edit <n> --add-assignee @me`, der erste Schreibvorgang der Session.
- **Abschließen**: `gh issue comment <n> --body "<antwort>"`, dann `gh issue close <n>`, dann einen Kontext-Verweis (Kernaussage + Link) an Decisions-so-far der Map anhängen.
