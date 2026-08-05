#!/bin/zsh
set -euo pipefail

ROOT="/Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5"
TOKEN="$(grep -E '^ACCESS_TOKEN=' "$ROOT/.env" | tail -n 1 | cut -d= -f2-)"
URL="$(grep -hEo 'https://[-a-zA-Z0-9.]+\.trycloudflare\.com' "$ROOT/logs/tunnel.err.log" "$ROOT/logs/tunnel.out.log" 2>/dev/null | tail -n 1)"

echo "Local:  http://localhost:8787"
if [[ -n "${URL}" ]]; then
  echo "Remote: ${URL}/?token=${TOKEN}"
else
  echo "Remote: waiting for tunnel URL; check logs/tunnel.err.log"
fi
echo "Token:  ${TOKEN}"
echo "State:  ${ROOT}/data/state.json"
echo "Uploads:${ROOT}/data/uploads"
