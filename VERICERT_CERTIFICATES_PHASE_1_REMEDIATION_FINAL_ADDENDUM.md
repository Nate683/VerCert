# VeriCert Certificates — Phase 1 Remediation: Final Addendum

**Date:** 2026-12-18 · **Base commit:** `b688b4f` (HEAD, unchanged) · **Final build:** `bcvcKcZLQysUz8U86vS7V`
**Status:** local only. **Not committed, pushed or deployed.** No production database was read or written.

This addendum supplements `VERICERT_CERTIFICATES_PHASE_1_REMEDIATION_REPORT.md`. It records the final technical corrections (Checkpoints 1–8), the complete regression on the final build (Checkpoint 9) and the updated release readiness. Where this addendum and the report disagree, **this addendum is current**. In particular it supersedes:

- Section 10's "final full regression is INCOMPLETE" notice: the regression is now complete on the final build (Section 3 below).
- Section 10 / 13's caveat that `r18-private-preview.png` shows "ND ppm": r18 was regenerated on the final build and shows `ND (LOQ 0.01 ppm)`.
- Section 15's "no dedicated phone screenshot per new editor": the dedicated desktop and phone editor screenshots `e01` and `e02` now exist (Section 5).
- Section 16, prerequisite 0: done.

All testing used local representative fixtures, the production build on `localhost:3300` and the embedded local Postgres (`127.0.0.1:5491`, fresh `snap_rem` restored before every server suite). Browsers were headless Edge with every non-localhost request aborted. Test-environment logs are under `C:/Users/NateR/vericert-test-env/` (`rem/`, `rem2/`).

---

## 1. Corrections made after the report

Source-file identity: every file listed below was hashed when the final build was made (`rem2/final3-build-hashes.txt`). All of them matched again on 2026-12-18 before the remaining suites ran, so every result in Section 3 applies to the code now in the working tree.

### 1.1 Strength conflicts could be bypassed (CP1–CP2) — real defect, fixed

- **Found:** on the earlier build, a "documented association" cleared a genuine strength conflict (a printed "20 mg" against a 5mg / 5mg record). The record could then be approved (200) and published (200). STRENGTH run 1 on the old build: 18 passed, 11 failed (`rem2/strength-run1.txt`).
- **Fix:**
  - `src/lib/coa/strength.ts` (new) compares strengths by value.
  - `validate.ts`: a strength mismatch is a hard error with no `resolvedBy` bypass, and corrections are compared by value.
  - `types.ts`: adds `correctedValue`.
  - `admin.ts`: `resolve_identity` accepts a strength correction only as `extraction_incorrect`, only when the corrected strength is actually printed in the PDF, and only when it is compatible with the record.
  - `CertificatesPanel.tsx`: the identity resolver has a strength-specific branch.
- **Follow-up fix:** STRENGTH-UNIT run 1 found that the printed-in-PDF test squashed whitespace across lines (34/1). It was fixed; run 2 passed 35/35.
- **Test-side change:** the `t-coa-phase1-api.mjs` IDENTITY check had asserted the bypass worked. It now asserts the refusal (documented in the file).

### 1.2 Size limits: silent truncation replaced by refusals (CP3)

- **Before:**
  - Analytes beyond 80 per finding were **silently cut**.
  - Text fields were silently cut (for example printed result 80, analyte result 120, test result 200, source 600 characters).
  - Over-count components, measurements and findings were refused with a generic message that named no limit.
- **Now** (`src/lib/coa/limits.ts`, new):
  - Count limits: 100 components, 1,000 purity or quantity measurements, 1,000 findings, 1,000 analytes per finding, and a 4 MiB editor save.
  - Text limits: name 300, printed value 500, result 1,000, source 4,000 characters, and others.
  - Anything over a limit is **refused** with a 400 that names the limit and the actual count. Nothing is cut.
  - Extraction over a limit stores none of the structure, rather than a partial structure.

### 1.3 Vanguard date order (CP4)

DATES (16 checks) verifies the owner-authorized month-first (MDY) order on the local fixture laboratory:

- Date Tested and Date Issued are resolved independently.
- Conflicting dates are left empty and listed for review.
- Unconfigured and multi-laboratory documents never inherit Vanguard's order.

Same-document evidence inference was kept and is disclosed. **The production laboratory setting was not touched.** It remains an owner action (Section 6).

### 1.4 AI extraction path (CP5)

AI-GATE (24 checks) exercises fallback, the grounding gate and the merge with the deterministic reader against a **mock** provider on `127.0.0.1` with a dummy key. No request left the machine. `.env.local` contains a non-empty `ANTHROPIC_API_KEY`; only its presence was checked, and it was never read or used. **A live AI call remains unverified.**

### 1.5 Continued analyte panels lost data (CP6) — real defect, fixed

- **Found:** INTEGRITY run 1 (13 passed, 6 failed) showed that an analyte panel continued on the next page lost rows **silently**: 90 of 125 analytes kept. Probes (`rem2/probe-continuation.mjs`, `probe-case4.mjs`) found four shapes:
  1. a repeated analyte header on the next page;
  2. no header on the next page;
  3. an analyte table under an unrecognised test (the "unrecognised group" handling had never been implemented);
  4. the gate skipping a duplicate finding together with its analytes.
- **Fix:**
  - `structured.ts`: section and analyte-table carry-over across pages, footer-panel detection, orphan-analyte attachment.
  - `extract.ts`: duplicate-finding analyte merge.
- **Coverage:** new CONT-UNIT suite (12 checks). Run 1 was 10/1; that run revealed shape 4, which was then fixed.

### 1.6 Unitless quantity (CP8) — real defect, fixed

ACCEPT run 1 (46 passed, 1 failed) found that a quantity printed without a unit was accepted as mg. Fixed in `measurements.ts`; ACCEPT now passes 47/47.

### 1.7 Single-run table rows (found in regression) — real defect, fixed

The void regression run "final2" found that a table printed as a single text run with "|" separators lost every finding (P1-API and P1-UI crashed; MAT-EDIT 79 passed, 1 failed). Fixed in `layout.ts` (`linesFromItems`). P1-API also needed a test-side field rename to `purityData`, justified in the test file. After the fix: MAT-EDIT 87/87, P1-API 169/169.

### 1.8 Files changed by the final corrections

- **Changed:** `src/components/executive/CertificatesPanel.tsx`, `src/lib/coa/admin.ts`, `extract.ts`, `types.ts`, `validate.ts`, `layout.ts`, `measurements.ts`, `structured.ts`.
- **New:** `src/lib/coa/strength.ts`, `src/lib/coa/limits.ts`.
- **Unchanged:** the remediation migration `scripts/coa-remediation.mjs`. The production migration step in the report's Section 16 stands as written.

Working tree against `b688b4f`: 11 tracked files changed (+1,295 / −221), plus the untracked new modules listed in `git status`.

---

## 2. Static checks (final tree, 2026-12-18)

| Check | Result | Log |
|---|---|---|
| `npx tsc --noEmit -p .` | exit 0, no errors | `rem2/cp9-tsc.txt` |
| `npx eslint src scripts` | **0 errors, 8 warnings.** All 8 are pre-existing, in files this work did not touch (`stage3-tests/t-live-signed-out.mjs`, `templates/route.ts`, `OrderStatusLookup.tsx`, Alerts, Customers, Financials, Forecasting and Ledger panels) | `rem2/cp9-eslint-src.txt` |
| `next build` | build `bcvcKcZLQysUz8U86vS7V` succeeded | `build-final2.log` and later |

---

## 3. Final regression — complete, on build `bcvcKcZLQysUz8U86vS7V`

Each server suite ran alone, through `p1-app-one.sh`:

1. take a lock;
2. restore fresh `snap_rem`;
3. start the production server on :3300;
4. run the suite;
5. stop the server and the test-profile Edge processes.

### 3.1 Pure suites (no server; re-run 2026-12-18 on the final source)

| Suite | Result |
|---|---|
| COA-UNIT | 169 / 169 |
| REM-UNIT | 144 / 144 |
| STRENGTH-UNIT | 35 / 35 |
| CONT-UNIT | 12 / 12 |
| ACCEPT | 47 / 47 |
| AI-GATE (mock provider) | 24 / 24 |

### 3.2 Migrations and data (2026-12-17, final3 sequence)

| Suite | Result |
|---|---|
| MIG | 35 / 35 |
| R1-MIG | 44 / 44 |
| CC1-MIG | checks passed |
| LOT-MIG | 25 / 25 |
| CC2-MIG | checks passed |
| P1-MIG | 22 / 22 |
| P1-APPLY | checks passed |
| ENGINE | 125 / 125 |
| REM-MIG | 34 / 34 |
| REM dry run | exit 0 |
| REM-APPLY | checks passed |

### 3.3 Application, API and browser suites

| Suite | Result | When |
|---|---|---|
| A (API) | 143 / 143 | 12-17 |
| UI | 43 / 43 | 12-17 |
| S2 | 35 / 35 | 12-17 |
| REG | 36 / 36 | 12-17 |
| B (payment simulation) | 40 / 40 | 12-17 |
| R1-APP | 66 / 66 | 12-17 |
| R1-UI | 58 / 58 | 12-17 |
| V2-UI (original) | 103 / 105: the 2 date-dependent checks, see 3.4 | 12-17 |
| V3 (original) | 180 / 182: the 2 date-dependent checks, see 3.4 | 12-17 |
| V3-SIGNED-IN | 15 / 15 | 12-17 |
| CERTS | 56 / 56 | 12-17 |
| LOT-REL | 34 / 34 | 12-17 |
| P1-API | 169 / 169 | 12-17 |
| P1-UI | 30 / 30 | 12-17 |
| MAT-EDIT | 87 / 87 | 12-17 |
| REM-API | 81 / 81 | 12-17 |
| REM-UI | 26 / 26 (screenshots r01–r20 regenerated) | 12-17 |
| STRENGTH | 29 / 29 | 12-17 |
| **STRENGTH-UI** | **20 / 20** | 12-18 |
| **LIMITS** | **29 / 29** | 12-18 |
| **DATES** | **16 / 16** | 12-18 |
| **INTEGRITY** | **19 / 19**: all 125 analytes kept through extraction, save and re-extraction; NDs never 0 | 12-18 |
| **V2-UI, date copy** | **105 / 105** | 12-18 |
| **V3, date copy** | **182 / 182** | 12-18 |
| **EDITOR-SHOTS** (new, CP9) | **11 / 11** (run 2) | 12-18 |

**Result: no failures on the final build** other than the 2 + 2 pre-existing date-dependent checks in the original V2-UI and V3 suites. The date copies show those same checks passing.

### 3.4 The date-dependent checks

The original V2-UI and V3 fixtures pin `estimated_available_on = 2026-12-15`, which is now in the past, so the storefront correctly stops showing the estimated date. The copies `rem2/t-visual2-ui-datevariant.mjs` and `rem2/t-visual3-ui-datevariant.mjs` differ from the originals **only** in that date (2027-12-15). This was verified with a normalised `diff`. They pass every check, including "estimated date shown from the strength record" and "date on its own line" on desktop and phone. The originals were **not** changed: updating a pinned test date is a test-author or owner decision. Unrelated to certificates.

### 3.5 Failed or void runs (disclosed)

- **Regression "final2"** (build `k0wOOPt3…`) is void. It found the defect described in 1.7.
- **Regression "final3"** was killed twice by Claude Code's low-memory reaper (8 GB machine), together with the Postgres shim: on 12-17 during V3, then after STRENGTH-UI.
  - The STRENGTH-UI run on 12-17 crashed after 2 passing checks ("detached Frame", ~520 MB free). It is recorded as a failed run and was superseded by 20/20 on 12-18.
  - A 12-18 10:50 attempt left an empty LIMITS log (killed before any output). Superseded.
- **EDITOR-SHOTS run 1** was 10 passed, 1 failed. The failure was my own expectation: the upload route returns 201 Created and the check expected 200. The check now accepts 200 or 201. Run 2: 11/11 (`rem/final4-editor-shots-run1.txt`, `-run2.txt`).
- **A first launch of the pure suites on 12-18** omitted the `--import ./ts-hooks.mjs` loader and failed at module resolution before any check ran. Re-launched correctly: results in 3.1.

---

## 4. Test-side changes (test environment only, not in the repository)

- `t-coa-phase1-api.mjs`: the IDENTITY check now asserts refusal of the strength bypass, and the field is renamed to `purityData`. Both are justified in the file.
- `t-coa-strength.mjs`, `t-coa-strength-ui.mjs`, `t-coa-strength-unit.mjs`, `t-coa-limits.mjs`, `t-coa-dates.mjs`, `t-coa-ai-gate.mjs`, `t-coa-integrity.mjs`, `t-coa-continuation-unit.mjs`, `t-coa-acceptance.mjs`: new suites for the corrections.
- `rem2/t-visual2-ui-datevariant.mjs`, `rem2/t-visual3-ui-datevariant.mjs`: date copies (Section 3.4).
- `t-coa-editor-shots.mjs` (new, CP9): desktop and phone editor screenshots with overflow checks.

---

## 5. Screenshots (`docs/certificates-phase1-remediation/`, untracked)

| File | Shows | Build |
|---|---|---|
| `r01`–`r20` | As in report Section 13 | **final** (regenerated 12-17 17:52) |
| `r18-private-preview.png` | Private preview: analytes now read `ND (LOQ 0.01 ppm)`, with no unit after "ND" and the unit on the LOQ; calculated 30.77 mg total labelled | **final** |
| `s01`–`s04` | Strength conflict: no association possible; correction refused; correction entry; corrected | **final** (12-18) |
| `e01-editor-desktop.png` | Full record editor, 1440 px: blend fixture, analyte panels expanded (1361 × 4224 CSS px) | **final** (12-18) |
| `e02-editor-phone.png` | Full record editor, 390 px phone **emulation** (not a device), same record (358 × 11527 CSS px, rendered at 2×) | **final** (12-18) |

`INDEX.md` (written by REM-UI) lists r01–r20. The s and e files are listed here.

Measured on `e01`/`e02` (EDITOR-SHOTS):

- no horizontal page overflow (1425 ≤ 1440; 390 ≤ 390);
- the editor fits the viewport (x 32 + 1361 of 1440; x 16 + 358 of 390);
- no editor element runs past the right edge;
- the purity, quantity, totals and findings sections render;
- no page errors;
- nothing published.

**Cosmetic observations on the phone layout (not fixed, no code changed):**

1. The placeholder "Which line the extraction took instead" is cut off in the strength-correction input at 390 px.
2. Long analyte names are clipped inside their inputs ("Dichlorometha…"). The value is complete and scrolls within the field.
3. On both desktop and phone, analyte unit and LOQ inputs show no label once filled: the LOQ reads as a bare number such as "3.7". Column headers or visible labels would make them clearer.

These are owner or design decisions for a later pass. None affects stored data.

---

## 6. Still unverified or deferred

Carried forward from the report:

- **The exact original audit PDFs** were not extracted. They aren't available locally, and production access is not authorized. All evidence uses representative fixtures.
- **A live AI-assisted extraction call** is unverified (mock provider only).
- **Vanguard MDY in production:** the setting is applied only to the local fixture laboratory. Setting it in production is an owner action after deployment.
- **Phone** results are 390 px emulation, not a physical device.
- **No signed-in live (production) checks** were done, by authorization.
- **Original V2-UI / V3 pinned date** (Section 3.4): owner or test-author decision.
- Phases 2 and 3 were not started.

---

## 7. Release readiness (updates report Section 16)

**Prerequisite 0 (complete the final regression on the final build, regenerate r18) is done.** The code is technically ready for owner review. It is **not** committed, pushed or deployed. The remaining order is unchanged:

1. Owner review of the report, this addendum and the screenshots (including `e01`/`e02`), plus an exact-PDF check in a local or preview environment (not production).
2. Owner decisions:
   - the Vanguard date order in production;
   - any product-specific maxima from the production dry run;
   - whether AI-assisted extraction is enabled;
   - optionally, the cosmetic phone items in Section 5.
3. Authorization to commit and push.
4. Production migration: `node scripts/coa-remediation.mjs` (dry run, review), then `--apply`, **before** deploying the code.
5. Deployment, then signed-in owner checks using test records only (never published).
