#!/usr/bin/env bash
# load_env_file FILE — export KEY=VALUE lines from a .env file WITHOUT overriding
# variables that are already set, so `PORT=3702 npm run dev` beats PORT in .env
# (lo-h3n3). Blank lines and # comments are skipped, an optional leading
# `export ` is allowed, and one pair of surrounding quotes is removed.
load_env_file() {
  local file="$1" line key val
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
    [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
    key="${BASH_REMATCH[2]}"
    val="${BASH_REMATCH[3]}"
    [[ -n "${!key+x}" ]] && continue
    if [[ "$val" =~ ^\"(.*)\"$ ]] || [[ "$val" =~ ^\'(.*)\'$ ]]; then
      val="${BASH_REMATCH[1]}"
    fi
    export "$key=$val"
  done <"$file"
}
