#!/usr/bin/env bash
# Playwright webServer entry: free ports, start API + Vite, wait until the client serves HTTP.
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# Dedicated test ports by default, never the dev ports 3002/5176 (lo-ma1g).
PORT="${PORT:-3013}"
VITE_PORT="${VITE_PORT:-5191}"

bash "${SCRIPT_DIR}/kill-ports.sh" "$PORT" "$VITE_PORT"

# Isolated Loupe global state (lo-zy1r): seed LOUPE_HOME from a COPY of the
# user's ~/.loupe so tests see the same workspace registry, but every write
# lands in the temp dir. Only ever wipes a dir under the system temp dir.
if [ -n "${LOUPE_HOME:-}" ]; then
  TMP_ROOT="$(cd "${TMPDIR:-/tmp}" && pwd -P)"
  case "$LOUPE_HOME" in
    "$TMP_ROOT"/loupe-e2e-home-*)
      rm -rf "$LOUPE_HOME"
      mkdir -p "$LOUPE_HOME"
      cp "$HOME"/.loupe/*.json "$LOUPE_HOME"/ 2>/dev/null || true
      export LOUPE_HOME
      ;;
    *)
      echo "ERROR: LOUPE_HOME=$LOUPE_HOME is not a ${TMP_ROOT}/loupe-e2e-home-* dir; refusing to run against it" >&2
      exit 1
      ;;
  esac
fi

# bd follows BEADS_DIR from any folder; nothing in a test stack may (lo-od5g).
unset BEADS_DIR

# The suite's own bead workspace (lo-od5g): test servers never open the repo's
# .beads/ (the real tracker on a dev machine, the STILL HERE seed in a public
# clone). Built fresh for each stack: prefix `lo`, server mode, folder `loupe`.
# Keep the path in step with helpers/test-workspace.ts.
TEST_WS_PARENT="${LOUPE_E2E_WORKSPACE_PARENT:-/tmp/loupe-e2e-main-${PORT}}"
case "$TEST_WS_PARENT" in
  /tmp/loupe-e2e-main-*) ;;
  *)
    echo "ERROR: LOUPE_E2E_WORKSPACE_PARENT=$TEST_WS_PARENT is not a /tmp/loupe-e2e-main-* dir" >&2
    exit 1
    ;;
esac
TEST_WS="${TEST_WS_PARENT}/loupe"
# A Dolt server left from an earlier stack on this folder goes first.
for pid in $(pgrep -x dolt 2>/dev/null || true); do
  case "$(readlink "/proc/${pid}/cwd" 2>/dev/null || true)" in
    "$TEST_WS_PARENT"/*) kill -TERM "$pid" 2>/dev/null || true ;;
  esac
done
rm -rf "$TEST_WS_PARENT"
mkdir -p "$TEST_WS"
git init -q "$TEST_WS"
# Its Dolt server gets a fixed port, like the repo's tracker (3307): Loupe reads
# dolt.port to query Dolt directly; without it every list went through the bd CLI
# and bd moved the server to a new random port on each auto-start.
TEST_DOLT_PORT="${LOUPE_E2E_DOLT_PORT:-$((33000 + PORT % 1000))}"
if [ -n "$(ss -tlnH "sport = :${TEST_DOLT_PORT}" 2>/dev/null)" ]; then
  echo "ERROR: Dolt port ${TEST_DOLT_PORT} for the test workspace is in use (set LOUPE_E2E_DOLT_PORT)" >&2
  exit 1
fi
(
  cd "$TEST_WS" &&
    bd init --prefix lo --server --server-port "$TEST_DOLT_PORT" --quiet >/dev/null 2>&1 &&
    bd config set dolt.port "$TEST_DOLT_PORT" >/dev/null 2>&1 &&
    { bd dolt stop >/dev/null 2>&1 || true; } &&
    bd dolt start >/dev/null 2>&1
) || {
  echo "ERROR: bd init / dolt start failed in $TEST_WS" >&2
  exit 1
}
# Seed it with the public demo set (docs/demo-seed/public), ids rewritten to lo-, so
# specs that expect a lived-in tracker (epics with children, every status, a few
# screenshots) find one, as they did in the repo's tracker before lo-od5g.
SEED_DIR="${ROOT}/docs/demo-seed/public"
if [ -f "${SEED_DIR}/beads/issues.jsonl" ]; then
  SEED_COPY="${TEST_WS_PARENT}/seed-lo.jsonl"
  sed 's/still-here-/lo-/g' "${SEED_DIR}/beads/issues.jsonl" >"$SEED_COPY"
  (cd "$TEST_WS" && bd import "$SEED_COPY" >/dev/null 2>&1) || {
    echo "ERROR: bd import of the demo seed failed in $TEST_WS" >&2
    exit 1
  }
  mkdir -p "${TEST_WS}/docs/ticket_images"
  cp "${SEED_DIR}"/ticket_images/*.png "${TEST_WS}/docs/ticket_images/" 2>/dev/null || true
  # Committed, like a real project's screenshots (lo-odsa's guard needs a tracked one).
  git -C "$TEST_WS" add docs/ticket_images >/dev/null 2>&1 &&
    git -C "$TEST_WS" -c user.name=loupe-e2e -c user.email=loupe-e2e@example.invalid \
      commit -q -m "demo seed screenshots" >/dev/null 2>&1 || true
fi
if [ -n "${LOUPE_HOME:-}" ]; then
  printf '{"path":"%s"}\n' "$TEST_WS" >"$LOUPE_HOME/active-workspace.json"
  # The copied registry lists this repo too, under the same name ("loupe"), and may list
  # other checkouts of it: drop every entry that would show as "loupe" (and its display
  # name), so no spec can switch a test server onto a real tracker by name.
  node -e '
    const fs = require("fs"), path = require("path"), [home, root] = process.argv.slice(1);
    const reg = home + "/workspaces.json", metaFile = home + "/workspace-metadata.json";
    const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : {};
    const named = (p) => (meta[p] && meta[p].displayName) || path.basename(p);
    const drop = (p) => p === root || named(p).toLowerCase() === "loupe";
    if (fs.existsSync(reg)) {
      const list = JSON.parse(fs.readFileSync(reg, "utf8"));
      if (Array.isArray(list)) {
        const dropped = list.filter(drop);
        fs.writeFileSync(reg, JSON.stringify(list.filter((p) => !dropped.includes(p))));
        for (const p of dropped) delete meta[p];
      }
    }
    delete meta[root];
    fs.writeFileSync(metaFile, JSON.stringify(meta));
  ' "$LOUPE_HOME" "$ROOT"
fi

cd "$ROOT"
export PORT
export VITE_API_PORT="$PORT"
# The client config keys its Vite cache (and vite 8's dev lock) by this port (lo-j7n4).
export LOUPE_CLIENT_PORT="$VITE_PORT"
# Not LOUPE_OPEN_CWD: that would open the repo root (the server runs from it).
unset LOUPE_OPEN_CWD

npx concurrently --kill-others-on-fail \
  "npm run dev --workspace=server" \
  "npm run dev --workspace=client -- --port ${VITE_PORT} --strictPort" &
DEV_PID=$!

# SIGTERM the API server first, so its shutdown handler stops the Dolt servers it
# started (stopAllDoltServers); kill-ports below sends SIGKILL, which skips the
# handler and left those Dolt servers running after every run (lo-27a4). Only a
# node process whose cwd is inside this repo, listening on this run's API port.
stop_api_server() {
  local pids pid cwd
  pids="$(ss -tlnpH "sport = :${PORT}" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true)"
  for pid in $pids; do
    cwd="$(readlink "/proc/${pid}/cwd" 2>/dev/null || true)"
    case "$cwd" in
      "$ROOT" | "$ROOT"/*) kill -TERM "$pid" 2>/dev/null || true ;;
    esac
  done
  for _ in $(seq 1 50); do
    [ -z "$(ss -tlnH "sport = :${PORT}" 2>/dev/null)" ] && return 0
    sleep 0.1
  done
}

CLEANED=0
cleanup() {
  [ "$CLEANED" = 1 ] && return 0
  CLEANED=1
  stop_api_server
  kill "$DEV_PID" 2>/dev/null || true
  bash "${SCRIPT_DIR}/kill-ports.sh" "$PORT" "$VITE_PORT" || true
}
trap cleanup EXIT INT TERM

# Fail fast if Vite never binds (prevents 90s+ hang)
bound=0
for _ in $(seq 1 30); do
  if ss -tln 2>/dev/null | grep -q ":${VITE_PORT} "; then
    bound=1
    break
  fi
  if ! kill -0 "$DEV_PID" 2>/dev/null; then
    echo "ERROR: dev process exited before Vite bound to ${VITE_PORT}" >&2
    wait "$DEV_PID" 2>/dev/null || true
    exit 1
  fi
  sleep 1
done

if [ "$bound" -ne 1 ]; then
  echo "ERROR: Vite never bound to ${VITE_PORT} (port may still be in use)" >&2
  cleanup
  exit 1
fi

for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:${VITE_PORT}/" >/dev/null 2>&1; then
    curl -sf -X POST "http://127.0.0.1:${PORT}/api/workspace/switch" \
      -H 'Content-Type: application/json' \
      -d "{\"path\":\"${TEST_WS}\"}" >/dev/null 2>&1 || true
    break
  fi
  sleep 1
done

wait "$DEV_PID"
