#!/usr/bin/env bash
# Unattended run: up to <iterations> fresh, non-interactive iterations, one ticket each.
# Runs inside Claude Code's built-in sandbox (settings in loop/sandbox.json). On macOS it needs:
# - Mach lookup com.apple.FSEvents: fs.watch (the note folder watcher and its tests).
# - enableWeakerNetworkIsolation (trustd): gh verifies TLS certificates through it.
# - allowLocalBinding: Electron's --inspect=0 and Playwright.
# - `npm run test:e2e` and `npm run check` outside the sandbox: Electron registers Mach services
#   and starts its own sandbox, which no sandbox setting allows. Only the bare command (or
#   `npm run test:e2e -- <args>`) is excluded: with a pipe or redirection it runs inside the
#   sandbox again, so loop/prompt.md tells the agent to call it bare.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${1:-}" ]; then
  echo "Usage: $0 <iterations>"
  exit 1
fi

for ((i = 1; i <= $1; i++)); do
  tickets=$(loop/frontier.sh)
  if [ -z "$tickets" ]; then
    echo "No unblocked tickets left after $((i - 1)) iterations."
    exit 0
  fi

  echo "=== Iteration $i of $1"
  result=$(claude --settings loop/sandbox.json --permission-mode acceptEdits -p "$(cat loop/prompt.md)

## Unblocked tickets

$tickets" </dev/null)

  echo "$result"

  if [[ "$result" == *"<promise>COMPLETE</promise>"* ]]; then
    echo "All tickets done after $i iterations."
    exit 0
  fi
done
