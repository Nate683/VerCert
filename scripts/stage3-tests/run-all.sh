#!/usr/bin/env bash
# LOCAL ONLY. Runs every suite, one log per suite, against the state production will have after BOTH migrations:
#   Stage 3 migration safety (rebuilds snap_post3 from snap_pre3) → Package 1 migration + database rules (snap_post3 →
#   snap_ref1) → engine on snap_ref1 → app (snap_ref1) with simulation OFF: Stage 3 API part A, browser, Stage 2 rebuilt
#   checks, Stage 1/2 regression → app (snap_ref1) with simulation ON: API part B → app on a fresh snap_ref1: Package 1
#   app and browser suites (restored again so the Stage 3 suites' own data changes can't affect them).
# Certificate connectivity: snap_cc1 = snap_ref1 + scripts/coa-strength-id.mjs (the Phase 1 column, as applied to
#   production 2026-11-27); t-certs.mjs (Phases 1–4) runs with simulation ON.
# Phase 5: t-lot-release-mig.mjs tests the lot-release migration on snap_cc1 (dry run, apply, gate, rollback, re-apply);
#   snap_cc2 = snap_cc1 + scripts/lot-release-certificate.mjs (as applied to production 2026-11-27).
# Certificates Phase 1 (2026-12): t-coa-unit.mjs (pure libraries, no database); t-coa-phase1-mig.mjs tests
#   scripts/coa-phase1.mjs on a fresh snap_cc2; snap_p1 = snap_cc2 + scripts/coa-phase1.mjs is then the base for EVERY
#   app suite (the state production will have once Phase 1 is deployed), plus t-coa-phase1-api.mjs and
#   t-coa-phase1-ui.mjs. t-lot-release-ui.mjs (Phase 5 Executive Office) runs on a fresh snap_p1.
# Assumes the production build in .next is current (cycle.sh --build). Prints the summary lines.
set -uo pipefail
E="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$E"
wait_ready() { for i in $(seq 1 60); do grep -q "Ready in" "$1" && return 0; node -e "setTimeout(()=>{},2000)"; done; echo "server did not start"; tail -20 "$1"; return 1; }
stop_app() { pid=$(netstat -ano | grep ":3300 .*LISTENING" | awk '{print $5}' | head -1 || true); [ -n "${pid:-}" ] && taskkill //F //T //PID "$pid" >/dev/null 2>&1; node -e "setTimeout(()=>{},2000)"; }

stop_app
node --import ./ts-hooks.mjs t-coa-unit.mjs > log-coa-unit.txt 2>&1
node t-migration.mjs > log-migration.txt 2>&1
node t-refinements-mig.mjs > log-r1-mig.txt 2>&1
node db-snapshot.mjs restore ref1 >/dev/null && bash "$E/local.sh" node scripts/coa-strength-id.mjs --apply > "$E/log-cc1-mig.txt" 2>&1 && node db-snapshot.mjs save cc1 >/dev/null
node db-snapshot.mjs restore cc1 >/dev/null && node t-lot-release-mig.mjs > log-lot-mig.txt 2>&1
node db-snapshot.mjs restore cc1 >/dev/null && bash "$E/local.sh" node scripts/lot-release-certificate.mjs --apply > "$E/log-cc2-mig.txt" 2>&1 && node db-snapshot.mjs save cc2 >/dev/null
node db-snapshot.mjs restore cc2 >/dev/null && node t-coa-phase1-mig.mjs > log-p1-mig.txt 2>&1
node db-snapshot.mjs restore cc2 >/dev/null && bash "$E/local.sh" node scripts/coa-phase1.mjs --apply > "$E/log-p1-apply.txt" 2>&1 && node db-snapshot.mjs save p1 >/dev/null
node db-snapshot.mjs restore p1 >/dev/null && node t-engine.mjs > log-engine.txt 2>&1

SNAP=p1 bash cycle.sh > server-a.log 2>&1 &
wait_ready server-a.log && {
  PART=A SERVER_LOG="$E/server-a.log" node t-api.mjs > log-api-A.txt 2>&1
  node t-ui.mjs > log-ui.txt 2>&1
  node t-stage2.mjs > log-stage2.txt 2>&1
  node t-regress.mjs > log-regress.txt 2>&1
}
stop_app

SNAP=p1 bash cycle.sh --sim > server-b.log 2>&1 &
wait_ready server-b.log && PART=B SERVER_LOG="$E/server-b.log" node t-api.mjs > log-api-B.txt 2>&1
stop_app

SNAP=p1 bash cycle.sh > server-c.log 2>&1 &
wait_ready server-c.log && {
  node t-refinements-app.mjs > log-r1-app.txt 2>&1
  node t-refinements-ui.mjs > log-r1-ui.txt 2>&1
  node t-visual2-ui.mjs > log-v2-ui.txt 2>&1
  node t-visual3-ui.mjs > log-v3-ui.txt 2>&1
  node t-visual3-baseline.mjs compare > log-v3-signed-in.txt 2>&1
}
stop_app

SNAP=p1 bash cycle.sh --sim > server-d.log 2>&1 &
wait_ready server-d.log && node t-certs.mjs > log-certs.txt 2>&1
stop_app

SNAP=p1 bash cycle.sh > server-e.log 2>&1 &
wait_ready server-e.log && node t-lot-release-ui.mjs > log-lot-ui.txt 2>&1
stop_app

SNAP=p1 bash cycle.sh > server-f.log 2>&1 &
wait_ready server-f.log && node t-coa-phase1-api.mjs > log-p1-api.txt 2>&1
stop_app

SNAP=p1 bash cycle.sh > server-g.log 2>&1 &
wait_ready server-g.log && node t-coa-phase1-ui.mjs > log-p1-ui.txt 2>&1
stop_app

# Phase 1 final corrections: material changes through an ordinary edit revision (no approval bypass).
SNAP=p1 bash cycle.sh > server-h.log 2>&1 &
wait_ready server-h.log && node t-coa-material-edit.mjs > log-mat-edit.txt 2>&1
stop_app

grep -E "Checks passed|CHECK FAILED" log-cc1-mig.txt | sed "s/^/== log-cc1-mig.txt: /"
grep -E "Checks passed|CHECK FAILED|STOP" log-cc2-mig.txt | sed "s/^/== log-cc2-mig.txt: /"
grep -E "Checks passed|CHECK FAILED|STOP" log-p1-apply.txt | sed "s/^/== log-p1-apply.txt: /"
for f in log-coa-unit.txt log-migration.txt log-r1-mig.txt log-engine.txt log-api-A.txt log-ui.txt log-stage2.txt log-regress.txt log-api-B.txt log-r1-app.txt log-r1-ui.txt log-v2-ui.txt log-v3-ui.txt log-v3-signed-in.txt log-certs.txt log-lot-mig.txt log-lot-ui.txt log-p1-mig.txt log-p1-api.txt log-p1-ui.txt log-mat-edit.txt; do echo "== $f"; grep -E "^FAIL|passed, .* failed|FAILED:|Error" "$f" | head -12; done
