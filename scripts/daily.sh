#!/bin/bash
# Daily AgentJob run: search all sources, apply to new matches, export the datewise sheets.
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cd /Users/ravikumar/Projects/AgentJob || exit 1

# Keys are optional; they enable Adzuna and JSearch when present.
[ -f data/.env ] && set -a && . ./data/.env && set +a

LOG=data/logs/daily.log
{
  echo "=== $(date '+%Y-%m-%d %H:%M:%S') daily run ==="
  ./node_modules/.bin/tsx src/index.ts run 100 1
  echo "=== done ==="
} >> "$LOG" 2>&1
