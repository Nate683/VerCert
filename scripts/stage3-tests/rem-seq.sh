#!/usr/bin/env bash
# LOCAL ONLY. Phase 1 Remediation: runs the 21 existing suites ONE AT A TIME against the current .next build, logging to
# rem/<tag>-*.txt and a summary to rem/<tag>-seq.txt.  Usage: bash rem-seq.sh <tag> [extra suites...]
# Migration chain rebuilt fresh as run-all.sh does (ref1 → cc1 → cc2 → p1); every app suite on a fresh snap_p1.
# REM_MIG=1: also runs the remediation unit + migration tests, applies scripts/coa-remediation.mjs (dry run, then
# --apply) on the fresh snap_p1 → snap_rem, runs every app suite on a fresh snap_rem, then the remediation API + UI suites.
# Phase 1 UI screenshots then go to rem/<tag>-p1-shots (the committed docs/certificates-phase1/ is never overwritten).
set -uo pipefail
E="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; cd "$E"
TAG="$1"; shift || true
mkdir -p "$E/rem"
OUT="$E/rem/$TAG-seq.txt"
: > "$OUT"
note() { echo "$*" | tee -a "$OUT"; }
db() { local log="$1"; shift; "$@" > "$log" 2>&1; note "exit $?  $(date '+%m-%d %H:%M')  $log  $(grep -E 'passed, .* failed' "$log" | tail -1)"; }
mig() { local log="$1"; shift; bash "$E/local.sh" "$@" > "$log" 2>&1; note "exit $?  $(date '+%m-%d %H:%M')  $log  $(grep -E 'Checks passed|CHECK FAILED|STOP' "$log" | tail -1 | cut -c1-120)"; }
app() { note "$(bash p1-app-one.sh "$@")  ($*)"; }
L="rem/$TAG"

note "start $(date '+%m-%d %H:%M')  build $(cat "C:/Users/NateR/OneDrive/Desktop/VeriCert/.next/BUILD_ID")  HEAD $(git -C C:/Users/NateR/OneDrive/Desktop/VeriCert rev-parse --short HEAD)"
db $L-coa-unit.txt node --import ./ts-hooks.mjs t-coa-unit.mjs
db $L-migration.txt node t-migration.mjs
db $L-r1-mig.txt node t-refinements-mig.mjs
node db-snapshot.mjs restore ref1 >/dev/null && mig $L-cc1-mig.txt node scripts/coa-strength-id.mjs --apply && node db-snapshot.mjs save cc1 >/dev/null
node db-snapshot.mjs restore cc1 >/dev/null && db $L-lot-mig.txt node t-lot-release-mig.mjs
node db-snapshot.mjs restore cc1 >/dev/null && mig $L-cc2-mig.txt node scripts/lot-release-certificate.mjs --apply && node db-snapshot.mjs save cc2 >/dev/null
node db-snapshot.mjs restore cc2 >/dev/null && db $L-p1-mig.txt node t-coa-phase1-mig.mjs
node db-snapshot.mjs restore cc2 >/dev/null && mig $L-p1-apply.txt node scripts/coa-phase1.mjs --apply && node db-snapshot.mjs save p1 >/dev/null
node db-snapshot.mjs restore p1 >/dev/null && db $L-engine.txt node t-engine.mjs
if [ "${REM_MIG:-}" = "1" ]; then
  # Remediation: migration test, real dry run + apply (through local.sh) on the freshly rebuilt snap_p1 → snap_rem;
  # every app suite below then starts from a fresh snap_rem (= production after Phase 1 + the remediation migration).
  db $L-rem-unit.txt node --import ./ts-hooks.mjs t-coa-rem-unit.mjs
  node db-snapshot.mjs restore p1 >/dev/null && db $L-rem-mig.txt node t-coa-rem-mig.mjs
  node db-snapshot.mjs restore p1 >/dev/null && mig $L-rem-dryrun.txt node scripts/coa-remediation.mjs
  mig $L-rem-apply.txt node scripts/coa-remediation.mjs --apply && node db-snapshot.mjs save rem >/dev/null
  export SNAP=rem
  # The Phase 1 UI suite's screenshots go to the test environment, never over the committed docs/certificates-phase1/.
  export SHOTS_DIR="$E/rem/$TAG-p1-shots"; mkdir -p "$SHOTS_DIR"
fi

PART=A SERVER_LOG="$E/server-one.log" app $L-api-A.txt t-api.mjs
app $L-ui.txt t-ui.mjs
app $L-stage2.txt t-stage2.mjs
app $L-regress.txt t-regress.mjs
PART=B SERVER_LOG="$E/server-one.log" app --sim $L-api-B.txt t-api.mjs
app $L-r1-app.txt t-refinements-app.mjs
app $L-r1-ui.txt t-refinements-ui.mjs
app $L-v2-ui.txt t-visual2-ui.mjs
app $L-v3-ui.txt t-visual3-ui.mjs
app $L-v3-signed-in.txt t-visual3-baseline.mjs compare
app --sim $L-certs.txt t-certs.mjs
app $L-lot-ui.txt t-lot-release-ui.mjs
app $L-p1-api.txt t-coa-phase1-api.mjs
app $L-p1-ui.txt t-coa-phase1-ui.mjs
app $L-mat-edit.txt t-coa-material-edit.mjs
if [ "${REM_MIG:-}" = "1" ]; then
  app $L-rem-api.txt t-coa-rem-api.mjs
  SHOTS_DIR= app $L-rem-ui.txt t-coa-rem-ui.mjs
fi
for s in "$@"; do app "$L-$(basename "$s" .mjs).txt" "$s"; done
note "end $(date '+%m-%d %H:%M')"
