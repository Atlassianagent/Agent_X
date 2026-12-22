#!/usr/bin/env bash
# Run in WSL: bash tests/agent-harness/deploy.sh <test-app-id> [--lint-only]
# Deploys the real manifest and prompt with canned tool data to a TEST app, never the team app.
set -euo pipefail
APP_ID="${1:?usage: deploy.sh <test-app-id> [--lint-only]}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$HOME/devmate-harness"

if grep -q "$APP_ID" "$REPO/manifest.yml"; then
  echo "That is the team app. Pass your own test app id." >&2
  exit 1
fi

mkdir -p "$OUT/src"
cp -r "$REPO/prompts" "$OUT/"
cp "$REPO/tests/agent-harness/index.js" "$OUT/src/index.js"
# The real panel, with its server entry swapped for one that serves the canned data.
UI="$OUT/src/frontend"
mkdir -p "$UI"
if ! cmp -s "$REPO/src/frontend/package-lock.json" "$UI/package-lock.json" || [ ! -d "$UI/node_modules" ]; then
  cp "$REPO/src/frontend/package.json" "$REPO/src/frontend/package-lock.json" "$UI/"
  npm ci --omit=dev --no-audit --no-fund --prefix "$UI"
fi
cp "$REPO"/src/frontend/*.js "$REPO"/src/frontend/*.jsx "$UI/"
cp -r "$REPO/src/frontend/assets" "$UI/"
cp "$REPO/tests/agent-harness/resolver.js" "$UI/resolver.js"
echo '{"name":"devmate-harness","private":true,"version":"0.0.1"}' > "$OUT/package.json"
# Swap the app id and drop `permissions` (last block): canned tools call nothing.
sed -e 's/\r$//' -e "s#ecosystem::app/.*#ecosystem::app/$APP_ID#" -e '/^permissions:/,$d' "$REPO/manifest.yml" > "$OUT/manifest.yml"

cd "$OUT"
forge lint
[ "${2:-}" = "--lint-only" ] || forge deploy -e development --non-interactive
