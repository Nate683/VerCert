#!/usr/bin/env bash
# LOCAL ONLY. Phase 1 finalization: runs ONE suite exactly as run-all.sh does (fresh snap_p1, production build on :3300),
# so the remaining suites can run one at a time on a low-memory machine.
#   bash p1-run-one.sh [--sim] <log-file> <node args...>
set -uo pipefail
E="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; cd "$E"
SIM=""; [ "${1:-}" = "--sim" ] && { SIM="--sim"; shift; }
LOG="$1"; shift
stop_app() { pid=$(netstat -ano | grep ":3300 .*LISTENING" | awk '{print $5}' | head -1 || true); [ -n "${pid:-}" ] && taskkill //F //T //PID "$pid" >/dev/null 2>&1; node -e "setTimeout(()=>{},2000)"; }
stop_app
SNAP=${SNAP:-p1} bash cycle.sh $SIM > server-one.log 2>&1 &
for i in $(seq 1 60); do grep -q "Ready in" server-one.log && break; node -e "setTimeout(()=>{},2000)"; done
grep -q "Ready in" server-one.log || { echo "server did not start"; tail -20 server-one.log; exit 1; }
node "$@" > "$LOG" 2>&1; code=$?
stop_app
echo "exit $code  $(date '+%m-%d %H:%M')  $(grep -E 'passed, .* failed' "$LOG" | tail -1)"
