#!/usr/bin/env bash
# LOCAL ONLY. Phase 1 final corrections: runs ONE app suite in isolation (assignment Checkpoint 3).
#   bash p1-app-one.sh [--sim] <log-file> <node args...>
# 1. single instance (a lock directory) — only one suite may hold the test database and port :3300;
# 2. stops orphaned headless test-Edge processes (test profiles only — never the user's own browser);
# 3. checks the local Postgres answers a query (restart the shim with `node pg-shim.mjs` if it does not);
# 4. p1-run-one.sh: fresh snap_p1 restore, production build on :3300, the suite, server stopped;
# 5. stops test-Edge processes again.
set -uo pipefail
E="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; cd "$E"
mkdir "$E/.regress-lock" 2>/dev/null || { echo "another suite holds the test database (remove $E/.regress-lock if not)"; exit 1; }
trap 'rmdir "$E/.regress-lock" 2>/dev/null' EXIT
killedge() { powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { \$_.CommandLine -match 'edge-p1-|edge-profile-|vericert-test-env' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1 || true; }
killedge
timeout 20 node -e "const pg=require('pg');const c=new pg.Client({host:'127.0.0.1',port:5491,user:'demo',password:'demo',database:'postgres'});c.connect().then(()=>c.query('select 1')).then(()=>c.end()).then(()=>process.exit(0),()=>process.exit(1))" \
  || { echo "local Postgres is not answering — restart the shim first"; exit 1; }
echo "free MB before: $(powershell.exe -NoProfile -Command '[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)')"
bash "$E/p1-run-one.sh" "$@"
code=$?
killedge
exit $code
