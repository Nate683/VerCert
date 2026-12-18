# Phase 1 final owner-approved refinements — progress (started 2026-12-18)
Rules: local only; no commit/push/deploy; NO production access (.env.local DATABASE_URL is presumed prod — never used);
no external AI request. Suites one at a time via p1-app-one.sh; shim stopped at end.

## CP1 — baseline
- master @ b688b4f5a6b3e16ede31a5dfa28c2d95228ddfe7 (= deployed Phase 1).
- Pre-existing (before this assignment): 11 tracked files modified + untracked remediation modules/reports/docs/
  (rem3/start-tracked.diff, rem3/start-hashes.txt, rem3/start-docs-hashes.txt, rem3/start-test-hashes.txt).
- Pre-existing source = final build bcvcKcZLQysUz8U86vS7V of the 12-18 addendum (matches rem2/final3-build-hashes.txt).
- Free memory at start: ~657 MB. Reap disabled (CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1).
## CP2 — Decision 6 limits: NO source change needed (limits.ts already = approved values; explicit refusal; UI shows json.error
   CertificatesPanel.tsx:634, extraction rejections :956). Test change: t-coa-limits.mjs +10 checks (exact-byte 4 MiB at/below/above;
   extraction 1000 kept / 1001 none-recorded + message + PDF byte-identical). Run 1 on bcvcKcZ: 39/39 (rem3/limits-run1.txt).
   NOTE: this run predates CP4 UI changes; LIMITS is server-side (admin.ts/limits.ts) — re-run on final build anyway in CP9.
## CP3 — Decision 5 dates: t-visual2-ui.mjs + t-visual3-ui.mjs (test env AND tracked repo copies scripts/stage3-tests/) —
   FUTURE_DATE = US Central today + 365 d, computed once per run; FUTURE_LABEL printed as the app does; assertions unchanged
   in meaning (same regex / equality, now against FUTURE_LABEL). Originals saved rem3/t-visual{2,3}-ui.orig.mjs. Not yet run.
## CP4 — Decision 4 UI (DONE, build zPKX_CgzlK6dSGrcKuwdW; built with guard via ABSOLUTE local.sh path — relative path drops guard.cjs and fails)
   CertificateStructured.tsx: Field/ColumnHeads/AutoText; persistent labels (sm+: column headings, analyte heads sticky;
   <sm: per-field labels); analyte+test names wrap (textarea, no newlines, value unchanged); analyte sample/status meta shown;
   LOQ/LOD/acceptance-limit wording. CertificatesPanel.tsx: strength-correction + generic resolver labelled, full width on phone,
   rule sentence. ALSO (Decision 6, found while reading): admin.ts resolve_identity correctedValue .slice(0,60) → refusal;
   settings/route.ts test alias .slice(0,80) → refusal. Remaining slices = internal ids/keys/filenames + admin notes clip(500)/typed lot 120 (disclosed).
   tsc 0, eslint clean on changed files. Visual check rem3/cp4-shots (scratch) EDITOR-SHOTS 11/11.
## CP5 — Decision 2 dates: no source change. t-coa-dates.mjs +D8 (3 checks: no date / unreadable date never fabricated, reported).
   DATES run 1 on zPKX: 19/19 (rem3/dates-run1.txt). Procedure: rem3/proc-vanguard-date-order.md. Production untouched.
## CP6 — Decision 3 quantity policy: policy itself unchanged (evidence ACCEPT/REM-UNIT/REM-API). scripts/coa-remediation.mjs:
   +maximumReview/showReview READ-ONLY listing (5 sections) printed by dry run (and --apply before applying). Removal path =
   existing audited Settings action (no new write code). New suite t-coa-maxima.mjs: run1 24/24 VOID (duplicate values in listing
   → fixed: structured measurements preferred over legacy value), run2 24/24 (rem3/maxima-run2.txt). Procedure rem3/proc-legacy-maxima.md.
   Production listing UNVERIFIED (no access). Must re-run REM-MIG (+ rem dryrun/apply) in CP9 because the script changed.
## CP7 — Decision 1 AI: doc rem3/doc-ai-integration.md. Source changes in extract.ts: (a) AI call bounded 40 s × (1+1) (SDK default
   10 min × 3 outlasted maxDuration 120 → upload lost, no fallback) + COA_AI_TIMEOUT_MS lower-only; (b) identity floor: rules'
   compound/strength/lot kept when AI omits/differs (+notes) — AI could otherwise hide a genuine conflict. Build vIOKKvB0Om2VxaBLkeist.
   env.sh: TEST_AI_MOCK_URL opt-in (127.0.0.1 only; default OFF) — orig rem3/env.sh.orig.
   AI-GATE run1 31/31 VOID (code changed after), run2 36/36. AI-AUTH (new, server+mock): run1 19/2 (test: beta header looked for in body;
   test: issues path) run2 23/1 (issues path) run3 24/24. Files rem3/ai-gate-run2.txt, ai-authority-run3.txt (+FAILED copies).
   .env.local has non-empty ANTHROPIC key: plain local next start WITHOUT wrapper would send text to Anthropic (disclose).
## CP8 — owner checklists written: docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md (A1–A17, B1–B20); NOT performed
   (deferred live owner acceptance). Disclosed fixture gaps: A LOQs/footnote assumed; B no purity footnote; B "USP 71" vs "USP <71>".
## CP9 — final5 regression on build vIOKKvB0Om2VxaBLkeist (sources = rem3/final5-build-hashes.txt; none newer than build):
   pure (final source): COA-UNIT 169, REM-UNIT 144, STRENGTH-UNIT 35, CONT-UNIT 12, ACCEPT 47, AI-GATE 36 — all pass.
   chain rem/final5-seq.txt 15:55–16:18 (REM_MIG=1, one suite at a time): every step exit 0 (see seq file).
   then AI-AUTH 24/24 (mock), VIS run1 37/5 (test errors) → run2 43/43. tsc 0. eslint first 9 warnings (new: unused reEsc in
   V3 from my D5 change) → removed (both copies identical) → V3 RE-RUN 182/182 (rem3/final5-v3-ui-rerun.txt; the chain's V3 run is
   superseded) → eslint 0 errors / 8 pre-existing warnings. No rebuild needed (no app source change after vIOK…).
## CP10 — v01–v11 in docs/…/INDEX.md (Section 12 section); e01/e02/s01–s04 replaced with final-build copies. Cosmetic: "+ Component"
   placeholder clipped at 390 (disclosed).
## CP11 — rem3/acceptance-matrix.md (M1 decisions, M2 Section 10, M3 Section 13, M4 carried forward, M5 visual); P14 corrected after
   checking report-view.ts (only the executive ReportFindings projection changed; public reportWarnings unchanged).
## CP12 — rem3/release-sequence.md (rollback wording corrected against the script); report written:
   VERICERT_CERTIFICATES_PHASE_1_FINAL_RELEASE_READINESS_REPORT.md (repo root, untracked). Shim (b44fpm0i9) stopped.
   Totals: 38 suites, 2,162 checks, 0 failed + 4 applies + dry run. NOTHING committed, pushed, deployed; production untouched. STOPPED.
