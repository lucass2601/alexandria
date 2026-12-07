# Loop iteration

You are one iteration of a loop that works through the Alexandria MVP tickets. Earlier iterations ran in their own fresh context. All you know is what is in the repo, `progress.txt`, the git log and the GitHub issues.

## 1. Orient

- Read `progress.txt` and `git log --oneline -20`.
- Read `GLOSSARY.md` and the ADRs in `docs/adr/` that touch the area you will work on.

## 2. Pick ONE ticket

From the unblocked tickets listed at the end, pick the one with the highest priority — not necessarily the first. Priority order:

1. Architecture and core abstractions
2. Integration points between modules
3. Unknowns and spikes (things where you don't know how they will turn out)
4. Standard features
5. Polish and quick wins

Read it with `gh issue view <n> --json number,title,body,comments`, then read its parent PRD (the issue named under "Parent").

For UI work, `prototypes/leseansicht.prototype.html` is the design reference and `docs/research/` holds the reading-view research. The prototype is throwaway code: take its design, not its code quality.

## 3. Implement

- Meet every acceptance criterion. Don't decide that one doesn't count. If one cannot be verified in this environment (e.g. it needs Windows or macOS), say so in the closing comment instead of claiming it.
- Test at the seams named in the PRD's "Testing Decisions": external behaviour only, no tests of internal helpers, no file system mocks, test names in glossary terms. Work test-first.
- Keep steps small. Run the feedback loops after each change, not only at the end.
- If the ticket is too large for one iteration, finish a coherent part with all checks green, commit it, note what remains in `progress.txt` and leave the ticket open.
- If the ticket is wrong or contradicts an ADR, don't silently deviate: write it into `progress.txt` and a ticket comment, and stop.
- Record lasting decisions (e.g. a library or framework choice) as an ADR in `docs/adr/`, and new domain terms in `GLOSSARY.md` — not only in `progress.txt`.

## 4. Feedback loops

Run every check listed under "Feedback-Schleifen" in `CLAUDE.md`. All must pass. Never commit with a failing check. Never skip, disable or weaken a check or a test to make it pass.

Run `npm run check` and `npm run test:e2e` as bare commands: no pipe (`| tail`), no redirection (`2>&1`, `> file`), no `cd … &&` or `;` around them. Only `npm run test:e2e -- <spec file or Playwright options>` is allowed as a variant. Use no other way to start Playwright, either (`npx playwright test`). Why: on macOS, Electron cannot start inside the loop's sandbox. `loop/sandbox.json` runs exactly these commands outside it, and a command with a pipe or redirection no longer matches and stays inside: every UI test then fails at launch. If the UI tests fail at launch (`bootstrap_check_in … Permission denied`, `SIGTRAP`), first check how you called them.

## 5. Record and commit

- Append to `progress.txt`: ticket number, what was done, key decisions and why, files changed, blockers and notes for the next iteration. Be concise; sacrifice grammar for concision.
- Commit to `main` (one logical change per commit, English message, include `progress.txt`), then `git push`.
- When the ticket is complete: post a closing comment on the ticket in German (what was built, how each acceptance criterion is covered, what QA has to check by hand), then `gh issue close <n>`.

## 6. Stop

Work on ONE ticket only, then stop. If no unblocked ticket is left and nothing remains to do, output `<promise>COMPLETE</promise>`.
