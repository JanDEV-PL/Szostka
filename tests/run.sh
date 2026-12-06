#!/usr/bin/env bash
# Runs the end-to-end suite: static server + Firebase imitation + Playwright scripts.
# Needs Node 20+ and the `playwright` package (with Chromium) resolvable from this folder.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out
python3 -m http.server 8765 --directory .. >/dev/null 2>&1 & WEB=$!
node fbmock.mjs >/dev/null 2>&1 & DBP=$!
trap 'kill $WEB $DBP' EXIT
sleep 1
for t in smoke week class; do
  echo "== $t"
  node "$t.test.mjs"
done
