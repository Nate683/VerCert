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
