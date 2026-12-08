#!/usr/bin/env bash
# Runs the whole suite: Firebase emulator (real security rules) + static server + Playwright.
# Needs Node 20+, Java 11+, firebase-tools (npx) and `playwright` with Chromium.
# If emulators already run on 9000/9099 (FB_RUNNING=1), they are reused.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out
PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null || true' EXIT
python3 -m http.server 8765 --directory .. >/dev/null 2>&1 & PIDS+=($!)
if [ "${FB_RUNNING:-0}" != 1 ]; then
  (cd .. && npx -y firebase-tools emulators:start --only auth,database --project demo-kujon) >out/emulators.log 2>&1 & PIDS+=($!)
  until curl -s -o /dev/null http://127.0.0.1:9000 && curl -s -o /dev/null http://127.0.0.1:9099; do sleep 1; done
fi
sleep 1
for t in merge scheduler security sync friends smoke answers editor lessons kinematics algebra skip exercises typein tutorial help qhelp quiz builtin cards games pet bank profile back paste draft today share shareparts week journal class; do
  echo "== $t"
  node "$t.test.mjs"
done
