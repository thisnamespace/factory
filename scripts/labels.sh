#!/usr/bin/env bash
# Creates the factory labels in each repository given, or updates them if
# they exist. Needs the gh CLI, signed in with write access.
#
#   scripts/labels.sh thisnamespace/retro-ledger thisnamespace/ScrollObserver
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: $0 OWNER/REPO [OWNER/REPO ...]" >&2
  exit 2
fi

# name|colour|description
labels=(
  "factory:draft|c5def5|An idea from the owner, for the scout to write up as a spec"
  "factory:proposed|bfd4f2|A spec written by an agent, waiting for the owner to add factory:ready"
  "factory:ready|0e8a16|The spec is complete and can be built"
  "factory:in-progress|fbca04|A run has taken it and a branch exists"
  "factory:review|1d76db|A pull request is open and CI has finished"
  "factory:rework|d93f0b|Review asked for changes"
  "factory:blocked|b60205|The run stopped, and its reason is in a comment"
  "factory|5319e7|Opened by a factory run"
)

for repo in "$@"; do
  for entry in "${labels[@]}"; do
    IFS='|' read -r name colour description <<<"$entry"
    if gh api "repos/$repo/labels/$name" --silent 2>/dev/null; then
      gh api -X PATCH "repos/$repo/labels/$name" \
        -f color="$colour" -f description="$description" --silent
      echo "$repo: updated $name"
    else
      gh api "repos/$repo/labels" \
        -f name="$name" -f color="$colour" -f description="$description" --silent
      echo "$repo: created $name"
    fi
  done
done
