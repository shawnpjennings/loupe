#!/usr/bin/env bash
# Agent-friendly Playwright runner. Always invoked from e2e/; writes a log agents can read.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# E2E_RUN_STATE_DIR lets a nested run (the lo-ta3p spec) keep its own log/summary/lock.
STATE="${E2E_RUN_STATE_DIR:-$ROOT}"
LOG="${STATE}/.agent-last-run.log"
SUMMARY="${STATE}/.agent-last-run.json"
LOCK="${STATE}/.e2e-run.lock"

if ! mkdir "$LOCK" 2>/dev/null; then
  echo "ERROR: E2E suite already running (lock: $LOCK)." >&2
  echo "Wait for the current run to finish, or remove the lock if no Playwright process is running:" >&2
  echo "  rm -rf $LOCK" >&2
  exit 1
fi

cleanup() {
  rmdir "$LOCK" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [ "$#" -eq 0 ]; then
  set -- --reporter=line
fi

# Test ports default to 3013/5191, never the dev ports 3002/5176 (lo-ma1g); exported so the
# Playwright config, the test server and every spec agree.
export PORT="${PORT:-3013}" VITE_PORT="${VITE_PORT:-5191}"
# bd follows BEADS_DIR from any folder: keep it for the record specs only (lo-od5g).
if [ -n "${BEADS_DIR:-}" ]; then
  export LOUPE_TRACKER_BEADS_DIR="${LOUPE_TRACKER_BEADS_DIR:-$BEADS_DIR}"
  unset BEADS_DIR
fi

# Must succeed — Playwright errors immediately if the client port is taken (reuseExistingServer: false in CI).
# Free only the ports this run will use (lo-ta3p); kill-ports refuses the dev ports (lo-ma1g).
bash "${ROOT}/scripts/kill-ports.sh" "$PORT" "$VITE_PORT"

{
  echo "=== $(date -Iseconds) ==="
  echo "cwd=$(pwd)"
  echo "cmd=npx playwright test $*"
  echo "---"
} >"$LOG"

export CI=1

set +e
npx playwright test "$@" 2>&1 | tee -a "$LOG"
EXIT=${PIPESTATUS[0]}
set -e

python3 - "$LOG" "$SUMMARY" "$EXIT" <<'PY'
import json, re, sys
from datetime import datetime, timezone
from pathlib import Path

log_path, summary_path, exit_code = sys.argv[1], sys.argv[2], int(sys.argv[3])
log = Path(log_path).read_text(errors="replace")
failed = sorted({m.strip() for m in re.findall(r"\d+\) \[chromium\] › ([^\r\n]+)", log)})
data = {
    "exit": exit_code,
    "finished": datetime.now(timezone.utc).isoformat(),
    "tail": "\n".join(log.splitlines()[-5:]),
    "failedTests": failed,
}
Path(summary_path).write_text(json.dumps(data, ensure_ascii=False) + "\n")
PY

exit "$EXIT"
