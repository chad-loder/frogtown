#!/usr/bin/env bash
# Commit what is staged, push, and wait until the live site serves the new build.
# Usage: git add <files> && pnpm ship "feat: add the riot line"
set -euo pipefail

SITE="https://chad-loder.github.io/frogtown"
MESSAGE="${1:?Usage: pnpm ship \"feat: what changed\"}"
MESSAGE_FILE="$(git rev-parse --git-dir)/SHIP_MSG"

printf '%s\n' "$MESSAGE" > "$MESSAGE_FILE"
.githooks/commit-msg "$MESSAGE_FILE"
git commit --quiet --file "$MESSAGE_FILE"
git push --quiet origin HEAD:main

BUILD="$(git rev-parse HEAD | cut -c1-7)"
SECONDS=0
echo "Pushed $BUILD. Waiting for it to go live..."
until curl --silent --fail "$SITE/version.json?$RANDOM$SECONDS" | grep --quiet "\"$BUILD\""; do
  if ((SECONDS > 300)); then
    echo "Still not live after 5 minutes. See: gh run list"
    exit 1
  fi
  sleep 1
done
echo "Live after ${SECONDS}s: $SITE/?dev"
