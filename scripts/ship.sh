#!/usr/bin/env bash
# Ship a new Stratvian Tax zip from Claude to GitHub. GitHub then deploys it on its own
# (Cloud Build runs the tests, builds and deploys; see cloudbuild.yaml).
#
#   bash ~/stratvian-tax/scripts/ship.sh "What changed"
#
# Uses the newest stratvian-tax*.zip in your Cloud Shell home folder and the GitHub copy
# in ~/stratvian-tax. Stops, changing nothing, if the zip isn't a Stratvian Tax zip.
set -euo pipefail
REPO="${STRATVIAN_REPO:-$HOME/stratvian-tax}"
ZIP="$(ls -t "$HOME"/stratvian-tax*.zip 2>/dev/null | head -1 || true)"
[ -n "$ZIP" ] || { echo "No stratvian-tax*.zip in $HOME. Upload the zip first."; exit 1; }
[ -d "$REPO/.git" ] || { echo "No GitHub copy at $REPO. See README section 10b."; exit 1; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
unzip -q "$ZIP" -d "$TMP"
[ -f "$TMP/planner/src/server.js" ] && [ -f "$TMP/planner/Dockerfile" ] || { echo "$ZIP isn't a Stratvian Tax zip."; exit 1; }
echo "Using $ZIP ($(date -r "$ZIP" '+%b %d %H:%M'))"
cd "$REPO"
git pull --ff-only --quiet
rsync -a --delete --exclude .git --exclude node_modules "$TMP/planner/" "$REPO/"
git add -A
if git diff --cached --quiet; then echo "Nothing changed since the last ship."; exit 0; fi
git commit -q -m "${1:-Update from Claude}"
git push -q
echo "Pushed. Cloud Build is testing and deploying it now:"
echo "  https://console.cloud.google.com/cloud-build/builds?project=$(gcloud config get-value project 2>/dev/null)"
