## Reconciled acceptance matrix — all three assignments

Status values: **Passed** · **Failed** · **Partial** · **Unverified** · **Deferred**.

Unless marked otherwise, the evidence is an actual run on the FINAL build `vIOKKvB0Om2VxaBLkeist`, or on the final
source for pure suites, in the final5 regression of 2026-12-18. Logs are in `vericert-test-env/rem/final5-*.txt` and
`rem3/final5-*.txt`.

Evidence categories, cited in each row:

- **[L]** verified locally
- **[F]** representative fixture: constructed from the assignment's values, not the laboratory PDF
- **[X]** external AI performance, unverified
- **[P]** production configuration, unverified
- **[O]** deferred exact original-PDF verification
- **[A]** deferred live owner acceptance

### M1. This assignment — the seven owner decisions

| # | Requirement | Expected | Actual | Suite / evidence | Status |
|---|---|---|---|---|---|
| D1.1 | AI configuration documented | Provider, model, variables, local enablement, transmitted data, safeguards, timeout/retry/fallback, usage/cost, validation, provenance | All ten areas documented from code and local configuration; values were never read | `rem3/doc-ai-integration.md` [L] | Passed |
| D1.2 | AI cannot approve | Stays pending / needs review | pending / needs_review; the Approve request is refused with 422 | AI-AUTH [L][F] | Passed |
| D1.3 | AI cannot publish | Hidden; publish refused | Hidden; 409 | AI-AUTH | Passed |
| D1.4 | AI cannot release inventory | Inventory lots and alerts unchanged | Fingerprints equal before and after | AI-AUTH | Passed |
| D1.5 | AI cannot accept quality | The criterion is not met when the value is underfilled | Quantity "failed" (9.10 of 10 mg) | AI-AUTH | Passed |
| D1.6 | AI cannot confirm a laboratory link | Recorded, unconfirmed | `link_confirmed_at` is null | AI-AUTH | Passed |
| D1.7 | AI cannot acknowledge a failed finding, or turn it into Pass | Failure kept; nothing acknowledged | "Fail – 12.5 EU/mg" kept; the AI's "Pass" was rejected; `warnings_acknowledged` is null | AI-AUTH | Passed |
| D1.8 | AI cannot resolve a genuine product/strength/lot conflict | The printed value is kept; the conflict stays an error, including after re-extraction | 20 mg kept; `identity_strength` is an error on both runs. **Defect found and fixed:** an AI that omitted the strength could previously hide the conflict | AI-AUTH, AI-GATE IDENTITY | Passed |
| D1.9 | Deterministic fallback works with AI disabled | Rules-only extraction, full results | The whole regression runs with AI off; AI-GATE NO KEY; FALLBACK down/refusal/garbage/hang | AI-GATE; every suite [L] | Passed |
| D1.10 | Bounded provider call | The fallback finishes within the routes' 120 s | 40 s × (1 + 1 retry); hang → rules in about 3.6 s with a 1.5 s test timeout. **Defect fixed:** the SDK defaults (10 min × 3 attempts) exceeded 120 s | AI-GATE BOUND/HANG | Passed |
| D1.11 | Live provider quality, pricing, confidentiality terms | — | Not tested; no external request was made | — [X][P] | Unverified |
| D2.1 | Vanguard MDY verified locally | 4/11/2026 → April 11, 2026 only when MDY is set; empty and reported otherwise | As expected | REM-UNIT "A: issuedOn …"; DATES [F] | Passed |
| D2.2 | Production procedure for the Vanguard date order | Step-by-step, audited, no host change | Written | `rem3/proc-vanguard-date-order.md` | Passed (document) |
| D2.3 | Vanguard MDY set in production | — | Not done (not authorized) | — [P][A] | Deferred |
| D3.1 | Quantity policy: minimum 100%, no maximum | 100% meets; 130% passes; a legacy maximum is review only, never a failure | As expected | REM-UNIT quantity/criteria; ACCEPT | Passed |
| D3.2 | Dry-run listing before the removal procedure | 5 read-only sections; nothing written | As expected, locally | MAXIMA M1–M5; final5 rem dry run [L] | Passed |
| D3.3 | Removal procedure | Keep or remove only; setting or raising a maximum refused; audited | As expected | MAXIMA; `rem3/proc-legacy-maxima.md` | Passed |
| D3.4 | Production listing reviewed by the owner | — | Not run against production | — [P][A] | Deferred |
| D4.1 | Strength-correction instructions complete | Not clipped on desktop or at 390 px | Full rule sentence; labelled inputs ≥ 150 px; no clipping | VIS STRENGTH; v01, v02 | Passed |
| D4.2 | Long analyte names readable | Whole name visible | Auto-height fields; no hidden overflow | VIS LONG NAMES; v03, v04 | Passed |
| D4.3 | Persistent labels (analyte, result, unit, LOQ, LOD, acceptance limit, laboratory status, sample, method) | Visible beside each value on phone; column headings on desktop | As expected | VIS LABELS; EDITOR-SHOTS | Passed |
| D5.1 | Dynamic dates in the ORIGINAL V2-UI and V3 | No pinned past date | `FUTURE_DATE` = Chicago today + 365 | V2-UI 105/105, V3 182/182 (originals; the repository copies are byte-identical) | Passed |
| D6.1 | Limits refuse instead of cutting | Exact-byte 4 MiB boundary; 1,000 / 1,001 analytes; PDF kept | As expected. Two remaining silent cuts (strength correction 60, alias 80) converted to refusals | LIMITS | Passed |
| D7.1 | Owner checklists A and B | Every value from the assignment | A1–A17, B1–B20 | `OWNER_ACCEPTANCE_CHECKLISTS.md` | Passed (document) |
| D7.2 | Checklists performed on the original PDFs | — | Not performed | — [O][A] | Deferred |

### M2. Section 10 list (representative fixtures, local)

| # | Requirement | Expected | Actual | Suite | Status |
|---|---|---|---|---|---|
| S1 | Single compound | One measurement, judged against the label | 10.62 of 10 mg → passed (106.2%), no total | ACCEPT SINGLE; EXTRACT 1 | Passed |
| S2 | 2-component blend | One measurement per component; a calculated same-sample total | As expected (61.8 mg total) | ACCEPT BLEND 2; EXTRACT 2; REM-API BLEND | Passed |
| S3 | 3-component | Same | 72.1 mg | ACCEPT BLEND 3; EXTRACT 3 | Passed |
| S4 | 4-component | Same | 82.4 mg | ACCEPT BLEND 4; EXTRACT 4; REM-UI KLOW | Passed |
| S5 | 5-component | Same | 87.55 mg | ACCEPT BLEND 5; EXTRACT 5 | Passed |
| S6 | More than 5 components | Same | 7 components, 94.76 mg | ACCEPT BLEND 7; EXTRACT 7 | Passed |
| S7 | Missing measurements | Incomplete, review; no total | As expected | ACCEPT MISSING MEASUREMENT | Passed |
| S8 | Unknown labeled quantities | `missing_component_quantity`, review; no ratio | As expected | ACCEPT UNKNOWN LABELED QUANTITY | Passed |
| S9 | Multiple vials | Each judged; no cross-vial total | As expected | ACCEPT MULTIPLE VIALS; REM-UNIT A vials | Passed |
| S10 | Incompatible units | mcg and % never compared as mg | Review | ACCEPT UNITS | Passed |
| S11 | Missing units | A figure without a unit is not assumed to be mg | Review | ACCEPT UNITS (defect fixed 12-18) | Passed |
| S12 | Qualified quantity | > / NLT / ≥ / < / ranges / ND handled without inventing a figure | As expected | ACCEPT QUALIFIED (7) | Passed |
| S13 | Component underfill | Fails; not offset by another component | 4.80 of 5 mg failed | ACCEPT COMPONENT UNDERFILL | Passed |
| S14 | Sample underfill | Fails; never averaged away | 9.80 of 10 mg failed (mean 10.79) | ACCEPT SAMPLE UNDERFILL | Passed |
| S15 | Same-sample totals only | Per sample; never across vials; withheld for qualified or µg | As expected | ACCEPT TOTALS (4) | Passed |
| S16 | Incomplete blends | Incomplete → review; a legacy single value on a blend → review | As expected | REM-UNIT quantity; criteria | Passed |
| S17 | Genuine product/strength conflicts | An error; no bypass; approve/publish blocked | As expected | STRENGTH; STRENGTH-UI; REM-API; AI-AUTH; VIS | Passed |
| S18 | Valid correction of extraction candidates | Accepted only if the PDF prints the value and it matches the chosen strength | As expected | STRENGTH; STRENGTH-UNIT | Passed |
| S19 | Multi-page findings | Page numbers kept | Pages 1–3 | REM-UNIT B; REM-API | Passed |
| S20 | Multi-page analyte tables | Continued panels kept whole | As expected; 1,000 analytes over 23 pages | CONT-UNIT; INTEGRITY; LIMITS | Passed |
| S21 | Preserved manual corrections | Kept on re-extraction | As expected | REM-API LEDGER; P1-API; MAT-EDIT | Passed |
| S22 | Removed-item protection | Stays removed | As expected | REM-API LEDGER | Passed |
| S23 | Custom tests and aliases | No code change; alias refusal without silent cut | As expected | REM-API LIBRARY; REM-UNIT library; LIMITS | Passed |
| S24 | Provenance | Source passage and page for every item; extracted / entered / corrected by hand | As expected. Per-item AI vs rules is not distinguished (disclosed limitation) | REM-UNIT; P1-UI; doc §9 | Passed (with disclosed limitation) |
| S25 | Laboratory results separated from internal criteria | Laboratory status never rewritten; criteria separate | As expected | REM-UNIT "the printed laboratory 'Pass' …"; COA-UNIT | Passed |
| S26 | Private preview | Opens; marked private | As expected | REM-UI r18; VIS v11; P1-UI | Passed |
| S27 | Publication safeguards | Test records never published; conflicts block | As expected | P1-API; REM-UI r20; AI-AUTH; VIS PRIVACY | Passed |

### M3. Section 13 protected functionality (none of these areas' files changed — inventory, orders, storefront, checkout, verification routes; see P14 for the shared report-view module)

| # | Item | Evidence | Status |
|---|---|---|---|
| P1 | Inventory-side certificate release safeguards | LOT-MIG; LOT-REL UI; remediation apply fingerprints (`vc_lot_update` unchanged) | Passed |
| P2 | Inventory reconciliation restrictions | Stage 2 (S2); LOT-REL | Passed |
| P3 | Certificate-loss alerts | CERTS; LOT-REL; AI-AUTH (alerts unchanged) | Passed |
| P4 | Order-detail and account-history certificate access | CERTS; API-A | Passed |
| P5 | Published certificate chronology | CERTS; P1-API | Passed |
| P6 | Original laboratory PDFs | LIMITS (byte-identical PDF on a refused structure); P1-API | Passed |
| P7 | Laboratory verification links | P1-API (no automatic confirmation); AI-AUTH | Passed |
| P8 | Certificate audit history | P1-API; MAXIMA (audited `criteria_saved`) | Passed |
| P9 | Manual corrections | MAT-EDIT; REM-API | Passed |
| P10 | Retest and correction history | P1-API; P1-UI | Passed |
| P11 | Private test-certificate protections | P1-API; REM-UI r20; VIS | Passed |
| P12 | Administrator authorization | REM-API AUTH; P1-API AUTH | Passed |
| P13 | Storefront and checkout | API-A/B, UI, REG, R1-APP/UI, V2-UI, V3, V3-SIGNED-IN | Passed |
| P14 | No Phase 2/3 public presentation change | No storefront page or component changed. `report-view.ts` (remediation, not this assignment) changed only the `ReportFindings` projection, which reaches the executive contract and preview routes (`withFindings` is set only in `contract.ts`). `reportWarnings`, used by public search, is unchanged. Public search carries no findings (P1-API) | Passed |

### M4. Earlier assignments carried forward (re-proved by the final5 run unless noted)
- Remediation report §9 rows 1–25: Passed, now on the final build (the suites listed there were all re-run in final5).
  - Row 26 (exact original PDFs) is Deferred [O].
  - Row 27 (live AI) is Unverified [X]. Mock-provider behaviour is now Passed (AI-GATE, AI-AUTH).
  - Row 28 (production migration/deploy) is Deferred.
  - Row 29 (Vanguard link) is unchanged and Deferred.
- Remediation Appendix A, the 58-row testing library: Passed (REM-UNIT library; `rem/rem-matrix.md`).
- Final-corrections addendum §1.1–1.7: Passed. The defects stay fixed; the covering suites (STRENGTH, STRENGTH-UNIT, LIMITS, DATES, AI-GATE, CONT-UNIT, ACCEPT, P1-API) passed in final5.

### M5. Visual acceptance (Section 12) — VIS run 2, 43/43, final build; phone = 390 px emulation

| # | Item | Expected | Actual | Evidence | Status |
|---|---|---|---|---|---|
| V1 | Complete strength-correction instructions | Full rule; labelled inputs; nothing clipped | As expected on desktop and 390 px; Approve disabled | v01, v02 | Passed |
| V2 | Readable long analyte names | Whole name visible | 5 long names whole; no hidden overflow | v03, v04 | Passed |
| V3 | Persistent labels with populated values | Labels beside values (phone) / column headings (desktop) | 6 analyte labels + 5 measurement/finding labels verified | v04–v06, v03 | Passed |
| V4 | LOQ and LOD presentation | Separate labelled columns; called detection limits | As expected | v03, v04 | Passed |
| V5 | ND presentation | ND as printed, never 0 | As expected | v03, v06, v08 | Passed |
| V6 | Structured blend measurements | Per component; calculated total labelled | 11.98 + 18.79 = 30.77 mg, "calculated — not printed" | v05, v07 | Passed |
| V7 | Full desktop editor | Renders, fits | 1376 px wide | v09, e01 | Passed |
| V8 | Full mobile editor at 390 px | Renders, fits | 358 px editor; emulation only | v10, e02 | Passed (emulation) |
| V9 | No horizontal overflow | Page ≤ viewport; no element past the edge | Checked at every capture | VIS overflow checks | Passed |
| V10 | Private preview | Opens, marked private | As expected | v11, r18 | Passed |
| V11 | Physical-device testing | — | Not done | — [A] | Deferred |
| V12 | Other clipped placeholders | — | "+ Component" placeholder clipped at 390 px (outside Decision 4's list) | v05 | Partial (cosmetic, disclosed) |
