#!/bin/zsh
set -euo pipefail
BASE_URL="${MULTIMEDIA_BASE_URL:-http://127.0.0.1:8787}"
LOCK_DIR="${TMPDIR:-/tmp}/codex-multimedia-incremental.lock"
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
mkdir "$LOCK_DIR" 2>/dev/null || exit 0
[[ "${MULTIMEDIA_CHECK_ENABLED:-0}" == "1" ]] || exit 0
payload="$(/usr/bin/curl --fail --silent --show-error --max-time 20 "$BASE_URL/api/multimedia-tasks")"
print -r -- "$payload" | /usr/bin/python3 -c 'import json,sys; [print(t["id"]) for t in json.load(sys.stdin).get("tasks",[]) if t.get("status","enabled")=="enabled"]' | while IFS= read -r id; do
  encoded="$(ID="$id" /usr/bin/python3 -c 'import os,urllib.parse; print(urllib.parse.quote(os.environ["ID"], safe=""))')"
  /usr/bin/curl --fail --silent --show-error --max-time 120 -X POST "$BASE_URL/api/multimedia-tasks/$encoded/check" >/dev/null
done
