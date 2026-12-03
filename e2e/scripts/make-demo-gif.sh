#!/usr/bin/env bash
# Build the README demo GIF from a recording of the real app (lo-pi0q).
#
# It starts its own throwaway Loupe (e2e/scripts/robot-stack.sh: own ports, own
# LOUPE_HOME, one workspace holding the public demo seed from docs/demo-seed/public/),
# records the core loop with Playwright (upload a screenshot, draw an arrow, title,
# Ctrl+Enter, the new bead in the list), turns the video into a GIF with ffmpeg, and
# stops the stack. It never touches a Loupe you already run or your workspaces.
#
#   cd e2e && npm run demo:gif                    # writes docs/demo.gif
#   cd e2e && npm run demo:gif -- path/to/out.gif # writes elsewhere (e.g. a draft)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$ROOT/docs/demo.gif}"
BASE="${DEMO_BASE:-/tmp/loupe-demo-gif}"
export ROBOT_BASE="$BASE" ROBOT_API_PORT="${DEMO_API_PORT:-3072}" ROBOT_CLIENT_PORT="${DEMO_CLIENT_PORT:-5272}"
PUB="$ROOT/docs/demo-seed/public"
SHOT="$ROOT/e2e/fixtures/demo/lunch-order-unmarked.png"
STACK="$ROOT/e2e/scripts/robot-stack.sh"

command -v ffmpeg >/dev/null || { echo "ERROR: ffmpeg is required (sudo apt install ffmpeg)" >&2; exit 1; }

cleanup() {
  bash "$STACK" stop >/dev/null 2>&1 || true
  rm -rf "$BASE"
}
trap cleanup EXIT INT TERM

bash "$STACK" start "$PUB/beads/issues.jsonl"
mkdir -p "$BASE/still-here/docs/ticket_images"
cp "$PUB"/ticket_images/*.png "$BASE/still-here/docs/ticket_images/"
# Wait until the seed is imported (first start runs bd init + import).
for _ in $(seq 1 60); do
  n="$(curl -sf "http://127.0.0.1:${ROBOT_API_PORT}/api/issues/all" | grep -o '"id":"still-here-' | wc -l || true)"
  [ "${n:-0}" -ge 75 ] && break
  sleep 1
done

VIDEO_DIR="$BASE/video"
mkdir -p "$VIDEO_DIR"
(cd "$ROOT/e2e" && node scripts/record-demo.mjs "http://127.0.0.1:${ROBOT_CLIENT_PORT}" "$SHOT" "$VIDEO_DIR")
VIDEO="$(ls "$VIDEO_DIR"/*.webm | head -1)"

# Nothing real may appear: the bead just recorded must carry the fictional identity.
owners="$(curl -sf "http://127.0.0.1:${ROBOT_API_PORT}/api/issues/all" | grep -o '"owner":"[^"]*"' | sort | uniq -c)"
echo "owners in the demo workspace:"; echo "$owners"
[ -n "$owners" ] || { echo "ERROR: could not read owners from the demo workspace" >&2; exit 1; }
if curl -sf "http://127.0.0.1:${ROBOT_API_PORT}/api/issues/all" | grep -o '"owner":"[^"]*"' | grep -v '@vandalway\.example"' | grep -q .; then
  echo "ERROR: a bead in the demo workspace has a non-demo owner; not writing the GIF" >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT")"
# Two-pass palette keeps the GIF small and the dark UI free of banding.
START="$(cat "$VIDEO_DIR/start-seconds.txt" 2>/dev/null || echo 0)"
ffmpeg -loglevel error -y -ss "$START" -i "$VIDEO" \
  -vf "fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$OUT"
echo "DEMO_GIF_CREATED=yes path=$OUT size=$(du -h "$OUT" | cut -f1)"
