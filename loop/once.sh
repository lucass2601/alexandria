#!/usr/bin/env bash
# Human-in-the-loop run: one interactive iteration on one ticket. Watch it, intervene when needed.
set -euo pipefail
cd "$(dirname "$0")/.."

tickets=$(loop/frontier.sh)
if [ -z "$tickets" ]; then
  echo "No unblocked tickets left."
  exit 0
fi

claude --permission-mode acceptEdits "$(cat loop/prompt.md)

## Unblocked tickets

$tickets"
