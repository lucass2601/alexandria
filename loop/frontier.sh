#!/usr/bin/env bash
# Prints the open, unblocked `ready-for-agent` tickets, one per line ("#<n> <title>").
# Parent issues (e.g. the PRD, which has sub-issues) are skipped.
set -euo pipefail

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

for n in $(gh issue list --state open --label ready-for-agent --limit 200 --json number --jq '.[].number' | sort -n); do
  gh api "repos/$repo/issues/$n" --jq \
    'select(.issue_dependencies_summary.blocked_by == 0 and .sub_issues_summary.total == 0) | "#\(.number) \(.title)"'
done
