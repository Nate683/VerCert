# VeriCert — Certificates Phase 1: Completion Report

> **Final status (2026-12-09): see §40.20, the Final Verification Addendum at the end of this report.** It supersedes
> every earlier test total, acceptance classification and deployment-readiness statement below.

**Executive Office Certificates and the shared certificate data foundation**

| | |
|---|---|
| Date | 2026-12-03, finalized 2026-12-04 |
| Status | **Local implementation and testing complete, with ONE OPEN DEFECT (§40.19). Stopped for owner review.** |
| Commits, pushes, deployment | None |
| Production | Not accessed in any way |

Evidence labels used below:

| Label | Meaning |
|---|---|
| **[TESTED]** | Verified by a suite run against the current working-tree code; the suite and its count are named (provenance in §40.12) |
| **[CODE]** | Established by code inspection only |
| **[UNVERIFIED]** | Can't be confirmed locally (production data, the live AI service, real laboratory PDFs) |
| **[DEFERRED]** | Assigned by the owner to Phase 2 or Phase 3 |

---

## 40.1 Executive summary

**Objective.** Complete the Executive Office Certificates workflow and build one inventory-independent certificate data
foundation for the three customer-facing experiences, without changing them yet.

### Work completed

- **The four operations:** New Lot, Replace Existing COA, Add Historical Lot and Add Retest. Each records its entry kind
  and is enforced on the server.
- **Certificate-side inventory dependencies removed** (Conflict E):
  - the `lot_not_in_catalog`, `inventory_lot_mismatch` and `availability_mismatch` findings;
  - `lotAvailability()`, and the stock read in search;
  - the Inventory Availability selector, and the "Historical lot (sold out / disposed)" control.
- **Strength validation uses the permanent ID** (Conflict G). Renaming a strength no longer raises "unknown size".
- **Corrected reports** use a pending revision that can carry a new report number, URL and PDF. The revision has its own
  review and its own laboratory-link confirmation, and is published atomically. The published version stays public
  until then (Conflict H).
- **Laboratory-link confirmation** is bound to the URL, the report number and the PDF's SHA-256. It is **not** bound
  directly to the laboratory identity: see §40.17.2, a discrepancy with §15.4. The automated CHECK LINK and its
  server-side page fetch are removed.
- **Published laboratory links are protected** from ordinary laboratory-settings edits. A deliberate security withdrawal
  is available, and it shows the independent record as "unavailable" rather than silently hiding it.
- **Chronology:**
  - a late historical entry orders by its effective date and is refused if it would become current;
  - a 12-calendar-month Central Time window, with exact-lot access beyond it;
  - grouping by permanent strength ID.
- **Lot-level cap and crimp colors:** a preset list or a validated custom swatch.
- **Laboratory quality alerts** are worded for certificates, not inventory. They are raised at review, before
  publication. A distinct later failure is alerted again; an earlier acknowledgment never suppresses it. Laboratory
  failures and VeriCert-criteria results are kept apart.
- **Identity conflicts** (printed compound, strength or lot) are hard requirements. They are resolved with an explanation
  and audited; they can never just be acknowledged.
- **Date discrepancies** (a test date after the issue date, a future date) are advisory.
- **Withdrawal** and deletion of a published certificate require a reason.
- **Extraction:** a context check against accreditation numbers, label/nominal amounts, specifications and truncated
  identifiers; test tables read through their header row; structured findings; and a Re-extract PDF action that never
  overwrites hand-entered values without an explicit choice.
- **The shared contract** (`lib/coa/contract.ts`), a protected PDP-data preview, and a protected executive-only contract
  endpoint.
- **One additive, certificate-only migration**, `scripts/coa-phase1.mjs`. It has been tested only on disposable local
  databases.

### Bugs found by Phase 1 testing and fixed

1. **Unchanged saves looked like edits.** Postgres `jsonb` reorders object keys, so an unchanged Save would have looked
   like an edit to the test results. That would have reopened review, or created a spurious pending revision on a
   published report. Fixed with `same-value.ts`; covered by a unit test and an API regression check.
2. **Migration precondition order.** The migration would have crashed, instead of stopping cleanly, if
   `coa_records.strength_id` were missing. Fixed and tested.
3. **Missing laboratory provenance.** A laboratory matched by its name in the PDF was reported as "not found". It now
   carries its source line.
4. **Invisible text in the preview.** "Not recorded" for a missing color didn't show on the light preview background.

### Open defect found during finalization (not fixed — §40.19)

- **Where:** the Phase 1 public-warning data (`warnings[].result`).
- **What:** it places a published certificate's printed analytical value (e.g. "77.77%") in the public
  `/lot/<lot>` page data and the public search JSON. Nothing renders it, but it is in the data.
- **Why it matters:** this breaks the existing rule that public verification surfaces carry no analytical values.
- **How it was found:** 2 failed checks in the existing `t-certs` suite. Root cause reproduced and confirmed.
- **Status:** application code changes were not authorized in finalization. **This must be fixed before deployment.**

### Existing functionality preserved

- The Phase 5 release gate, the reconciliation-lot rule and the lot alerts.
- The order-history certificate links.
- The catalog "Published certificate" indicator and the live product-page selection (unchanged until Phases 2 and 3).
- Every public layout.
- The published predicate, unchanged in meaning.

### Local verification

- **Total: 1,382 checks executed, 1,380 passed, 2 failed, 0 skipped**, across 20 suites (§40.12).
- **Phase 1 suites:** all pass — unit 162, migration 21, API 130, browser 27.
- **Existing regression suites:** 1,040 / 1,042 pass. Both failures are the open defect above.
- **Static checks:**
  - TypeScript: 0 errors.
  - ESLint (project files): 0 errors, 9 warnings — 1 in a Phase 1 test file, 8 pre-existing.
  - Production build: succeeds.

**Before any deployment:**
1. Fix the open defect (§40.19), under a separate authorization.
2. The owner reviews this report and the screenshots.
3. The owner separately authorizes a production dry run of `scripts/coa-phase1.mjs`, its application, and a deploy
   (§40.18).

**Stopping point:** STOP after this report. Phase 2 and Phase 3 have not been started.

---

## 40.2 Repository state

### Start

- `master` @ `1b58a39b80eccd2e804ad11c47c4f05c7f40eb9f`, the assessed revision. No new commits.
- Pre-existing modifications:
  - `scripts/stage3-tests/t-refinements-app.mjs`, `t-refinements-mig.mjs` and `t-refinements-ui.mjs`: the Package 1
    catalog-drift fixes (§40.3);
  - untracked `VeriCert_Group_2_Audit_Report.txt` (untouched);
  - untracked `VERICERT_CERTIFICATE_ARCHITECTURE_READ_ONLY_ASSESSMENT.md`.

### Final

| Group | Files |
|---|---|
| Pre-existing (unchanged by Phase 1) | the three `t-refinements-*` files; `VeriCert_Group_2_Audit_Report.txt`; the assessment |
| Phase 1, modified | 19 files (§40.5) |
| Phase 1, deleted | `src/lib/coa/url-check.ts`, `src/lib/coa/lab-record-rules.ts` |
| Phase 1, new | 9 source files, 1 migration, 8 test files, `docs/certificates-phase1/` (26 screenshots + INDEX.md), this report |

- Nothing is staged.
- A `git rm --cached` was run by mistake on the two deleted files, and was immediately reverted with
  `git reset -- <paths>`. The index is clean.
- **Finalization changed no application, test or migration file.** It changed only this report.
- **Local helper scripts** were written outside the repository, in `C:\Users\NateR\vericert-test-env\`:
  - `p1-run-one.sh` (runs one suite);
  - `p1-lot-peek.mjs` (diagnostic);
  - `p1-eslint-summary.mjs`.

---

## 40.3 Regression baseline

**The 11-30 local run was incomplete.** `run-all-r1fix.txt` shows the local Postgres died partway through:
- the V2, V3 and V3-signed-in suites crashed;
- `t-certs` and `t-lot-release-ui` never ran (their logs dated from 11-29).

That run was not used.

### The 20 Package 1 failures

The pre-existing working-tree edits to the three Package 1 suites were inspected and verified against the local test
catalog (`snap_post3` / `snap_cc2`, a read-only copy of production taken 2026-11-29):

| Correction | Verified against | Defensible? |
|---|---|---|
| TB-4 expectations → "TB-4 (Full Length)" (blend strings, GLOW/KLOW/WOLVERINE) | `products.name` for `tb-4` = "TB-4 (Full Length)" | Yes: owner rename, already in production |
| GHK-Cu CAS search → `89030-95-5` | `products.cas_number` for `ghk-cu` = `89030-95-5` | Yes |
| Migration test: `prePackage1()` restores tb-4 `alternate_names = NULL` and the CJC name "CJC-1295 without DAC" / alternates NULL before each dry run and apply | Exactly the "from" values in `scripts/refinements1-blends.mjs` (`CJC.from`, the TB4 alternate check) | Yes: a deterministic pre-migration fixture (§6.1), not an edited expectation |
| Rename test renames to a temporary name and restores the name it found | Previously it restored plain "TB-4", which itself caused the browser-suite drift | Yes |

No expectation was weakened, and no test was removed or skipped.

### Baseline run (pre-Phase-1 build, `run-all-p1-baseline.txt`, 2026-12-03 ~15:00)

- **Result: 1,042 passed, 0 failed.**
- One environmental crash first: `t-ui` stopped at check 22, for two reasons:
  - the test typed into the "Receive lot" form before it rendered (`t-ui.mjs:175`, no wait after the click);
  - leftover headless Edge processes from the 11-30 crash still held its profile.
- After stopping those processes, `t-ui` reran on the same build: 43/43 (`log-ui-rerun.txt`). It is counted once.
- **Phase 1 test-robustness fix:** `t-ui.mjs` now waits for the form before typing. This is timing only; no assertion
  changed.

### Build

The first production build (12-03) failed transiently. Turbopack reported "next/font/google queries have exactly one
entry", with 16 errors, one per Playfair Display source. The identical code built cleanly minutes later.

**This is environmental: no code changed between the two builds.**

---

## 40.4 Existing architecture preserved and reused

| Kept | Notes |
|---|---|
| `coa_records`, `coa_lots`, `coa_files` | PDFs stored byte-for-byte with SHA-256 integrity, duplicate detection, size/page limits, sanitized names |
| `coa_revisions` | The pending-revision mechanism, extended rather than replaced |
| `coa_audit`, `logActivity` | Unchanged infrastructure; new events added |
| `coa_inventory_alerts` | Reused for laboratory quality alerts (reworded) |
| `coa_laboratories`, `coa_acceptance_criteria` | Thresholds untouched |
| Extraction | The grounding gate, the AI/rules split and `manual_fields` |
| Workflow and routes | The draft → review → confirm → acknowledge → approve → publish workflow, executive-only routes, `PUBLISHED_WHERE` |
| Public search and pages | Search matching, `/lot/[lot]`, the public PDF route (`no-store`), the `CertificateResults` component |

**No new table, administrative tab or parallel workflow was created.**

---

## 40.5 Exact changed files

| File | Change | Reason | Protected functionality affected |
|---|---|---|---|
| `src/lib/coa/types.ts` | New record fields (link SHA, verification disabled, entry kind, identity resolutions, `fileSha`); lot fields (strength, effective date, colors); `TestResult` structure (numeric, unit, qualifier, limit, reported status, source); contract fields on `PublicReport`/`PublicLot`/`CertificateGroup`; `LotAvailability` removed | Decisions 4, 6, 7, 11, 12, 16, 17; §29 | None |
| `src/lib/coa/store.ts` | Reads join the PDF SHA; new columns mapped; `ensureLot` takes strength and effective date; `getLot`, `setLotColors`, `setLotEffectiveDate`, `correctedRecordIds`, `disableVerificationLinks`; `listAudit` includes lot-level and laboratory-security events | Same | `PUBLISHED_WHERE` unchanged (column-qualified only), with a cross-reference note |
| `src/lib/coa/admin.ts` | Rewritten workflow: the 4 operations, catalog-identity-only context, corrections with their own confirmation, re-extract and accept, identity resolution, lot colors and effective date, reworded alerts (raised at review), withdrawal/delete reasons, laboratory-host helpers; CHECK LINK removed | Decisions 4–22 | None (no inventory read or write) |
| `src/lib/coa/validate.ts` | Inventory findings removed; strength by permanent ID; identity conflicts hard but resolvable; date findings advisory; link confirmation requires the PDF SHA; lot uniqueness, entry-kind and historical-placement rules | Decisions 4, 10, 11, 14, 17; Conflict G | None |
| `src/lib/coa/criteria.ts` | Evaluates against the strength's current label | Rename safety | Thresholds unchanged |
| `src/lib/coa/extract.ts` | `contextCheck`, `boundedIn`, supplier-lot refusal, purity qualifier, header-mapped test tables, `parseFinding`, reported status; AI prompt and schema gain limit/status and the distinctions | §14 | None |
| `src/lib/coa/chronology.ts` | Effective ordering date; `applyWindow`; lot metadata on groups | Decisions 7, 8 | None |
| `src/lib/coa/search.ts` | Grouping by permanent strength ID; window and exact-lot options; lot/report contract fields; findings only in the product-page projection | §27 | Live search unchanged (no window passed). **See §40.19 (warnings data).** |
| `src/lib/coa/public.ts` | `withStock` and `lotAvailability` removed; `publicLabLink` (explicit unavailable state); `toSearchable` carries corrected/revision/warnings; preview moved out | Decisions 4, 12 | `strengthCertificates` / `certifiedStrengthIds` (FIFO) deliberately unchanged (Phase 3 / Phase 2) |
| `src/lib/coa/verification-url.ts` | Comment corrected (no server check) | Decision 11 | Rules unchanged |
| `src/lib/coa/url-check.ts` | **Deleted** | Decision 11 (only caller was CHECK LINK) | None |
| `src/lib/coa/lab-record-rules.ts` | **Deleted** | Decision 11 (only used to word the check's result) | None |
| `src/lib/coa/contract.ts` | **New:** `strengthCertificateView`, `exactLot`, `currentReportRevision`, `previewForRecord` | §27, §30 | None |
| `src/lib/coa/report-view.ts` | **New:** `revisionOf`, `reportWarnings`, `reportFindings` | §27, §29 | **Source of the §40.19 defect** (`reportWarnings` includes `result`) |
| `src/lib/coa/colors.ts` | **New:** preset colors and swatch validation | Decision 16 | None |
| `src/lib/coa/central-time.ts` | **New:** America/Chicago dates and the window start | Decision 8 | None |
| `src/lib/coa/same-value.ts` | **New:** key-order-independent comparison | Bug fix (§40.1) | None |
| `src/app/api/executive/certificates/route.ts` | Upload modes; Central-Time `serverToday` | Decision 6 | Executive-only (unchanged) |
| `src/app/api/executive/certificates/[id]/route.ts` | Actions list from `admin.ts`, action payloads, correction reason, delete reason, lot-aware audit | Decisions 6, 15 | Executive-only (unchanged) |
| `src/app/api/executive/certificates/[id]/preview/route.ts` | Returns the full preview (both projections and placement) | §30 | Executive-only |
| `src/app/api/executive/certificates/contract/route.ts` | **New**, executive-only: the contract, exact lot, report revision | §27 / §30.2 | Not public |
| `src/app/api/executive/certificates/settings/route.ts` | Laboratory-host protection; security withdrawal | Decision 12 | Executive-only |
| `src/components/executive/CertificatesPanel.tsx` | The 4 operations; strength by ID; inventory controls and CHECK LINK removed; identity resolver; re-extract and discrepancies; revision review and confirm; withdrawal with reason; per-alert acknowledgment; host protection | Decisions 6–22 | Executive Office layout and styles kept |
| `src/components/executive/CertificateLotDetails.tsx` | **New:** cap/crimp picker with swatches; effective date | Decisions 7, 16 | None |
| `src/components/executive/CertificatePreviewDialog.tsx` | **New:** protected preview (verify layout + provisional PDP data + placement) | §30 | None |
| `src/components/verify/CertificateResults.tsx` | A marked provisional data strip shown **only when `group.preview`** (admin preview) | §30.2 | Public *rendering* identical (`preview` never set publicly); the groups passed to it now carry the new data fields (§40.19) |
| `src/components/verify/CertificateActions.tsx` | "Independent verification … currently unavailable" text **only** when a link is disabled for security | §16.2 | No visible change unless a domain is withdrawn |
| `scripts/coa-phase1.mjs` | **New** migration (§40.8) | §32 | Fingerprints inventory, orders and `vc_lot_update` (unchanged) |
| `scripts/stage3-tests/t-coa-unit.mjs`, `ts-hooks.mjs`, `coa-fixtures.mjs`, `pdf-fixture.mjs`, `extraction-compare.mjs`, `t-coa-phase1-mig.mjs`, `t-coa-phase1-api.mjs`, `t-coa-phase1-ui.mjs` | **New** tests and synthetic fixtures | §37 | Local only |
| `scripts/stage3-tests/run-all.sh` | Adds the Phase 1 suites; every app suite now runs on `snap_p1` (= today's production state + the Phase 1 migration) | §38 | No protected test changed |
| `scripts/stage3-tests/t-ui.mjs` | Waits for the receive form (timing only) | Baseline crash | No assertion changed |
| `docs/certificates-phase1/` | 26 screenshots + INDEX.md | §39 | — |

---

## 40.6 Owner decisions 1–22

| # | Implemented behavior | Code | Evidence | Deferred / limitation |
|---|---|---|---|---|
| 1 Inventory safeguards | `vc_lot_update`, the reconciliation rule, `lot_certificate_alerts`, `releaseBlock`, `syncLotCertificateAlerts` untouched. Certificates read no inventory. | `public.ts` / `admin.ts` (no inventory import except legacy FIFO functions) | [TESTED] P1-API "PROTECTED" (release allowed with a cert, refused without, alert raised); P1-MIG `vcLotUpdate`/`inventoryLots` fingerprints equal; LOT-MIG 25/25, LOT-REL 34/34 | — |
| 2 Order links | `lib/orders/lots.ts` untouched; it reads `publishedStrengthLots` (unchanged) | — | [TESTED] CERTS order checks all pass (order detail, account history, no link without a cert, legacy orders, display-only) in the 54/56 run; P1-API predicate equality | Order emails excluded (§35) |
| 3 Catalog indicator | Unchanged | `public.ts` `certifiedStrengthIds` | [TESTED] CERTS indicator checks all pass (catalog API, dropdown, overlay, phone, shop cards, rename) | **[DEFERRED]** Phase 2 |
| 4 No certificate-side inventory | Findings, selector, checkbox, `lotAvailability` and the search stock read removed; legacy columns left in place | `validate.ts`, `admin.ts` `context()`, `public.ts` | [TESTED] UNIT "no inventory finding"; P1-API "INDEPENDENCE" (5 inventory states identical); P1-UI "no inventory controls" | Legacy columns (`inventory_status`, `historical`, `disposition_on`, `inventory_lot`) remain, unused |
| 5 Quality alerts | "LABORATORY QUALITY ALERT — FAILED TEST RESULT" or "— OUTSIDE VERICERT ACCEPTANCE CRITERIA". Laboratory and criteria findings kept apart. Raised at review and publication. A distinct later failure raises a new alert. Acknowledgment needs a note and changes nothing. | `admin.ts` `raiseQualityAlert` | [TESTED] P1-API "FAILED RETEST", "ALERT" (incl. "a distinct later failure is alerted again", "earlier acknowledgment kept") | Alerts raised before Phase 1 keep their stored reason; the UI shows them with the new wording |
| 6 Four operations | `mode` on upload; Replace = POST to the exact record; entry kind stored and validated | `admin.ts` `uploadCertificate` / `uploadCorrection`; `validate.ts` | [TESTED] P1-API (each operation), P1-UI (forms) | — |
| 7 Chronology | First entry is immutable; `effective_ordering_at` only through Add Historical Lot or an audited correction; corrections and retests never move a lot | `chronology.ts`, `store.ts` `ensureLot` | [TESTED] UNIT chronology; P1-API RETEST / CORRECTION / HISTORICAL | — |
| 8 12-month window | Central calendar, no count limit, current always kept, exact lot reaches older lots | `central-time.ts`, `chronology.ts` `applyWindow`, `search.ts`, `contract.ts` | [TESTED] UNIT window/DST/leap year; P1-API WINDOW | **The live public search does not apply the window yet** (Phase 2 switches it); the contract and windowed search are ready |
| 9 Default report | The newest testing date; a failure is never replaced by an older pass | `chronology.ts` `orderReports`, `search.ts` `defaultReportId` | [TESTED] UNIT; P1-API "default report = the failed retest" | — |
| 10 Unique lots | A lot belongs to one strength: hard `lot_identity_conflict`; `coa_lots.strength_id` | `validate.ts` | [TESTED] UNIT; migration backfill flags conflicts | — |
| 11 Manual confirmation | CHECK LINK and the page fetch removed; confirmation bound to URL, report and PDF SHA; reconfirmation on any change to those | `admin.ts` `confirm_link`, `validate.ts` `linkConfirmed` | [TESTED] UNIT; P1-API CONFIRM, "NEW PDF with the SAME report number"; P1-UI | **Not bound directly to the laboratory.** A laboratory change doesn't require reconfirmation (§40.17.2): **a discrepancy with §15.4** |
| 12 Link protection | A host edit that breaks published links → 409 with the list; security withdrawal disables links with reason, actor and time; "unavailable" shown | `settings/route.ts`, `admin.ts` `affectedByHostChange` / `withdrawLabDomain`, `public.ts` `publicLabLink`, `CertificateActions.tsx` | [TESTED] P1-API LAB HOSTS; P1-UI host protection | No network validation of domains (as required) |
| 13 Workflow | Save draft, Mark reviewed, Confirm link, Acknowledge findings, Approve, Publish; one administrator may do every step | `CertificatesPanel.tsx`, `admin.ts` | [TESTED] P1-API GATE; P1-UI | Approve wording: "authorizes publication; not a statement that every finding passed". Corrected revisions have **no separate Approve** (§40.17.1) |
| 14 Dates | `date_order` and `future_*` advisory; invalid formats are still errors | `validate.ts` | [TESTED] UNIT | — |
| 15 Withdrawal | Reason required; private evidence kept; the next lot becomes current; within a lot, the next published report becomes the default; an exact lookup never substitutes | `admin.ts` `unpublish` / `removeRecord` | [TESTED] P1-API WITHDRAW, and "WITHDRAW of a lot's default report: the lot's remaining published report becomes its default" | The code can't judge a reason's legitimacy; the UI states the rule |
| 16 Cap/crimp | Lot-level, preset or validated custom swatch, never guessed; changing a recorded value needs a reason | `colors.ts`, `CertificateLotDetails.tsx` | [TESTED] UNIT colors; P1-API COLORS; P1-UI custom swatch | Final color vocabulary for owner review (§40.17) |
| 17 Identity | Printed compound/strength/lot conflicts are errors; resolved with a note (extraction incorrect / documented association); audited | `validate.ts`, `admin.ts` `resolve_identity` | [TESTED] UNIT; P1-API IDENTITY; P1-UI | — |
| 18 Failed retest before publication | Alert at review; stays private; the existing publication is unchanged | `admin.ts` `mark_reviewed` | [TESTED] P1-API | — |
| 19 Data preservation | Additive migration; exact-only backfill; conflicts flagged; the KPV test record keeps its test flag | `coa-phase1.mjs` | [TESTED] P1-MIG 21/21 | **[UNVERIFIED]** production dry run (production has 1 record; local has 0) |
| 20 Preview | Protected preview of drafts, corrections, retests, historical and synthetic records: public layout + provisional PDP data + placement | `contract.ts` `previewForRecord`, `CertificatePreviewDialog.tsx` | [TESTED] P1-API PREVIEW; P1-UI | Final visuals in Phases 2/3 |
| 21 Extraction | See §40.9 | `extract.ts`, `admin.ts` | [TESTED] UNIT, compare script, P1-API | Live AI path **[UNVERIFIED]** |
| 22 Corrected notation | `corrected: true` in the contract; preview shows "Corrected Laboratory Report"; the obsolete version stays private | `store.ts` `correctedRecordIds`, `search.ts` | [TESTED] P1-API CORRECTION | Public display **[DEFERRED]** |

---

## 40.7 Assessment conflicts A–H

| Conflict | Status after Phase 1 |
|---|---|
| **A** Order links | **Preserved** as approved (decision 2). Unchanged code; all CERTS order checks pass on `snap_p1`. |
| **B** PDP FIFO | **Correct chronological contract established** (`strengthCertificateView`: no FIFO, tested identical across 5 inventory states). **The live product page still uses FIFO selection and "You'll receive lot X"**; this is **not resolved** and is assigned to Phase 3. |
| **C** Inventory-side gate and alerts | **Protected**: not modified. Compatibility tested (release allowed/refused, alert raised, published predicate equal). |
| **D** Indicator | **Deferred** to Phase 2. Unchanged and still FIFO-based, so **not inventory-independent**. |
| **E** Certificate-side inventory | **Resolved** (decision 4). |
| **F** Alert wording | **Resolved** (decision 5). |
| **G** Strength by ID | **Resolved.** After a rename: no "unknown size", nothing unpublished, current name shown (P1-API RENAME). |
| **H** Corrections | **Resolved.** New report number/URL/PDF go through a pending revision with its own confirmation; atomic publication; the published version is untouched until then. No separate Approve for the revision (§40.17.1). |

---

## 40.8 Database changes — `scripts/coa-phase1.mjs` (not run against any persistent database)

### Columns added (nullable, no defaults)

**`coa_records`:**
- `link_confirmed_file_sha` TEXT
- `verification_disabled_at`, `verification_disabled_by`, `verification_disabled_reason` TEXT
- `entry_kind` TEXT, with CHECK `new_lot | historical_lot | retest`
- `identity_resolutions` JSONB

**`coa_lots`:**
- `strength_id` → `product_strengths(id)` ON DELETE RESTRICT, plus the partial index `coa_lots_strength`
- `effective_ordering_at`, `effective_reason`, `effective_set_by`, `effective_set_at`
- `cap_color`, `cap_swatch`, `crimp_color`, `crimp_swatch`, with CHECKs: the swatch is `#rrggbb`, and a name always has
  its swatch
- `metadata_updated_at`, `metadata_updated_by`

**`coa_revisions`:** no schema change. A revision's own confirmation lives in its patch JSON.

**Not added:** a laboratory column on the confirmation (§40.17.2).

### Preservation

Every pre-existing column of every certificate table is fingerprinted before and after, along with:
- `coa_files` (including the PDF bytes);
- `coa_audit`, revisions, alerts, laboratories, criteria and strengths;
- `inventory_lots`, `lot_certificate_alerts`, `orders`;
- the `vc_lot_update` source.

All must be unchanged, or the run reports CHECK FAILED.

### Backfill (exact only)

- `coa_lots.strength_id` is set only where every record of the lot that has a strength agrees on one strength.
- A lot whose records disagree is **not** linked. It is flagged `needs_review` with a `[coa-phase1]` note.
- Nothing else is inferred: no dates, colors, findings or confirmations.

### Procedure

1. Preconditions are checked first (the tables, `coa_records.strength_id`). A failed precondition is a clean STOP.
2. The dry run prints the state, fingerprints and per-lot decisions.
3. `--apply` runs in one transaction and then verifies itself.
4. `--rollback` refuses while any Phase 1 data exists (only the derivable lot strength is exempt) and gives the recovery
   instructions. Otherwise it drops the columns and clears only its own review flags.

### Disposable local tests

**`t-coa-phase1-mig.mjs`: 21/21** (run 12-03 16:39, on a fresh `snap_cc2`).

| First attempt | Fix | Final |
|---|---|---|
| Crashed: the migration read the column before checking it existed | Precondition order corrected | 21/21 |

Coverage:
- The precondition stops cleanly.
- The dry run writes nothing.
- **A statement failing mid-transaction leaves nothing behind.**
- Apply passes its checks; agreeing lot linked, conflicting lot flagged, no-strength lot left NULL.
- No value is invented; the protected objects are unchanged; the CHECK constraints refuse bad values.
- Re-running is a no-op.
- Rollback is refused while a cap color exists (and keeps it); a clean rollback restores everything; re-apply works.

**Dry run and apply on the production-equivalent snapshot** (`log-p1-dryrun.txt`, 12-03; `log-p1-apply.txt`, re-applied
in the 12-03 16:37 regression run):
- "Checks passed"; 0 lots linked; 0 flagged (the local copy has no certificate records);
- **the `vc_lot_update` fingerprint `cc566ef70a08…` is unchanged.**

### Production prerequisites (not performed)

1. Owner authorization.
2. A production **dry run**, expected to show:
   - 1 record (the KPV test record), with its lot either linked to KPV-10MG or left NULL if no `coa_lots` row exists;
   - 0 conflicts.
   - **[UNVERIFIED]**
3. Apply **before** the Phase 1 code is deployed: the code reads the new columns.

**No production migration was executed.**

---

## 40.9 Extraction accuracy

### Fixtures

**No genuine laboratory PDF exists in the repository or the test environment**, and the production third-party
certificate was not used.

The fixtures are **synthetic documents** in `coa-fixtures.mjs`. They copy real report *structures* with fictional
laboratories and values:
- an accreditation banner;
- a label claim beside the measured content;
- a specification before the result;
- a manufacturer lot printed before the client lot;
- a header-row test table;
- "Label: value" lines;
- an ambiguous date;
- "Not detected";
- a failed result with an inline limit.

The AI path was tested with **mocked** proposals through the same gate. **The live Anthropic call was not executed**
(no key in the test environment; no third-party documents sent).

### Before vs after

`extraction-compare.mjs` runs the extractor at `1b58a39` (before) and the working tree (after) on identical inputs.
Run 12-03; `extract.ts` unchanged since. Full table: `C:\Users\NateR\vericert-test-env\extraction-compare.md`.
**Before: 34 of 48 correct. After: 48 of 48.** This is on these fixtures only; it is not a general accuracy figure.

| Document | Field | Expected | Before | After | Resolution |
|---|---|---|---|---|---|
| FULL | lot | `VC-KPV-2611.A.2026` | `MFG-88120`, **INCORRECT** (manufacturer lot) | correct | supplier-lot context refused |
| FULL | purity | `99.62%` | `98.0%`, **INCORRECT** (specification) | correct | specification context refused |
| FULL | report no. | `NAS-2026-1104-17` | correct | correct | — (the accreditation `#4021.07.02` never taken) |
| FULL | measured quantity | `10.84 mg` | correct | correct | label claim kept as strength only |
| FULL | endotoxins | `< 0.5 EU/mg`, Pass, limit `≤ 5 EU/mg` | missing (table not read) | correct: 0.5, EU/mg, qualifier `<` | header-mapped table |
| FULL | sterility / fentanyl / heavy metals | No growth / Not detected / 2.1 ppm, Pass | missing | correct ("Not detected" → qualifier ND, **no number**) | header-mapped table |
| LINES | report no. | `WPT261101-4 016` | `7702.01`, **INCORRECT** (accreditation "Certificate No.") | correct | accreditation context refused |
| LINES | purity | `> 99%` | `99%`, **INCORRECT** (qualifier lost) | correct | qualifier kept |
| LINES | test date | — (`03/04/2026` ambiguous) | correctly empty | correctly empty, flagged "ambiguous" | — |
| LINES | measured quantity | — (only "LabSourced Quantity") | correctly empty | correctly empty | — |
| LINES | fentanyl | `Not Detected`, requires review | correct | correct + ND qualifier | never turned into a pass without a printed status |
| FAILED | endotoxins | `12 EU/mg`, limit `≤ 5 EU/mg` | `12 EU/mg; Limit: ≤ 5 EU/mg` (merged) | correct, limit split | limit parsing |
| FAILED | sterility | `Fail` → failed | correct | correct | — |
| FAILED | dates / purity / quantity | missing in the document | empty | empty | never fabricated |
| AI (mocked) | report no. `4021.07.02` from the accreditation line | refuse | **accepted** | refused: "passage cites an accreditation" | context check |
| AI (mocked) | lot `VC-KPV-2611` (truncated) | refuse | **accepted** | refused: "longer identifier … looks incomplete" | context check |
| AI (mocked) | quantity `10 mg` from "Label Claim" | refuse | **accepted** | refused: "label / declared / nominal amount" | context check |
| AI (mocked) | purity `98.0%` from the specification line | refuse | **accepted** | refused: "specification or limit" | context check |
| AI (mocked) | test `0 ppm` (inside "10 ppm") | refuse | **accepted** | refused: "only part of a longer number" | `boundedIn` |
| AI (mocked) | test date not in the document | refuse | refused | refused | grounding gate (unchanged) |

### End to end

- **Real PDFs through the app (P1-API 130/130):** synthetic PDFs produced by `pdf-fixture.mjs` went through the real
  upload, validation, extraction and editor. Report number, client lot, product, strength, laboratory, purity, measured
  quantity, tests, limits, statuses and provenance were all correct.
- **Re-extraction:** keeps hand-entered values and lists differences until they are explicitly accepted.

### Remaining limitations

- Real Vanguard (and other laboratory) layouts are **[UNVERIFIED]**. The first genuine PDF should be checked field by
  field against the editor.
- A scanned PDF (no text layer) yields no values; manual entry is required.
- Unusual labels outside the rules' vocabulary will be left empty and flagged rather than guessed.

---

## 40.10 Shared data contract

### Server entry points (`src/lib/coa/contract.ts`)

| Function | Returns |
|---|---|
| `strengthCertificateView(strengthId, { projection: "public" \| "pdp", now?, includeOlder? })` | One strength's current lot and windowed history |
| `exactLot(lotNumber)` | Exact lot lookup, any age |
| `currentReportRevision(recordId)` | The current version of a published report, or null |
| `previewForRecord(id)` | Executive-only: both projections plus placement |

`searchPublic(q, { windowStart })` (in `public.ts`) gives the windowed search for Phase 2.

### Rules

- **Published predicate:** `store.ts` `PUBLISHED_WHERE`, unchanged. P1-API confirms the contract's published set equals
  the inventory rule's SQL predicate (4 = 4).
- **Identity:** the permanent `strength_id`. A record without one is never attached.
- **Selection:** `chronology.ts` `groupLots`:
  - ordering = effective date, else first entry;
  - current = newest published lot;
  - within a lot, newest testing first, which is the default report;
  - window via `applyWindow` (America/Chicago); exact lot via `includeLots`.
- **Revision:** `revisionOf` = the PDF SHA prefix + the publication time. It changes when a correction publishes
  (tested).
- **Warnings:** `{ kind: "laboratory_failure" | "outside_criteria", reportId, test, result }`, from published reports
  only. They are aggregated per lot, so choosing an older report never hides a newer failure.
  **`result` is the open defect when it appears in the public projection (§40.19).**
- **Colors:** `{ name, swatch }` or null.
- **Unavailable link:** `verificationAvailable: false` with `verificationUrl: null`.

### Exposure

| Projection | Carries | Never carries |
|---|---|---|
| Public (search, `/lot`) | Identity, dates, documents, availability, corrected, revision, warnings, colors, ordering dates | Drafts, synthetic records, notes, actors, file IDs, customer data |
| `pdp` | Adds `findings` (as printed, plus numeric/unit/qualifier/limit, laboratory status, VeriCert acceptance), separately | Provenance passages or notes |

**Correction to the original draft of this report.** It said the public projection carries no findings. That is true of
the `findings` object, but **`warnings[].result` carries the printed value of a failed or out-of-criteria result into
the public projection** (§40.19).

**The preview is reachable only through executive routes.** A public route given `?preview=1` still returns 404 or
nothing (tested).

### Sanitized example (`pdp` projection; synthetic data, abridged)

```json
{ "strengthId": "…", "productSlug": "vc-2t", "compoundName": "VC-2T", "sizeLabel": "30mg", "state": "published",
  "windowStart": "2025-12-03T06:00:00.000Z",
  "group": { "key": "vc-2t|30mg", "olderLotsAvailable": 1,
    "current": { "lotNumber": "VC-XXXX-0001", "defaultReportId": "r-retest", "orderingAt": "2026-12-03T21:07:27.000Z",
      "firstEnteredAt": "2026-12-03T21:07:27.000Z", "historicalEntry": false,
      "cap": { "name": "Red", "swatch": "#c62828" }, "crimp": { "name": "Seafoam", "swatch": "#8fd9c0" },
      "warnings": [{ "kind": "laboratory_failure", "reportId": "r-retest", "test": "Sterility", "result": "Growth observed" }],
      "reports": [{ "id": "r-retest", "labReportId": "NAS-XXXX-0002", "testedOn": "2026-11-02", "testing": "retest",
          "pdfUrl": "/api/verify/certificate/r-retest", "verificationUrl": "https://verify.…/verify/…", "verificationAvailable": true,
          "corrected": false, "revision": "0f28df5d00f6b01e.mi9x2k1c",
          "findings": { "purity": { "result": "99.62%", "percent": 99.62, "acceptance": "passed" },
            "tests": [{ "name": "Sterility", "result": "Growth observed", "limit": "Sterile", "laboratoryStatus": "failed", "reportedStatus": "Fail", "acceptance": null }] } },
        { "id": "r-original", "testing": "original", "corrected": true, "…": "…" }] },
    "historical": [ "…" ] } }
```

### What Phases 2 and 3 must do

- **Phase 2:** switch `/api/verify/search` to pass `windowStart`, and render the colors, warnings, the corrected notation
  and the unavailable state.
- **Phase 3:** replace `strengthCertificates` (FIFO) with `strengthCertificateView(…, { projection: "pdp" })`, and keep
  the historical selection in local state, checking it with `currentReportRevision`.

---

## 40.11 Acceptance criteria

| Criterion | Requirement | Implementation | Test evidence | Status | Limitation |
|---|---|---|---|---|---|
| P1-01 | Admin auth / 2FA / no public access | Executive session on every certificate route incl. new contract/preview | P1-API AUTH (5 routes × signed-out and customer → 401); UI as `~2fa` session | **Passed** | 2FA enrollment flow itself not re-tested (unchanged code) |
| P1-02 | PDF integrity, drafts, synthetic isolation | Byte-identical serving, SHA-checked; drafts save; test records never public | P1-API PUBLIC (SHA equal), DRAFT, SYNTHETIC; P1-MIG files fingerprint; CERTS non-public checks | **Passed** | — |
| P1-03 | Mandatory publication requirements | Server gates: PDF, URL rules, confirmation (PDF-bound), permanent strength, lot, report, review, approval | UNIT (each missing field), P1-API GATE | **Partially passed** | New publications: all gates enforced. **Corrected revisions publish without a separate explicit approval** (§40.17.1) |
| P1-04 | Manual confirmation, no scraping | CHECK LINK + fetch removed; opened-URL check; PDF/report/URL binding; pending corrections keep published link | UNIT, P1-API CONFIRM / CORRECTION / NEW PDF, P1-UI | **Partially passed** | **Confirmation not bound to laboratory identity; a laboratory change doesn't force reconfirmation** (§40.17.2) |
| P1-05 | Extraction + manual correction | §40.9; manual fields kept; re-extract | UNIT extraction, compare 48/48, P1-API RE-EXTRACT, P1-UI | **Partially passed** | Synthetic fixtures only; live AI **[UNVERIFIED]**; no genuine lab PDF |
| P1-06 | Advisory vs mandatory | Failures, criteria, missing, extraction, dates advisory; identity, URL, synthetic hard; no inventory requirement | UNIT, P1-API (failed retest published after acknowledgment), INDEPENDENCE | **Passed** | — |
| P1-07 | Preview, audit, isolation | Preview of drafts/synthetic/corrections, no writes; audit events | P1-API PREVIEW, AUDIT; P1-UI | **Partially passed** | Preview and audit pass. "Unpublished/withdrawn/superseded content not incorrectly exposed" passes, but **published analytical values leak into public data (§40.19)** |
| P1-08 | Ordinary chronology | First-entry ordering; delayed draft; equal dates; retests/corrections stable; rename | UNIT chronology; P1-API RETEST/CORRECTION/RENAME | **Passed** | — |
| P1-09 | Corrected reports | Current and historical corrections; new PDF/number/URL/findings; atomic; lineage | P1-API CORRECTION (historical L1 + same-number new PDF; current-report link edit goes to a revision); P1-UI | **Passed** (behavior) | Approval semantics: §40.17.1 |
| P1-10 | Late historical entry | Effective date, truthful first entry, placement preview, would-be-current refused, audited | P1-API HISTORICAL; P1-UI placement | **Passed** | — |
| P1-11 | Retests + failed findings | Grouped; newest default; failure warning; alert before publication; distinct later failure re-alerted; no inventory mutation | UNIT; P1-API RETEST/ALERT | **Passed** | Public wording is Phase 2/3 |
| P1-12 | Cap/crimp | Preset + custom swatch, lot-level, preserved, never guessed, audited | UNIT colors; P1-API COLORS; P1-UI | **Passed** | Vocabulary for owner review |
| P1-13 | Shared retrieval + retention | Contract; window; exact lot; revisions; withdrawal (lot and report level); warnings | UNIT window/search; P1-API WINDOW/WITHDRAW/CONTRACT | **Partially passed** | Contract behavior passes. **Public projection exposes `warnings[].result` (§40.19).** Live public search window **[DEFERRED]** to Phase 2 |
| P1-14 | Inventory independence | Contract and publication eligibility identical across 5 inventory states; protected rules compatible | P1-API INDEPENDENCE ×5, PROTECTED | **Passed** for the certificate foundation | Live PDP (FIFO) and catalog indicator are **not** independent (deferred, §40.7) |
| P1-15 | Verification + reporting | Unit, API, browser, migration, regression, tsc, lint, build, screenshots | §40.12 | **Partially passed** | Every required check executed and recorded. **The regression baseline is not fully passing: 2 CERTS failures from an open defect.** A full single-pass `run-all.sh` did not complete on this 8 GB machine (memory); the regression is a composite of one run plus single-suite runs on the same code (§40.12) |

---

## 40.12 Test results (final)

### Provenance and harness notes

- **The code under test** is the current working tree:
  - the last application source change was 2026-12-03 16:08:50;
  - production build `.next` of 12-03 16:10:51 was used by every run below;
  - a fresh build on 12-04 14:25 compiles the same source.
- **The 12-03 16:37 run** = the second `run-all.sh` pass (`run-all-p1-final.txt`). It completed the suites marked so,
  then stalled in `t-visual3-ui` and was stopped by Claude Code for low memory at 19:47.
- **The 12-04 runs** were executed fresh during this finalization, one suite at a time via `p1-run-one.sh` (fresh
  `snap_p1`, the same production build, the same server configuration as `run-all.sh`).
- **Counts are assertions ("checks").** Each suite prints one PASS/FAIL line per named check and a total. The harness
  has **no separate test-case count, no skip mechanism and no automatic retry**: **0 skipped and 0 retried
  automatically** in every row. Manual reruns are listed in the "Earlier attempts" column; a rerun replaces its earlier
  attempt and is never added to the totals.

### Phase 1 suites

| Suite | Executed | Passed | Failed | Provenance | Earlier attempts (not counted) |
|---|---|---|---|---|---|
| Certificate unit (`t-coa-unit.mjs`) | 162 | 162 | 0 | 12-03 16:37 run (`log-coa-unit.txt`, 16:37) | First run 158/160: 2 test mistakes (equal fixture dates; wrong expected neighbours), fixed; then 160/160; 2 regression checks added → 162 |
| Migration, disposable DB (`t-coa-phase1-mig.mjs`) | 21 | 21 | 0 | 12-03 16:37 run (`log-p1-mig.txt`, 16:39) | First attempt crashed: a **real migration bug** (precondition order), fixed |
| Certificate API (`t-coa-phase1-api.mjs`) | 130 | 130 | 0 | **Fresh 12-04 14:17** (`log-p1-api.txt`) | 1 test-design failure (historical "would be current" setup); 1 crash (the test edited `inventory_lots` directly, refused by the reconciliation trigger; now uses the inventory routes); 126/126; 127/127 (12-03 16:07, predates the final code, not used); +3 checks since |
| Certificate browser (`t-coa-phase1-ui.mjs`) | 27 | 27 | 0 | **Fresh 12-04 14:19** (`log-p1-ui.txt`; regenerated all screenshots) | First run 25/27 (field-clearing test bug; seed without an identity conflict; inspection then exposed the **real jsonb comparison bug**); 27/27 on 12-03 16:08 (predates the final code, not used) |
| Extraction comparison (`extraction-compare.mjs`) | 48 field comparisons | before 34, after 48 | — | 12-03 (`extraction-compare.md`); `extract.ts` unchanged since | Evidence script, not pass/fail |

### Full regression (existing suites, all on `snap_p1` + the Phase 1 build)

| Suite | Executed | Passed | Failed | Provenance |
|---|---|---|---|---|
| Stage 3 migration (`t-migration`) | 35 | 35 | 0 | 12-03 16:37 run, 16:38 |
| Package 1 migration (`t-refinements-mig`) | 44 | 44 | 0 | 12-03 16:37 run, 16:38 |
| Phase 5 lot-release migration (`t-lot-release-mig`) | 25 | 25 | 0 | 12-03 16:37 run, 16:39 |
| Database engine (`t-engine`) | 125 | 125 | 0 | 12-03 16:37 run, 16:39 |
| Stage 3 API A (`t-api` PART=A) | 143 | 143 | 0 | 12-03 16:37 run, 16:39 |
| Stage 3 browser (`t-ui`) | 43 | 43 | 0 | 12-03 16:37 run, 16:40 |
| Stage 2 rebuilt (`t-stage2`) | 35 | 35 | 0 | 12-03 16:37 run, 16:40 |
| Stage 1/2 regression (`t-regress`) | 36 | 36 | 0 | 12-03 16:37 run, 16:40 |
| Stage 3 API B, simulation (`t-api` PART=B) | 40 | 40 | 0 | 12-03 16:37 run, 16:41 |
| Package 1 app (`t-refinements-app`) | 66 | 66 | 0 | 12-03 16:37 run, 16:41 |
| Package 1 browser (`t-refinements-ui`) | 58 | 58 | 0 | 12-03 16:37 run, 16:43 |
| Package 2 browser (`t-visual2-ui`) | 105 | 105 | 0 | 12-03 16:37 run, 16:46 |
| Package 3 browser (`t-visual3-ui`) | 182 | 182 | 0 | **Fresh 12-04 14:14** |
| Package 3 signed-in comparison (`t-visual3-baseline compare`) | 15 | 15 | 0 | **Fresh 12-04 14:15** |
| Certificate connectivity (`t-certs`, simulation) | 56 | **54** | **2** | **Fresh 12-04 14:16** |
| Phase 5 lot-release browser (`t-lot-release-ui`) | 34 | 34 | 0 | **Fresh 12-04 14:17** |
| **Existing regression total** | **1,042** | **1,040** | **2** | Same 1,042 checks as the pre-Phase-1 baseline (1,042/1,042) |
| Migration self-checks: `coa-strength-id` (cc1), `lot-release-certificate` (cc2), `coa-phase1` (p1) apply | 3 | 3 "Checks passed" | 0 | 12-03 16:37 run |

**Grand total (Phase 1 + existing): 1,382 checks executed, 1,380 passed, 2 failed, 0 skipped, 0 retried
automatically.**

### Initial failures and their outcomes (not concealed)

1. **12-03 ~16:11, first Phase 1 `run-all.sh` pass.** Claude Code stopped the shim and the run for low memory, after
   Stage 3 API A. The partial results were discarded and are not counted.
2. **12-03 16:37, second pass: `t-visual3-ui` reported 15 passes and 1 failure, then crashed.**
   - The failure was "desktop 1366: rotation stops on focus".
   - The crash was "Execution context is not available in detached frame … /about": the page navigated away mid-test.
   - The process then stalled until the low-memory stop at 19:47; 25 orphaned headless Edge processes were found and
     stopped on 12-04.
   - **Fresh single-suite rerun 12-04 14:14: 182/182.** The failure did not reproduce.
   - Phase 1 changed no header, ticker or About code. The most likely cause is memory pressure on the 8 GB machine (only
     ~0.8 GB free at the time), **but this is not proven**. The same suite family crashed with a detached-frame error in
     the 11-30 run, before Phase 1.
3. **12-04 14:16: `t-certs` 54/56. These are genuine failures and were NOT fixed** (finalization didn't authorize code
   changes). The failing checks are "lot page for B's lot (signed out / signed in): nothing non-public": the value
   `77.77` appears. Root cause in §40.19.

### Static checks (all executed fresh during finalization)

| Check | Result | Provenance |
|---|---|---|
| TypeScript, `npx tsc --noEmit -p .` | **Exit 0, 0 errors** | 12-04 14:19, `log-tsc.txt` (empty) |
| ESLint, `npx eslint` (whole repository) | Exit 1: 911 errors and 10,939 warnings in total. **All 911 errors and 10,930 of the warnings are in `.claude/worktrees/real-logo-colors`:** a git-ignored Claude Code worktree copy from an earlier session, not project source and not touched by Phase 1. **Project files: 0 errors, 9 warnings.** 1 in a Phase 1 test file (`t-coa-phase1-ui.mjs:34`, unused `edit` helper; not edited, to keep its test run valid). 8 pre-existing, in files Phase 1 didn't touch (`t-live-signed-out.mjs`, `templates/route.ts`, `OrderStatusLookup.tsx`, and unused eslint-disable directives in `AlertsPanel`, `CustomersPanel`, `FinancialsPanel`, `ForecastingPanel`, `LedgerPanel`). | 12-04 14:21, `log-eslint.txt`; summary via `p1-eslint-summary.mjs` |
| Production build, `next build` (local test environment) | **Exit 0, "Compiled successfully"** | Fresh 12-04 14:25, `build-final.log`. Earlier 12-03 builds: one transient Google Fonts failure (§40.3), then success |

### Environment

- Windows 11, 8 GB RAM, Node 26.7.0, Next.js 16.3.1.
- Headless Microsoft Edge (desktop 1366/1440 px; phone = 390 px **emulation**, not a device).
- Local embedded Postgres behind the Neon-HTTP shim.
- The network guard blocks every non-local host.

---

## 40.13 Screenshots — `docs/certificates-phase1/`

26 images, desktop 1440 px plus 2 phone-emulation captures, **regenerated 12-04 14:19 by the final P1-UI run on the
current code**. They are generated from **synthetic** data on the local build.

**Provisional:** `p1-15`, `p1-17`, `p1-20` and `p1-21` show Phase 2/3 data in a marked provisional presentation, not
final designs.

The local demo account's display name (seeded fixture data) appears in the Executive Office header.

| File | Shows |
|---|---|
| `p1-01-operations-and-alert.png` | The four operations, the laboratory quality alert banner, the list |
| `p1-02-historical-entry-form.png` | Add Historical Lot inputs |
| `p1-03-extraction-and-provenance.png` | Extraction values with PDF source passages; lot details with effective date |
| `p1-04-new-lot.png` | New Lot selected |
| `p1-05-manual-correction.png` | Manual correction (unsaved) |
| `p1-06-reextract-discrepancy.png` | Re-extract: the hand value kept; the extracted reading offered |
| `p1-07-incomplete-draft-findings.png` | Incomplete draft: open requirements and findings |
| `p1-08-link-confirmed.png` | Manual link confirmation bound to report and PDF |
| `p1-09-review-workflow.png` | Full workflow buttons |
| `p1-10-failed-retest-alert.png` | Failed retest, alert, not published |
| `p1-11-advisory-failed-finding.png` | Advisory failed finding |
| `p1-12-identity-resolution.png` | Identity finding resolution |
| `p1-13-alert-acknowledged.png` | After acknowledgment: finding still failed |
| `p1-14-pending-correction.png` | Pending corrected report, published version preserved |
| `p1-15-correction-preview.png` | Correction preview (provisional PDP data) |
| `p1-16-historical-placement-preview.png` | Historical placement |
| `p1-17-grouped-reports.png` | Reports grouped under one lot (public layout + provisional strip) |
| `p1-18-lot-colors.png` | Cap/crimp dropdowns with swatches |
| `p1-19-custom-color.png` | Custom swatch (audited correction) |
| `p1-20-preview-verify.png` | Protected preview, verify layout |
| `p1-21-preview-pdp.png` | Provisional structured product-page data |
| `p1-22-synthetic-preview.png` | Synthetic record private preview |
| `p1-23-withdrawal-audit.png` | Withdrawal with reason + audit trail |
| `p1-24-host-protection.png` | Laboratory host-change protection |
| `p1-m01-operations-phone.png`, `p1-m02-editor-phone.png` | Phone emulation |

---

## 40.14 Security and data-integrity review

- **Authorization:**
  - every certificate route, including the new contract and preview, checks the executive session server-side (tested);
  - customer sessions are refused.
- **Public isolation:**
  - `PUBLISHED_WHERE` plus `is_test` exclusion everywhere;
  - public routes take no preview switch;
  - drafts, withdrawn records and synthetic records give 404 / nothing (tested; CERTS non-public checks pass).
- **Public data minimization — DEFECT.** Published warnings carry the printed result value into the public lot-page data
  and the public search JSON (§40.19). No private record is exposed, but the established "no analytical values on public
  verification surfaces" rule is broken.
- **PDF integrity:**
  - bytes unchanged, SHA-verified on read;
  - corrections keep the old file privately;
  - confirmation bound to the SHA.
- **URL security:**
  - https only; the laboratory host allowlist; no credentials, control characters, homepages or search pages (unit
    tested);
  - no server fetch of laboratory pages remains.
- **Laboratory binding:** indirect only (§40.17.2).
- **Custom colors:** regex-validated `#rrggbb` and a letters-only name, plus database CHECKs. Injection attempts are
  refused (tested).
- **Identity:** hard identity errors; one lot per strength; a duplicate report is refused; the retest lot is fixed by the
  server.
- **Revision consistency:** one transaction swaps file and values; `revisionOf` detects stale versions. **No separate
  approval** for corrected revisions (§40.17.1).
- **Withdrawal:** reason required; evidence kept; no substitution.
- **Audit:** an event for every operation (P1-API AUDIT). Lot-level events appear on every report of the lot. Security
  withdrawals are linked to each affected record.

---

## 40.15 Protected functionality

| Area | Method | Result |
|---|---|---|
| Release safeguard, reconciliation rule, lot alerts | P1-API PROTECTED; LOT-MIG; LOT-REL | **All pass:** LOT-MIG 25/25 (12-03 16:37 run); LOT-REL 34/34 (fresh 12-04); P1-API protected checks within 130/130 (release allowed with a published certificate, refused without, alert raised when a released lot loses its certificate, published-set equality 4 = 4) |
| `vc_lot_update` source, inventory lots, lot alerts, orders | Migration fingerprints | Unchanged (P1-MIG 21/21; apply log) |
| Order-history certificate links | `t-certs` order checks on `snap_p1` | **All order checks pass** (detail link only with a published certificate, account history, legacy orders show nothing, display-only). The suite's 2 failures are lot-page checks (§40.19), not order checks. |
| Stock, reservations, orders, checkout, payments | Engine 125, Stage 3 API A 143 / B 40, Stage 3 UI 43, Stage 2 35, regression 36 | **All pass: 422/422** (12-03 16:37 run) |
| Pricing, catalog, header, shopping search, customer auth, PDP gate | Package 1 app 66 / browser 58 / migration 44, Package 2 105, Package 3 182 + 15 | **All pass: 470/470** (P1 and P2 from the 12-03 16:37 run; P3 fresh 12-04) |
| Certificate code reads no inventory | Code inspection (no `@/lib/inventory` import outside the two legacy FIFO functions) + P1-API INDEPENDENCE | Confirmed |

**No inventory, order or product code was modified.** The catalog strength rename in P1-API is a local fixture change that
is restored within the test.

---

## 40.16 Remaining Phase 2 and Phase 3 work

### Phase 2

- Apply the 12-month window to `/api/verify/search`.
- Public rendering of:
  - cap/crimp names and swatches;
  - failed-finding warnings (wording);
  - the "Corrected Laboratory Report" notation;
  - "independent verification unavailable" (a minimal placeholder exists).
- Final action labels.
- The catalog indicator decision (currently FIFO-based).

### Phase 3

- Replace the PDP's FIFO selection and the "You'll receive lot X" wording with the contract.
- The digital results layout: headline fields, labels.
- Interactive historical viewing (local state + `currentReportRevision`).
- PDP colors and warnings.
- Remove duplicated purity displays.
- Final desktop/mobile design.

---

## 40.17 Engineering decisions and limitations

> **Updated after the post-review changes.** These were made on 12-04 between 15:39 and 15:43, after this report was
> first finalized at 14:29. Last changed files: `report-view.ts` 15:39; `validate.ts` 15:42; `admin.ts` and
> `scripts/coa-phase1.mjs` 15:43. No application source file is newer than the 12-04 15:54 production build
> (`build-final.log`).
>
> Sections 40.17.1, 40.17.2 and 40.19 below now describe the gaps and the defect as **closed**, each with the test
> results that show it. Earlier sections (40.11–40.15) still carry the pre-fix figures. The post-fix results are in
> §40.18.

### Decisions made without explicit owner direction

1. **Corrected-report flag.** Derived from a published `correction` revision (no new column).
2. **Corrected revisions have their own approval.** This was originally an open gap; it is now closed (§40.17.1). A
   corrected report needs its own review, its own PDF- and laboratory-bound link confirmation, current acknowledgments
   **and** its own explicit approval before it can be published. The same administrator may perform every step.
   - An *edit* revision is not a corrected laboratory report. It still publishes after review, confirmation and
     acknowledgment, without a separate approval step (`approve_revision` refuses it with 409).
3. **Legacy link confirmations.** Older confirmations recorded no PDF hash and no laboratory.
   - On the public site they still show already-published links, so those links are not silently hidden.
   - A confirmation made under a different laboratory is not displayed.
   - Approval and publication require a fresh confirmation bound to both the PDF and the laboratory.
4. **Live search window deferred.** The windowed search is implemented but not switched on for the live endpoint, to
   keep public behavior equivalent until Phase 2 (§28).
5. **Report numbers in windowed search.** A report-number search does not reach lots outside the window; only an exact
   lot number does (§20.1, "no unrestricted bypass").
6. **Alerts for criteria-only failures.** An alert is raised for results outside VeriCert criteria as well as for
   laboratory failures, with a distinct title.
7. **Color vocabulary.** 17 presets; the swatch values are reasonable approximations for owner review.
8. **Effective dates.** Midnight Central Time on the chosen date. They can't be in the future.
9. **Unit tests use Node's built-in TypeScript type stripping** through a 25-line resolve hook. No new dependency.
10. **Pending corrections that exist before the migration gain no approval.** They must be approved like any other
    (P1-MIG: "a correction pending before the migration keeps every value and gains NO approval").

### 40.17.1 Clarification — approval of corrected reports (gap CLOSED)

**The original gap.** When this report was first finalized, a corrected revision could be published without a distinct
approval:
- The revision model (`coa_revisions`) predates Phase 1 and had no approval columns.
- The record's `approval_status` must stay "approved" for the published version to remain public while a correction is
  pending, so the record's own approval could not be reused.

That fell short of:
- **§24 (Approve):** "Retain the existing approval step. Approval means that the administrator has authorized the
  documentation to proceed to publication."
- **§25.1:** lists "Explicit approval" among the mandatory publication requirements.

**How it was closed.**
1. **Schema (additive):** `scripts/coa-phase1.mjs` adds `coa_revisions.approved_at` and `coa_revisions.approved_by`
   (`TEXT`, nullable, no default).
2. **A new action, Approve corrected report.**
   - It is `approve_revision` in `src/lib/coa/admin.ts`, `act()`, case `"approve_revision"` (line 841). It is
     reachable only through the executive-session `PATCH` in `src/app/api/executive/certificates/[id]/route.ts`.
   - It applies only to a `correction` revision on a published certificate, and refuses a second approval (409).
   - It requires the revision's merged record to have **no hard errors** (422). Among them are `not_reviewed` and
     `link_not_confirmed`, which require the PDF + laboratory binding.
   - It requires **no unacknowledged findings** (422).
   - It records the approver and time through `store.ts` `approveRevision()` (line 502), which only writes
     `WHERE id = $1 AND status = 'pending'`.
   - It writes a `revision_approved` audit event with the PDF SHA-256, the report number and the acknowledgments.
   - Approval publishes nothing: the published version stays public and untouched.
3. **Publication requires the approval, checked twice.**
   - First in `admin.ts` `act()` → `publish_revision` (line 865): "Approve the corrected report before publishing it."
     (409).
   - Again inside the publishing transaction itself: `store.ts` `applyRevision()` (line 527) updates the record and the
     revision only `WHERE … status = 'pending' AND (kind <> 'correction' OR approved_at IS NOT NULL)` (lines 546 and
     550).
   - So an approval withdrawn between the check and the write publishes nothing. The previous version stays public.
4. **Any later change withdraws the approval, server-side.**
   - `store.ts` `savePendingRevision()` (line 476) sets `approved_at = NULL, approved_by = NULL` on every update of a
     pending revision (line 486).
   - That covers a new PDF, an edit, a re-extraction, an accepted extracted value or a new link confirmation.
5. **The approval of the corrected version is recorded on the record.**
   - On publication of a correction, `applyRevision` copies the revision's `approved_at` / `approved_by` onto the record
     (line 544).
   - The `report_replaced` audit event carries `approvedBy` / `approvedAt` (`admin.ts` line 873).
6. **Interface:** an **Approve corrected report** button. **Publish correction** stays disabled until the correction is
   approved (`canApprove` / `canPublish`, `admin.ts` lines 138–139; `CertificatesPanel.tsx` line 719).

**Server-side safeguards now in force** for replacing a published report:

| Safeguard | Location | What it blocks |
|---|---|---|
| Executive session | `src/app/api/executive/certificates/[id]/route.ts` `PATCH` (`requireCommandSession`) | Any non-executive caller |
| Revision exists, and the record is published | `src/lib/coa/admin.ts` `act()` → `approve_revision` / `publish_revision` | Approving or publishing nothing; acting on a record that is not approved + public + published |
| Hard requirements on the merged record | `admin.ts` `withValidation()` (line 125) via `validateRecord()` (`validate.ts` line 79) on `merged(record, revision)` (line 116) | `not_reviewed`; `link_not_confirmed` (`validate.ts` line 230, using `linkConfirmed()` line 52 with `requireFile`); identity, URL-address, duplicate, synthetic and date-format errors |
| Current acknowledgment of every advisory finding | `admin.ts` `approve_revision` and `publish_revision` | Approving or publishing with unacknowledged findings |
| **Explicit approval of the corrected version** | `admin.ts` line 865; `store.ts` `applyRevision()` lines 546 and 550 | Publishing a correction nobody approved, including one whose approval was withdrawn mid-request |
| **Approval withdrawn on any change** | `store.ts` `savePendingRevision()` line 486 | Publishing a version that differs from the one approved |
| Atomic swap | `store.ts` `applyRevision()`: one transaction, `status = 'pending'` | A discarded or already-published revision; a half-applied replacement |
| Lineage | `previous` snapshot on the revision; `revision_approved` and `report_replaced` audit events with the actor | Loss of the obsolete version's record or of who approved its replacement |

**Verified by** (post-fix runs; all passed):
- **`t-coa-phase1-api.mjs`, CORRECTION APPROVAL** (`log-p1-api.txt`, 12-04 15:48, 164/164). 11 checks:
  - can't be approved before its own review and link confirmation (422);
  - reviewed + confirmed + acknowledged but not approved → Publish unavailable;
  - **the server refuses to publish an unapproved correction (409), and nothing changes**;
  - the approval is recorded (who and when), by the same administrator;
  - approval publishes nothing;
  - approving twice is refused (409);
  - **a later change withdraws the approval (server-side)**;
  - publishing after the withdrawn approval is refused;
  - re-approved after re-review;
  - the report records the correction's approval;
  - `approve_revision` applies to a corrected report only (409 for an edit revision).
- **`t-coa-phase1-ui.mjs`** (`log-p1-ui.txt`, 12-04 15:52, 30/30): "corrected report reviewed and confirmed but NOT
  approved: Publish correction stays disabled, Approve is offered". Screenshots `p1-14b-correction-awaiting-approval.png`
  and `p1-14c-correction-approved.png`.
- **`t-coa-phase1-mig.mjs`** (12-04 15:58, 22/22): a correction pending before the migration gains no approval.

**Result:** §24 and §25.1 ("explicit approval") are now met for corrected reports.

### 40.17.2 Clarification — laboratory identity and the manual confirmation (gap CLOSED)

**The original gap.**
- The confirmation recorded the URL, the administrator, the time, the report number and the PDF's SHA-256.
  `linkConfirmed()` compared only the URL, the report number and the PDF hash.
- Laboratory identity was bound only indirectly, through the host allowlist and the audit trail.
- So if two laboratories shared an approved host, a confirmation made under laboratory A **stayed valid after switching
  to laboratory B**. That fell short of §15.4, which requires the confirmation to be bound to "the applicable …
  laboratory identity".

**How it was closed.**
1. **Schema (additive):** `scripts/coa-phase1.mjs` adds `coa_records.link_confirmed_laboratory_id` (`TEXT`, nullable,
   no default).
2. **The confirmation stores the laboratory.**
   - `admin.ts` `act()` → `confirm_link` refuses to confirm until a laboratory is chosen (line 689).
   - It stores `linkConfirmedLaboratoryId: target.laboratoryId` with the URL, report number and PDF SHA (line 696), on
     the record or, for a revision, in its patch.
   - The `link_confirmed` / `revision_link_confirmed` audit event records `laboratoryId` (line 699).
3. **The check compares the laboratory.** In `src/lib/coa/validate.ts` `linkConfirmed()` (line 52):
   - `labBound` (line 59) requires `linkConfirmedLaboratoryId === laboratoryId`.
   - For approval and publication (`requireFile`), both the PDF hash and the laboratory must match.
   - For public display, a confirmation that recorded a laboratory must match it. A legacy confirmation with no
     laboratory recorded still displays the already-published link (line 60).
   - A mismatch is the hard error `link_not_confirmed` (`validateRecord()`, line 230): "The PDF, the link, the report
     number or the laboratory changed after the link was confirmed."
4. **Choosing another laboratory clears the confirmation outright,** even when both laboratories share an approved host.
   - `admin.ts` `editRecord()` (line 550) applies `NO_CONFIRMATION` (line 489: URL, time, administrator, report number,
     PDF SHA and laboratory, all cleared together) when `laboratoryId` changes (line 596).
   - It writes a `link_confirmation_invalidated` audit event with the laboratory `from` / `to` (line 608).
   - `laboratoryId` is also in `RECONFIRM` (line 487) and in the identity fields (line 267). On a published report the
     change also takes it off the public site.
5. **Public link:** `src/lib/coa/public.ts` `publicLabLink()` (line 35) shows a laboratory link only when
   `linkConfirmed(record)` holds. A link confirmed under a different laboratory is not shown.

**Verified by** (post-fix runs; all passed):
- **`t-coa-unit.mjs`, "lab binding"** (`log-coa-unit.txt`, 12-04 15:58, 169/169). 6 checks:
  - confirmed under lab-1, now lab-2 on a shared host → not confirmed, publication blocked;
  - the shared host is still a valid address for lab-2 (only the binding fails);
  - re-confirmed under lab-2 → confirmed;
  - a confirmation without a recorded laboratory can't approve or publish;
  - legacy public display unchanged;
  - public display drops a link confirmed under a different laboratory.
- **`t-coa-phase1-api.mjs`, SHARED HOST** (`log-p1-api.txt`, 12-04 15:48). 13 checks against two real laboratory
  records approved for the same host:
  - the confirmation is stored bound to the laboratory id;
  - **under the other laboratory the same confirmation does not count** (`link_not_confirmed`);
  - approval is refused (422);
  - back under the confirmed laboratory it counts again;
  - **selecting the other laboratory clears the confirmation** (cleared, not just mismatched), and the invalidation is
    audited;
  - no approval without a renewed confirmation (422);
  - the renewed confirmation is bound to the new laboratory;
  - approved and published after it;
  - the public report shows the confirmed laboratory;
  - switching a **published** report back to the first laboratory takes it offline and clears the confirmation.

**Result:** §15.4 is now met. The confirmation is bound to the URL, the report number, the PDF and the laboratory
record.

### Limitations and risks

- **The post-fix regression is incomplete.** These suites have **not** been re-run on the fixed code:
  - `t-certs` (including the 2 checks that failed before the fix);
  - `t-lot-release-ui`;
  - `t-visual2-ui`, `t-visual3-ui` and the `t-visual3-baseline` comparison.

  ESLint has not been re-run after the fixes (§40.18).
- No genuine laboratory PDF was available; the live AI extraction is unverified (§40.9).
- The production state is unverified locally:
  - the KPV test record's lot row and backfill result;
  - the KPV test record will now show "re-confirm", because publication requires a PDF- and laboratory-bound
    confirmation. It stays private either way.
- Already-published production certificates (if any) whose confirmation predates the binding keep their public link.
  Any correction, approval or republication of them needs a fresh, fully bound confirmation.
- A complete single-pass `run-all.sh` could not finish on this 8 GB machine. The suites are run one at a time
  (`p1-regress-seq.sh`).

### Owner decisions genuinely needed before deployment

1. Authorize completing the post-fix regression (§40.18). That is the remaining blocking item.
2. Review the preset color list, and whether criteria-only failures should alert.

---

## 40.18 Deployment readiness

**Not ready to deploy yet.** The three issues that blocked or qualified deployment are fixed and verified by their own
tests:
- the public data leak (§40.19);
- the corrected-report approval gap (§40.17.1);
- the laboratory-binding gap (§40.17.2).

**The post-fix regression is not complete.**

### Post-fix verification (code as of 12-04 15:43; build `build-final.log` 12-04 15:54)

| Suite | Executed | Passed | Failed | Provenance |
|---|---|---|---|---|
| Certificate unit (`t-coa-unit`) | 169 | 169 | 0 | 12-04 15:58 (`regress-postreview.txt`) |
| Migration, disposable DB (`t-coa-phase1-mig`) | 22 | 22 | 0 | 12-04 15:58 |
| Certificate API (`t-coa-phase1-api`) | 164 | 164 | 0 | 12-04 15:48 (`log-p1-api.txt`, single-suite run) |
| Certificate browser (`t-coa-phase1-ui`) | 30 | 30 | 0 | 12-04 15:52 (`log-p1-ui.txt`; 28 screenshots regenerated 15:51) |
| Stage 3 migration (`t-migration`) | 35 | 35 | 0 | 12-04 15:58 |
| Package 1 migration (`t-refinements-mig`) | 44 | 44 | 0 | 12-04 15:59 |
| Phase 5 lot-release migration (`t-lot-release-mig`) | 25 | 25 | 0 | 12-04 15:59 |
| Database engine (`t-engine`) | 125 | 125 | 0 | 12-04 15:59 |
| Stage 3 API A (`t-api` PART=A) | 143 | 143 | 0 | 12-04 15:59 |
| Stage 3 browser (`t-ui`) | 43 | 43 | 0 | 12-04 16:00 |
| Stage 2 rebuilt (`t-stage2`) | 35 | 35 | 0 | 12-04 16:00 |
| Stage 1/2 regression (`t-regress`) | 36 | 36 | 0 | 12-04 16:01 |
| Stage 3 API B, simulation (`t-api` PART=B) | 40 | 40 | 0 | 12-04 16:01 |
| Package 1 app (`t-refinements-app`) | 66 | 66 | 0 | 12-04 16:02 |
| Package 1 browser (`t-refinements-ui`) | 58 | 58 | 0 | 12-04 16:04 |
| **Post-fix total** | **1,035** | **1,035** | **0** | |
| `coa-phase1` migration apply on the rebuilt `snap_p1` | — | "Checks passed" | — | 12-04 15:47 (`log-p1-apply.txt`: 7 + 11 + 2 new columns, every pre-existing value unchanged) |
| TypeScript, `npx tsc --noEmit -p .` | — | No errors (empty log) | — | 12-04 15:53 (`log-tsc.txt`) |
| Production build, `next build` | — | "Compiled successfully" | — | 12-04 15:54 (`build-final.log`) |

**Not yet re-run on the fixed code:**

| Suite | Checks | Latest result (pre-fix code) | Why not re-run |
|---|---|---|---|
| Package 2 browser (`t-visual2-ui`) | 105 | 105/105 (12-03 16:37 run) | The post-fix sequence recorded **exit 1 at 12-07 13:09**: `TypeError: Cannot read properties of null (reading 'querySelector')` at `t-visual2-ui.mjs:64`, with no check results. About one minute earlier (13:07:57) the local Postgres shim's checkpointer exited and the server reinitialized (`shim.log`). The cause of the crash has not been established. |
| Package 3 browser (`t-visual3-ui`) | 182 | 182/182 (12-04 14:14) | The sequence stopped after V2-UI |
| Package 3 signed-in comparison | 15 | 15/15 (12-04 14:15) | Same |
| Certificate connectivity (`t-certs`, simulation) | 56 | **54/56** (12-04 14:16; the 2 failures were the §40.19 leak) | Same. Expected 56/56 now, **but not yet verified** |
| Phase 5 lot-release browser (`t-lot-release-ui`) | 34 | 34/34 (12-04 14:17) | Same |
| ESLint | — | Project files 0 errors, 9 warnings (12-04 14:21) | Not re-run after the fixes |

**Before deployment:**
1. Re-run the five suites above, one at a time, on the fixed build.
   - Restart the Postgres shim first.
   - Kill leftover headless Edge processes.
   - `t-certs` must show 56/56.
2. Re-run ESLint on the project files.
3. Optional: remove the exemption at `t-certs.mjs` line 379. It excuses `77.77` in the public search JSON and is no
   longer needed once the leak is fixed.

### Sequence after those (each step separately authorized)

1. Back up, or rely on the Neon point-in-time restore. The certificate tables are small.
2. `node scripts/coa-phase1.mjs`: a production **dry run**. Review its lot decisions and fingerprints.
   - It now also adds `coa_records.link_confirmed_laboratory_id` and `coa_revisions.approved_at` / `approved_by`.
3. `--apply`, and confirm it ends with "Checks passed".
4. Deploy the Phase 1 code. **The code requires the columns:** deploying it first would break the Certificates admin and
   public certificate reads.

### Rollback

- Revert the code first.
- Then run `--rollback` **only** if no Phase 1 data has been recorded. Otherwise leave the columns: the old code ignores
  them.

### Post-deployment checks

1. The public search, `/lot`, the public PDF and the product page are unchanged for signed-out visitors (re-run
   `t-live-*`), and **no analytical value or `result` field appears in their data**.
2. Certificates admin:
   - the four operations are present;
   - there is no CHECK LINK;
   - the KPV test record shows its state;
   - a corrected report shows **Approve corrected report** before **Publish correction**.
3. The executive contract endpoint returns `none` for KPV (the test record is never published).
4. A read-only check that the `vc_lot_update` source and `lot_certificate_alerts` are unchanged.

**No production action was performed.**

---

## 40.19 Defect (FIXED) — published analytical values in public certificate data

**Found:** 12-04 14:16, by the existing `t-certs` suite. It failed 2 checks: "lot page for B's lot (signed out / signed
in): nothing non-public (draft and strength-less records absent)".
- The failure detail was `R-NOID-F4E8D7,77.77`.
- `R-NOID-…` is a published, strength-less fixture that the check explicitly allows (`t-certs.mjs` line 388).
- The failing match was **`77.77`**, the printed purity result of that published fixture.

**Reproduction.** Reproduced independently with `p1-lot-peek.mjs`:
1. One disposable published record (purity 77.77%, outside the 99.0% criterion) was inserted into the local test
   database.
2. The public page and API were fetched.
3. The record was then deleted.

### Exactly what was exposed

**The field: `warnings[].result`.** It carried the printed analytical value of a failed or out-of-criteria test, for
example `"result":"77.77%"`. Each warning held:
- `kind` (`laboratory_failure` or `outside_criteria`);
- `reportId`;
- `test`;
- **`result`**.

Only `result` was improper. The other three are intended public data.

| Public surface | Occurrences of `77.77` | Where |
|---|---|---|
| `/lot/<lot>` page, signed out and signed in | 1 | The React Server Components payload: `"warnings":[{"kind":"outside_criteria",…,"test":"Chromatographic purity","result":"77.77%"}]` |
| `/api/verify/search?q=<lot>` | 2 | The report's `warnings` array and the lot's aggregated `warnings` array |

No private, draft, withdrawn or synthetic record was involved: the value came from a *published* certificate. But
public verification data deliberately carries no analytical values (§27.3, data minimization), and `t-certs` enforces
that on the lot page.

### Which consumers exposed it

The value was produced by `src/lib/coa/report-view.ts` `reportWarnings()`, which included `result`. It was carried by:
- `src/lib/coa/public.ts` `toSearchable()` (line 43), which attached the warnings to every public search item (line 65);
- `src/lib/coa/search.ts` `buildGroups()` (line 158), which copied them into the public groups, per report (line 186)
  and per lot (line 200).

Two public consumers exposed it:
1. **The public lot page,** `src/app/lot/[lot]/page.tsx`. It passes `publicGroupsForLot(lot)` to the **client** component
   `CertificateResults` (`src/components/verify/CertificateResults.tsx`; `page.tsx` line 57), so the whole `groups` prop, warnings
   included, was serialized into the RSC payload of the page even though nothing rendered `result`.
2. **The public search API,** `src/app/api/verify/search/route.ts` (`searchPublic()`). It returned the groups as JSON to
   the header's VERIFY BEFORE YOU BUY panel and the Every Lot Certified search.

The existing `t-certs` search check did not catch the API exposure only because it explicitly exempts this fixture's
value (`t-certs.mjs` line 379).

### The fix

Applied 12-04 15:39, in `report-view.ts` and `src/lib/coa/types.ts`.
- **`reportWarnings()` no longer emits `result`.** A warning is now only `{ kind, reportId, test }`: which test, of which
  report, and which kind, never the value.
- **The `PublicWarning` type** (`types.ts` line 263) **has no result or value field.** A comment records why (§27.3), so
  reintroducing one is a deliberate type change, not an accident.
- **The analytical values remain available only where they belong.** The registered product page's `pdp` projection
  carries them in its `findings` (`reportFindings()`, joined by `reportId`), never in a warning.

No schema change was needed.

### The test that now guards it

**`scripts/stage3-tests/t-coa-phase1-api.mjs`, section "PUBLIC DATA MINIMIZATION (Section 27.3)"** (line 417). It
passed **10/10** in the post-fix run (`log-p1-api.txt`, 12-04 15:48, 164/164).

**Setup.** It publishes a report that has both a laboratory-reported failure and results outside VeriCert's criteria.
Every analytical value is distinctive: `93.17`, `41.37 EU`, `3.91 mg`.

**What it checks.**
1. **Search JSON.** For `/api/verify/search` by lot, by report number and by compound name, it walks the whole JSON
   response. It fails on **any** key named `result`, `results`, `purityResult`, `purityPercent`, `quantityResult`,
   `quantityMg`, `testResults`, `findings`, `numeric`, `unit`, `qualifier`, `limit`, `appearance`, `reportedStatus`,
   `laboratoryStatus` or `acceptance`, anywhere in the response, and on any of the three values appearing in the text.
2. **Lot page.** For `/lot/<lot>` **signed out and signed in**, it scans the page's unescaped RSC payload for the same
   keys and values.
3. **Positive controls.** These keep the scan honest:
   - the search still carries both warning kinds for the report;
   - the lot page does render the published lot, so the scan covered real data;
   - the executive `pdp` projection still has the values in its findings;
   - even the `pdp` projection's warnings carry no value fields.

**What else guards it.**
- **TypeScript:** `PublicWarning` has no value field, so code that adds one to a warning does not type-check.
- **`t-coa-unit.mjs`** (169/169, 12-04 15:58): "warnings: laboratory failure and VeriCert-criteria result are separate
  kinds".

**Still to do.** The original detector, `t-certs` (expected 56/56 on the fixed code), has **not yet been re-run** (§40.18).

---

**STOP.** Phase 1 local work and this report are complete. Nothing was committed, pushed, migrated in production or
deployed. The §40.19 fix and the §40.17.1 / §40.17.2 gap closures are in the local working tree only. Phase 2 and Phase 3
have not been started.

---

## 40.20 FINAL VERIFICATION ADDENDUM — Phase 1 final corrections (2026-12-09)

**This addendum supersedes** every earlier test total, acceptance classification and deployment-readiness statement in
this report:
- §40.11 (acceptance);
- §40.12 (the totals of 1,382 checks, and the 1,040/1,042 regression);
- §40.17 "Limitations" and "Owner decisions";
- §40.18 (the 1,035-check table and "not ready to deploy");
- the "Still to do" line of §40.19.

Where those sections disagree with this one, this one is correct.

All work was local. Nothing was committed, pushed or deployed. No production database was accessed, and no production
migration was run. Phase 2 and Phase 3 were not started.

### 1. Remaining defect identified and corrected

**The approval-bypass defect.** An ordinary edit revision could change published laboratory documentation with no
explicit approval. The test was written first, `scripts/stage3-tests/t-coa-material-edit.mjs`, and it was run against
the unfixed build.

**Result before the fix:** 36 passed, 22 failed out of 58 (12-09 15:22, `log-mat-edit-prefix.txt`).

| Material change through an ordinary edit | Before the fix | Pre-fix code path |
|---|---|---|
| Laboratory report number | **Exploitable.** Published with no approval (status 200, report number replaced) | `admin.ts` `editRecord()` (line 569): a published report with no identity change → `savePendingRevision(id, "edit", …)`. `act()` → `publish_revision` required approval only when `rev.kind === "correction"` (line 865). `canPublish` exempted edits (line 139). `store.ts` `applyRevision()` enforced `kind <> 'correction' OR approved_at IS NOT NULL` (lines 546, 550). `approve_revision` refused edit revisions outright: "Only a corrected laboratory report has its own approval step." |
| Independent verification URL | **Exploitable.** Same path | Same |
| Testing and issuance dates | **Exploitable.** Same path | Same |
| Analytical findings (purity, quantity, appearance) | **Exploitable.** Same path | Same |
| Reported test statuses | **Exploitable.** Same path (all statuses changed to failed, then published unapproved) | Same |
| Laboratory identity | **Not a bypass, but a requirement violation.** The edit took the published report off the public site at once | `editRecord()` identity branch (lines 584–617): `publicVisibility = "hidden"`, approval withdrawn, `unpublished: true` |
| Lot / strength association | **Not a bypass, but a requirement violation.** The edit silently unpublished valid documentation | Same identity branch |
| Original PDF association | **Already blocked** | `fileId` is not in `EDITABLE` (`admin.ts`, line 479 of the final file; unchanged), so the fields are ignored. A new PDF arrives only through `uploadCorrection()` as a `correction` revision, which already required approval |

Before the fix, review, the applicable link confirmation and acknowledgment were already enforced for every revision.
**Only the explicit approval was missing** for edit revisions.

**After the fix (enforced server-side, independent of the revision type and of any button state):**
1. **Every revision of a published report needs its own explicit approval,** whether it is a corrected report or an
   ordinary edit.
   - `admin.ts`: `canApprove` / `canPublish` (lines 139–140); `act()` → `approve_revision` (line 852), which no longer
     refuses edit revisions; `publish_revision` (line 870), refused without approval at line 877.
   - `store.ts` `applyRevision()` (line 529): publication happens only `WHERE … status = 'pending' AND approved_at IS NOT
     NULL AND patch = <the content being applied> AND file_id IS NOT DISTINCT FROM <its PDF>` (line 548 and the
     revision statement). This is checked inside the publishing transaction.
2. **The approval is bound to the exact content approved.**
   - `store.ts` `approveRevision()` (line 504) writes the approval only if the revision's `patch` and `file_id` still
     equal what `approve_revision` validated.
   - `savePendingRevision()` (line 486) clears `approved_at` / `approved_by` on every change.
   - So a stale approval cannot authorize a materially different revision.
3. **A laboratory change on a published report goes into the pending revision.**
   - Its confirmation is withdrawn, so it needs renewed review, a confirmation bound to the new laboratory, approval and
     publication.
   - The published version stays public meanwhile (`admin.ts` lines 583 onward).
4. **A product, strength or lot association change on a published report is refused through an ordinary edit** (409,
   `admin.ts` line 573, `ASSOCIATION` at line 489).
   - The published certificate is not changed and nothing is unpublished.
   - The error names the explicit, audited routes: **Withdraw** (unpublish, with a reason) or an **identity
     resolution**. After withdrawal, the association is corrected on the unpublished record, which then needs review,
     approval and publication again.
   - This replaces the earlier immediate-unpublish behavior (owner decision D4), as Section 3 of the assignment
     requires.
5. **The Executive Office interface** shows **Approve revision** (or **Approve corrected report**) for every pending
   revision, and keeps Publish disabled until it is approved (`CertificatesPanel.tsx` line 717). The edit route no
   longer returns an `unpublished` flag.

Purely administrative, nonmaterial operations are unchanged and need no approval: lot colors, effective dates, alert
acknowledgment and laboratory host settings. None of them goes through a revision.

**Result after the fix:** `t-coa-material-edit.mjs` **87/87** (final run 12-09 15:55, `log-mat-edit.txt`). For each of
the six material categories it verifies:
- the published record is untouched and stays public while the change waits;
- renewed review is required, and renewed link confirmation where applicable;
- with review, confirmation and acknowledgment done, **publication without approval is refused** and the record is
  unchanged;
- approval alone publishes nothing;
- explicit publication applies the change and is audited with the approver.

It also verifies:
- the PDF cannot be swapped by an edit, and a corrected PDF cannot be published unapproved;
- extra client flags (`kind`, `approved`, `skipApproval`) change nothing;
- **a change after approval withdraws both approval and review**, and the stale approval cannot publish. The same holds
  for a re-confirmation or a re-extraction after approval;
- discarding leaves the published version intact;
- a lot or strength change on a published report is refused (409), the record stays public, and the refusal names
  withdrawal and identity resolution;
- withdrawal needs a reason and is audited, after which the lot is corrected as a draft with approval withdrawn.

### 2. Exact files modified during this assignment

Application:
- `src/lib/coa/admin.ts`: revision approval for every revision kind; `ASSOCIATION` refusal; laboratory change into the
  revision; approval bound to content.
- `src/lib/coa/store.ts`: `approveRevision()` content binding; `applyRevision()` requires approval for every revision
  and checks content equality.
- `src/app/api/executive/certificates/[id]/route.ts`: the `unpublished` flag removed from the edit response.
- `src/components/executive/CertificatesPanel.tsx`: the Approve button and approval status for every revision; save
  message.

Tests:
- `scripts/stage3-tests/t-coa-material-edit.mjs` (new).
- `scripts/stage3-tests/t-coa-phase1-api.mjs`: two assertions that encoded the old rules were replaced with stricter
  ones.
  - "approve_revision applies to a corrected report only" became: approval of an edit revision is refused until review
    and confirmation (422), and it can't be published unapproved.
  - "switching a PUBLISHED report's laboratory takes it offline" became 5 checks: the pending revision; the published
    version kept; the confirmation withdrawn; approval refused without renewed confirmation; then approved, published,
    and bound to the new laboratory.
- `scripts/stage3-tests/t-certs.mjs`: the `77.77` exemption at line 379 removed. The `R-NOID` report-number allowance
  stays, because that record is published.
- `scripts/stage3-tests/t-coa-phase1-ui.mjs`: an unused helper removed (lint).
- `scripts/stage3-tests/run-all.sh`: the new suite added.

Screenshots: `docs/certificates-phase1/` — all 28 images were regenerated by the final P1-UI run (12-09 15:53–15:54).

Reports:
- `VERICERT_CERTIFICATES_PHASE_1_REPORT.md` (this addendum);
- `VERICERT_CERTIFICATES_PHASE_1_FINAL_ADDENDUM.md`.

Local test environment only (outside the repository): `p1-app-one.sh` (single-suite runner with lock, browser cleanup
and database check) and `p1-final-seq.sh`.

The certificate migration `scripts/coa-phase1.mjs` was **not** modified.

### 3. The five outstanding regression suites (final build)

Each suite ran on its own. Before each run, orphaned test-browser processes were stopped, the database was checked, and
a fresh `snap_p1` was restored. A lock let only one suite hold the database at a time.

| Suite | Checks | Result | Run |
|---|---|---|---|
| Package 2 browser (`t-visual2-ui`) | 105 | **105 passed, 0 failed** | 12-09 15:30 |
| Package 3 browser (`t-visual3-ui`) | 182 | **182 passed, 0 failed** | 12-09 15:36 |
| Package 3 signed-in comparison | 15 | **15 passed, 0 failed** | 12-09 15:37 |
| Certificate connectivity (`t-certs`), **without the 77.77 exemption** | 56 | **56 passed, 0 failed** | 12-09 15:28 |
| Phase 5 lot-release browser (`t-lot-release-ui`) | 34 | **34 passed, 0 failed** | 12-09 15:38 |

The two formerly failing `t-certs` checks, "lot page for B's lot (signed out / signed in): nothing non-public", now pass
on their own merit: the only allowed marker present is the published `R-NOID` report number, and no `77.77`. The search
API checks report "clean" with no exemption.

### 4. Earlier failures and environment events (not concealed)

1. **12-07 13:09 V2-UI crash (`querySelector` of null): environmental.**
   - The local Postgres checkpointer died at 13:07:57, and the database stayed hung in "reinitializing" until 12-09.
   - A snapshot restore then hung as well.
   - The hung processes were stopped, the shim was restarted and crash recovery completed.
   - The same unchanged suite passed 105/105 in isolation.
2. **Material-edit suite, after the fix.** The first run gave 86/87.
   - The one failure was a test mistake: it expected 409, but the server correctly refused with 422 because the
     revision was unreviewed again.
   - The check was corrected to accept any refusal, while still requiring the published value to be unchanged.
   - It then gave 87/87, and 87/87 again in the final run, **counted once**.
3. **12-09 ~15:44: Claude Code stopped the Postgres shim and the final sequence for low system memory.** By then:
   - `t-ui` had crashed after 21 checks: a 15 s timeout waiting for the inventory Receive form (`t-ui.mjs:176`), the
     same spot where the 12-03 pre-Phase-1 baseline crashed;
   - `t-refinements-ui` was interrupted after 13 checks with no failures.

   After the shim was restarted (authorized), each suite was run alone: **`t-ui` 43/43** and **`t-refinements-ui`
   58/58**. The `t-ui` crash is **classified as environmental** (timing under memory pressure): the identical build
   passed in isolation, the code path is inventory, which this assignment didn't touch, and the low-memory stop followed
   within minutes. The interrupted attempts are not counted.
4. The pre-fix material-edit run (36/58) is evidence of the defect and is **not** counted in the totals.

### 5. Final consolidated test totals (final implementation; one run per suite)

Final build: `next build` 12-09 15:26 (build id `pJuQbysrrO5GEhbvGlRQ-`). No application source file changed after it.
Each suite is counted once, from its final run.

| Suite | Executed | Passed | Failed | Run |
|---|---|---|---|---|
| Certificate unit (`t-coa-unit`) | 169 | 169 | 0 | 15:40 |
| Phase 1 migration, disposable DB (`t-coa-phase1-mig`) | 22 | 22 | 0 | 15:40 |
| Stage 3 migration (`t-migration`) | 35 | 35 | 0 | 15:40 |
| Package 1 migration (`t-refinements-mig`) | 44 | 44 | 0 | 15:40 |
| Phase 5 lot-release migration (`t-lot-release-mig`) | 25 | 25 | 0 | 15:40 |
| Database engine (`t-engine`) | 125 | 125 | 0 | 15:41 |
| Stage 3 API A (`t-api` PART=A) | 143 | 143 | 0 | 15:41 |
| Stage 3 browser (`t-ui`) | 43 | 43 | 0 | 15:50 |
| Stage 2 rebuilt (`t-stage2`) | 35 | 35 | 0 | 15:42 |
| Stage 1/2 regression (`t-regress`) | 36 | 36 | 0 | 15:43 |
| Stage 3 API B, simulation (`t-api` PART=B) | 40 | 40 | 0 | 15:43 |
| Package 1 app (`t-refinements-app`) | 66 | 66 | 0 | 15:43 |
| Package 1 browser (`t-refinements-ui`) | 58 | 58 | 0 | 15:53 |
| Package 2 browser (`t-visual2-ui`) | 105 | 105 | 0 | 15:30 |
| Package 3 browser (`t-visual3-ui`) | 182 | 182 | 0 | 15:36 |
| Package 3 signed-in comparison | 15 | 15 | 0 | 15:37 |
| Certificate connectivity (`t-certs`) | 56 | 56 | 0 | 15:28 |
| Phase 5 lot-release browser (`t-lot-release-ui`) | 34 | 34 | 0 | 15:38 |
| Certificate API (`t-coa-phase1-api`) | 169 | 169 | 0 | 15:53 |
| Certificate browser (`t-coa-phase1-ui`) | 30 | 30 | 0 | 15:54 |
| Material-edit safeguards (`t-coa-material-edit`, new) | 87 | 87 | 0 | 15:55 |
| **Total** | **1,519** | **1,519** | **0** | |

**0 skipped.** The harness has no skip mechanism, and **nothing was retried automatically.** Manual reruns are listed in
§4 and are counted once.

**Why 1,519 and not the anticipated 1,427:**
- 1,427 = 1,035 + 392, with no new tests.
- The new material-edit suite adds 87 checks.
- `t-coa-phase1-api` grew by 5 net: 164 → 169, with 2 checks replaced by 7.
- 1,427 + 87 + 5 = 1,519.

**Migration application checks** were rebuilt freshly at 12-09 15:40 in the `run-all.sh` order (ref1 → cc1 → cc2 → p1).
`coa-strength-id` (cc1), `lot-release-certificate` (cc2) and `coa-phase1` (p1) each ended with "Checks passed". These are
not counted as checks.

### 6. Final static verification (final working tree)

| Check | Result |
|---|---|
| TypeScript, `npx tsc --noEmit -p .` | **Exit 0, no errors** (12-09 15:25, after the last application change) |
| ESLint, `npx eslint . --ignore-pattern ".claude/**"` (project files; Git-ignored Claude Code worktree copies excluded) | **Exit 0: 0 errors, 8 warnings** (final run 12-09, after the test fixes). The 2 Phase 1 warnings found in the first run (unused helpers in `t-coa-material-edit.mjs` and `t-coa-phase1-ui.mjs`) were fixed. All 8 remaining warnings are pre-existing, in files Phase 1 didn't touch, and were left alone: `t-live-signed-out.mjs` (unused expression), `templates/route.ts` (unused import), `OrderStatusLookup.tsx` (`window.location.assign`), and unused `eslint-disable` directives in `AlertsPanel`, `CustomersPanel`, `FinancialsPanel`, `ForecastingPanel` and `LedgerPanel`. |
| Production build, `next build` (local test environment) | **Exit 0, "Compiled successfully"** (12-09 15:26, `build-final2.log`). Every suite in §5 ran on this build. |

### 7. Updated acceptance status (supersedes §40.11)

| Criterion | Status | Evidence / remaining limitation |
|---|---|---|
| P1-01 Admin auth / 2FA / no public access | **Passed** | P1-API AUTH. The 2FA enrollment flow is unchanged code and was not re-tested |
| P1-02 PDF integrity, drafts, synthetic isolation | **Passed** | P1-API PUBLIC (byte-for-byte), DRAFT, SYNTHETIC; P1-MIG; CERTS |
| P1-03 Mandatory publication requirements | **Passed** | Every gate is enforced for new publications **and for every revision**, including explicit approval (MAT-EDIT 87/87; P1-API CORRECTION APPROVAL) |
| P1-04 Manual confirmation, no scraping | **Passed** | Bound to URL, report number, PDF SHA-256 and laboratory id (UNIT lab binding; P1-API SHARED HOST; MAT-EDIT laboratory case) |
| P1-05 Extraction + manual correction | **Partially passed** | Passed on synthetic fixtures (UNIT, extraction comparison 48/48, P1-API RE-EXTRACT). **Live AI extraction and genuine laboratory (including Vanguard) PDFs: unable to verify.** Neither was tested; no authorized material or service was used |
| P1-06 Advisory vs mandatory | **Passed** | UNIT; P1-API |
| P1-07 Preview, audit, isolation | **Passed** | P1-API PREVIEW / AUDIT / MINIMIZATION; CERTS non-public checks with no exemption |
| P1-08 Ordinary chronology | **Passed** | UNIT chronology; P1-API |
| P1-09 Corrected reports | **Passed** | P1-API CORRECTION and CORRECTION APPROVAL; MAT-EDIT PDF association |
| P1-10 Late historical entry | **Passed** | P1-API HISTORICAL; P1-UI |
| P1-11 Retests + failed findings | **Passed** | UNIT; P1-API RETEST / ALERT. Public wording is Phase 2/3 work |
| P1-12 Cap/crimp | **Passed** | UNIT colors; P1-API COLORS; P1-UI. The preset vocabulary is for owner review |
| P1-13 Shared retrieval + retention | **Passed (Phase 1 scope)** | Contract, window, exact lot, revisions, withdrawal, warnings without values (P1-API, CERTS). Switching the live public search window on is deferred to Phase 2 by design (§40.17 decision 4) |
| P1-14 Inventory independence | **Passed** for the certificate foundation | P1-API INDEPENDENCE ×5, PROTECTED. The live product page's FIFO selection and the catalog indicator are Phase 2/3 work (§40.7) |
| P1-15 Verification + reporting | **Passed** | Every suite ran on the final build: 1,519/1,519. TypeScript, ESLint (0 errors) and the build are clean. Limitation: a single uninterrupted `run-all.sh` pass is not possible on this 8 GB machine; the suites run one at a time on the identical build |

**Section 4 of the assignment, confirmed on the final build:**
- **Public data minimization.**
  - No analytical values in public search or lot-page data: P1-API MINIMIZATION (10 checks); CERTS lot page and search
    with no exemption.
  - Warning categories are still published: "the public search still carries the report's warnings".
  - Original PDFs are still public: "PUBLIC: the original PDF is served byte-for-byte"; CERTS "the published one is
    served".
  - Findings are still available to authorized consumers: "pdp projection still has the values in its findings";
    "PREVIEW gives both projections … with findings".
- **Corrected-report approval.**
  - Not publishable without its own approval; approval doesn't publish; a later change withdraws it; the published
    version stays intact until replacement: P1-API CORRECTION APPROVAL (11) and MAT-EDIT.
  - Publication is atomic and audited: `applyRevision()` runs one transaction; `report_replaced` / `revision_published`
    carry `approvedBy` / `approvedAt` (MAT-EDIT, every case).
- **Laboratory identity confirmation.**
  - Bound to the laboratory id, URL, report number and PDF SHA-256.
  - A laboratory change invalidates the confirmation even on a shared host, and approval and publication stay blocked
    until renewed confirmation: UNIT lab binding (6), P1-API SHARED HOST, MAT-EDIT laboratory case.
  - Legacy published links stay protected: UNIT "public display tolerates a legacy confirmation without a PDF hash" and
    "public display of a legacy confirmation (no laboratory recorded) is unchanged".

### 8. Certificate migration and rollback requirements

**No change to the migration or to rollback.** `scripts/coa-phase1.mjs` is unchanged since 12-04 and freshly re-verified
on 12-09 (P1-MIG 22/22; apply "Checks passed"). The production order stays:
1. back up, or rely on point-in-time restore;
2. dry run;
3. `--apply`, which must end with "Checks passed";
4. then deploy the code, which requires the columns.

Rollback: revert the code first, and use `--rollback` only if no Phase 1 data has been recorded.

**One behavioral consequence for deployment.** Any revision pending in production at deployment, whether an edit or a
correction, starts with no approval. It must be reviewed, confirmed where applicable, approved and published again. The
production certificate state has not been inspected locally; the only production record known from earlier work is the
private KPV test record.

### 9. Remaining genuine limitations and unverified external behavior

- **Live AI extraction:** not tested; no live key was used. **Genuine laboratory PDFs, including Vanguard:** not
  tested. All extraction evidence comes from synthetic fixtures.
- **Production state** (the KPV test record's lot row, its backfill result, any pending revisions): not inspected. No
  production access was authorized.
- **Concurrency:** the new content binding of approvals (`approveRevision()`, `applyRevision()`) is enforced in SQL, but
  no test forces a true concurrent race. The sequential cases (a change after approval, a re-confirmation, a
  re-extraction) are tested.
- **Phone layouts** were checked by 390 px emulation, not on a device.
- **Memory:** a single uninterrupted `run-all.sh` pass cannot complete on this 8 GB machine. Suites run one at a time.
- **Behavior change for administrators:** a published certificate attached to the wrong lot or strength must now be
  withdrawn, with a reason, before the association is corrected. An ordinary edit no longer does both at once.
- **Provisional screenshots:** `p1-15`, `p1-17`, `p1-20` and `p1-21` show Phase 2/3 data in a provisional presentation.

### 10. Final deployment-readiness recommendation

**Every check passes on the final build:** 1,519 of 1,519 across all 21 suites, 0 failed, 0 skipped. TypeScript, the
production build and ESLint are clean (0 errors).

**All four material defects are fixed and covered by regression tests:**
- the public analytical-value exposure;
- corrected-report approval;
- laboratory identity binding;
- the ordinary-edit approval bypass.

**None of the remaining limitations is an unresolved defect:** live AI and genuine laboratory PDFs untested, production
state uninspected, no forced concurrency test.

**READY FOR SEPARATELY AUTHORIZED PRODUCTION MIGRATION AND DEPLOYMENT**

Order: migration dry run → apply ("Checks passed") → code deployment → the post-deployment checks in §40.18. Each step
needs separate authorization.

**STOP.**
