#!/usr/bin/env bash
# Start a throwaway Loupe for the robot-user test (lo-3naj.3): its own API + client
# on 3071/5271, its own LOUPE_HOME, and a temp git repo holding the STILL HERE demo
# seed as the only workspace. Nothing here touches the developer's Loupe, its
# ~/.loupe, or this repo's tracker. Usage:
#   bash e2e/scripts/robot-stack.sh start <seed issues.jsonl>
#   bash e2e/scripts/robot-stack.sh stop
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
BASE="${ROBOT_BASE:-/tmp/loupe-robot}"
API_PORT="${ROBOT_API_PORT:-3071}"
CLIENT_PORT="${ROBOT_CLIENT_PORT:-5271}"

# The process groups this script started, by the group leader the listener reports (the pid of
# a backgrounded `setsid` can differ from the leader). Stop kills only these: another session's
# Loupe on the same ports must never be killed by this script.
record_group() {
  local port="$1" file="$2" pid
  pid="$(ss -tlnpH "sport = :${port}" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)"
  [ -n "$pid" ] && ps -o pgid= -p "$pid" | tr -d ' ' >"$file"
}

stop() {
  for f in "$BASE"/api.pgid "$BASE"/client.pgid; do
    [ -f "$f" ] || continue
    kill -TERM -- "-$(cat "$f")" 2>/dev/null || true
    rm -f "$f"
  done
  sleep 2
  # Dolt servers the robot's Setup runs started (cwd under BASE).
  for p in $(pgrep -x dolt || true); do
    case "$(readlink "/proc/${p}/cwd" 2>/dev/null)" in "$BASE"/*) kill "$p" 2>/dev/null || true ;; esac
  done
}

case "${1:-}" in
  start)
    seed="${2:?seed issues.jsonl}"
    stop
    rm -rf "$BASE"
    mkdir -p "$BASE/home" "$BASE/still-here/.beads"
    cp "$seed" "$BASE/still-here/.beads/issues.jsonl"
    printf '# STILL HERE demo seed\n' >"$BASE/still-here/.beads/config.yaml"
    git -C "$BASE/still-here" init -q
    # bd stamps new beads with the git identity (owner = user.email). A repo-local, fictional one keeps
    # the machine's real name and email out of anything recorded or screenshotted here (lo-pi0q).
    git -C "$BASE/still-here" config user.name "Susan"
    git -C "$BASE/still-here" config user.email "susan@vandalway.example"
    git -C "$BASE/still-here" add -A
    git -C "$BASE/still-here" -c user.name=robot -c user.email=robot@example.invalid commit -qm seed
    printf '{"path":"%s"}\n' "$BASE/still-here" >"$BASE/home/active-workspace.json"
    export PORT="$API_PORT" VITE_API_PORT="$API_PORT" LOUPE_CLIENT_PORT="$CLIENT_PORT"
    export LOUPE_HOME="$BASE/home" LOUPE_HOST="" LOUPE_OPEN_CWD=""
    (cd "$ROOT/server" && setsid "$ROOT/node_modules/.bin/tsx" src/index.ts >"$BASE/api.log" 2>&1 &)
    (cd "$ROOT/client" && setsid "$ROOT/node_modules/.bin/vite" --port "$CLIENT_PORT" --strictPort >"$BASE/client.log" 2>&1 &)
    for _ in $(seq 1 60); do
      curl -sf "http://127.0.0.1:${CLIENT_PORT}/" >/dev/null && curl -sf "http://127.0.0.1:${API_PORT}/health" >/dev/null && break
      sleep 1
    done
    record_group "$API_PORT" "$BASE/api.pgid"
    record_group "$CLIENT_PORT" "$BASE/client.pgid"
    echo "robot Loupe: http://localhost:${CLIENT_PORT}  (API :${API_PORT}, workspace $BASE/still-here)"
    ;;
  stop) stop; echo stopped ;;
  *) echo "usage: $0 start <seed issues.jsonl> | stop" >&2; exit 2 ;;
esac
