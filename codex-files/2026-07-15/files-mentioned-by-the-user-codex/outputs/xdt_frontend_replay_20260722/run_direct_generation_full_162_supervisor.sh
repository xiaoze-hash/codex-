#!/bin/zsh

set -u

ROOT="/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex"
RUN_DIR="$ROOT/outputs/xdt_frontend_replay_20260722"
RESULT_FILE="$RUN_DIR/direct_generation_full_162_results.private.json"
RUNNER="$RUN_DIR/run_direct_generation_full_162.mjs"
LOG_FILE="$RUN_DIR/direct_generation_full_162_supervisor.log"
PID_FILE="$RUN_DIR/direct_generation_full_162_supervisor.pid"
STATUS_FILE="$RUN_DIR/direct_generation_full_162_supervisor.safe.json"

cd "$ROOT" || exit 1
echo "$$" > "$PID_FILE"
trap 'rm -f "$PID_FILE"' EXIT INT TERM

completed_count() {
  node -e 'const fs=require("fs");const p=process.argv[1];try{const rows=JSON.parse(fs.readFileSync(p,"utf8"));process.stdout.write(String(rows.length))}catch{process.stdout.write("0")}' "$RESULT_FILE"
}

write_status() {
  local state="$1"
  local completed="$2"
  local exit_code="${3:-}"
  node -e 'const fs=require("fs");const [p,state,completed,exitCode,pid]=process.argv.slice(1);fs.writeFileSync(p,JSON.stringify({updated_at:new Date().toISOString(),state,completed:Number(completed),total:162,last_exit_code:exitCode,pid:Number(pid)},null,2)+"\n")' "$STATUS_FILE" "$state" "$completed" "$exit_code" "$$"
}

restart_count=0
while true; do
  completed="$(completed_count)"
  if [[ "$completed" -ge 162 ]]; then
    write_status "completed" "$completed" "0"
    print -r -- "[$(date '+%Y-%m-%d %H:%M:%S')] completed $completed/162" >> "$LOG_FILE"
    exit 0
  fi

  write_status "running" "$completed" ""
  print -r -- "[$(date '+%Y-%m-%d %H:%M:%S')] starting runner from $completed/162" >> "$LOG_FILE"
  node "$RUNNER" >> "$LOG_FILE" 2>&1
  exit_code="$?"
  completed="$(completed_count)"

  if [[ "$completed" -ge 162 ]]; then
    write_status "completed" "$completed" "$exit_code"
    print -r -- "[$(date '+%Y-%m-%d %H:%M:%S')] completed $completed/162" >> "$LOG_FILE"
    exit 0
  fi

  restart_count=$((restart_count + 1))
  write_status "restarting" "$completed" "$exit_code"
  print -r -- "[$(date '+%Y-%m-%d %H:%M:%S')] runner exited code=$exit_code at $completed/162; restart=$restart_count in 60s" >> "$LOG_FILE"
  sleep 60
done
