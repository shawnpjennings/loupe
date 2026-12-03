#!/usr/bin/env bash
# Dev launcher: ensure bd is on PATH before starting server + client.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="${HOME}/.local/bin:${HOME}/bin:${PATH}"

# .env fills in only what the command line didn't set (lo-h3n3).
# shellcheck disable=SC1091
source "${ROOT}/scripts/load-env.sh"
load_env_file "${ROOT}/.env"

if [[ -z "${BD_BIN:-}" ]] && [[ -x "${HOME}/.local/bin/bd" ]]; then
  export BD_BIN="${HOME}/.local/bin/bd"
fi

cd "${ROOT}"
exec npx concurrently --kill-others "npm run dev --workspace=server" "npm run dev --workspace=client"
