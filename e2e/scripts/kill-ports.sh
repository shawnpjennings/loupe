#!/usr/bin/env bash
# Force-free the e2e test ports (orphaned Playwright/Vite/node listeners from earlier runs).
#
# Defaults to the test ports 3013/5191. Unless LOUPE_KILL_PROTECTED=1 it refuses (exit 2):
#   - the dev ports, where a developer's running Loupe lives: LOUPE_PROTECTED_PORTS (default
#     "3002 5176", lo-ma1g) plus PORT and LOUPE_CLIENT_PORT from the repo's .env when they
#     differ from the ports being freed (lo-76ar). LOUPE_ENV_FILE points at another .env.
#   - a port whose listener it can't identify as a Loupe test process: a node process (test
#     server, Vite) whose working directory is inside this repo. Anything else on a test port,
#     including the repo's own bd Dolt server, is left alone (lo-76ar).
# KILL_PORTS_DRY_RUN=1 runs the same checks, prints the plan and kills nothing.
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
ENV_FILE="${LOUPE_ENV_FILE:-${ROOT}/.env}"

if [ $# -eq 0 ]; then
  PORTS=(3013 5191)
else
  PORTS=("$@")
fi

# KEY's value in the .env file (last assignment wins; quotes and `export ` stripped), or empty.
env_file_value() {
  local key="$1" line val=""
  [ -f "$ENV_FILE" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?${key}=(.*)$ ]]; then
      val="${BASH_REMATCH[2]}"
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
    fi
  done <"$ENV_FILE"
  echo "$val"
}


PROTECTED=(${LOUPE_PROTECTED_PORTS:-3002 5176})
for key in PORT LOUPE_CLIENT_PORT; do
  v="$(env_file_value "$key")"
  # A .env dev port set to a default test port would block every default run; not added.
  if [[ "$v" =~ ^[0-9]+$ ]] && [ "$v" != 3013 ] && [ "$v" != 5191 ]; then PROTECTED+=("$v"); fi
done

# PIDs listening on a TCP port (empty when none, or when they belong to another user).
listener_pids() {
  ss -tlnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true
}

port_listening() {
  [ -n "$(ss -tlnH "sport = :$1" 2>/dev/null)" ]
}

if [ "${LOUPE_KILL_PROTECTED:-0}" != "1" ]; then
  for port in "${PORTS[@]}"; do
    for p in "${PROTECTED[@]}"; do
      if [ "$port" = "$p" ]; then
        echo "REFUSED: port ${port} is a dev port (a running Loupe may be there); not killing it." >&2
        echo "Run the tests on other ports (PORT=3013 VITE_PORT=5191 is the default), or set LOUPE_KILL_PROTECTED=1." >&2
        exit 2
      fi
    done
  done

  for port in "${PORTS[@]}"; do
    port_listening "$port" || continue
    pids="$(listener_pids "$port")"
    if [ -z "$pids" ]; then
      echo "REFUSED: port ${port} is in use by a process this script can't see (another user?); not killing it." >&2
      echo "Free it yourself, run the tests on other ports, or set LOUPE_KILL_PROTECTED=1." >&2
      exit 2
    fi
    for pid in $pids; do
      cwd="$(readlink "/proc/${pid}/cwd" 2>/dev/null || true)"
      # Process name only: arguments can carry secrets. Node 24 names its main thread MainThread.
      name="$(cat "/proc/${pid}/comm" 2>/dev/null || echo unknown)"
      ours=0
      case "$name" in
        node | MainThread | tsx | vite | esbuild)
          case "$cwd" in
            "$ROOT"/.beads | "$ROOT"/.beads/*) ;;
            "$ROOT" | "$ROOT"/*) ours=1 ;;
          esac
          ;;
      esac
      case "$ours" in
        1) ;;
        *)
          echo "REFUSED: port ${port} is held by pid ${pid} (${name}), which isn't a Loupe test process from this repo; not killing it." >&2
          echo "Free it yourself, run the tests on other ports (PORT=... VITE_PORT=...), or set LOUPE_KILL_PROTECTED=1." >&2
          exit 2
          ;;
      esac
    done
  done
fi

if [ "${KILL_PORTS_DRY_RUN:-0}" = "1" ]; then
  echo "Would free: ${PORTS[*]}"
  exit 0
fi

kill_port() {
  local port="$1"
  fuser -k "${port}/tcp" 2>/dev/null || true

  # lsof is a third opinion only, and on some machines it never returns (lo-dyhd: Ubuntu 26.04
  # on some machines, more than 20 s for one port), so it gets a deadline. fuser and ss do the work.
  if command -v lsof >/dev/null 2>&1 && command -v timeout >/dev/null 2>&1; then
    timeout 3 lsof -ti :"${port}" 2>/dev/null | xargs -r kill -9 2>/dev/null || true
  fi

  if command -v ss >/dev/null 2>&1; then
    local pids
    pids="$(ss -tlnp 2>/dev/null | grep ":${port} " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true)"
    for pid in $pids; do
      kill -9 "$pid" 2>/dev/null || true
    done
  fi
}

for port in "${PORTS[@]}"; do
  kill_port "$port"
done

sleep 0.5

for port in "${PORTS[@]}"; do
  if ss -tln 2>/dev/null | grep -q ":${port} "; then
    echo "WARNING: port ${port} still in use — try: sudo fuser -k ${port}/tcp" >&2
    ss -tlnp 2>/dev/null | grep ":${port} " >&2 || true
    exit 1
  fi
done

echo "Ports free: ${PORTS[*]}"
