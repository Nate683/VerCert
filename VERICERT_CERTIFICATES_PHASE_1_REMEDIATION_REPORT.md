# VeriCert Certificates — Phase 1 Remediation Report

Date: 2026-12-16 · Baseline: `master` @ `b688b4f` (deployed Phase 1) · Scope: local only.

> **Status: implemented and tested locally. Nothing has been committed, pushed, deployed or applied to production.**
> Every figure comes from an actual run. The final regression on production build `8ZfTxS7-nI4QX7A_n9gBp` is **incomplete**: 20 steps passed, then the machine ran out of memory and nine existing suites were not re-run (Section 10). The tests used a disposable local Postgres in `C:/Users/NateR/vericert-test-env`, accessed through its network guard. The two audit certificates (KPV V260211-4 016 and CJC-1295 no DAC/Ipamorelin V260902-51 002) are **not present locally**. Every extraction result below therefore comes from **clearly labelled representative fixtures** built from the audit-derived values. It is **not exact-PDF verification**.

---

## 1. Executive summary

The remediation addresses each deficiency in the owner's audit at its root cause (Section 2), not at the symptom.

- **Dates.** "Date Released", "Release Date", "Issued", "Issue Date" and "Date of Issue" all map to **Date Issued**. **Date Tested** is read on its own.
  - Every printed date is listed with its label and page.
  - Conflicting dates are left empty and the reason is recorded.
  - An ambiguous numeric date (4/11/2026) is never guessed. It is resolved only by a new per-laboratory *date order* setting, or by unambiguous evidence in the same document.
- **Quantity and purity.** Both are now structured: components × samples, each value kept **as printed** with its method, page and source passage.
  - Blend labeled quantities come from the catalog's blend composition. **No ratio is ever assumed** (CJC 20 mg is never treated as 10/10).
  - A combined total (11.98 + 18.79 = 30.77 mg) is calculated only within one sample and is always labelled *calculated*.
- **Laboratory findings.** These are read from every page with positional table reconstruction. That covers continuation lines, analyte sub-tables (4 heavy metals and 16 residual solvents on the fixture), footnotes and per-vial columns.
  - Findings are matched against a **testing library of 46 built-in definitions** covering all 58 Section 16 capabilities.
  - Administrators can add **custom tests and aliases** with no code change.
  - Unknown result rows are reported as unrecognised. They are never dropped silently and never invented.
- **One authoritative assessment** (`src/lib/coa/measurements.ts`) now drives the editor checks, the advisories and the preview. This removes the contradictory "Passed / Not performed / Missing" messages.
  - **Owner policy:** measured quantity must be at least 100% of label, with **no maximum**.
  - Each component and each vial is judged on its own. Overfill never offsets underfill, and averaging never hides an underfilled vial.
  - Qualified purity is interpreted as an interval: >99.50% meets 99; 99.00 meets; 98.90 fails; <99.00 fails; a bound that doesn't settle the question (>98.50%) goes to review.
- **Re-extraction safety.** Re-extraction never re-adds a finding the administrator removed (removed-items ledger). It never overwrites a corrected finding; the PDF's differing reading is offered as an itemised discrepancy to accept.
- **Database.** The migration is **additive** (`scripts/coa-remediation.mjs`): dry run by default, one transaction on `--apply`, guarded rollback. On local copies it changed exactly one existing value, the default criterion's 120% maximum → none.

**Readiness:** not yet ready for deployment authorization. The final regression is incomplete: nine existing suites (including P1-API, P1-UI, LOT-REL and the visual suites) and the remediation API and browser suites have not been re-run on the final build because the machine ran out of memory (Section 10). Once they pass, the work can go to the owner for separate deployment authorization, subject to Section 16. The main open items are:

- Verification against the original audit PDFs.
- Running the migration on production before deploying the code.
- The AI-assisted extraction path, which is **unverified** here because no API key is present locally and it is blocked by design.

## 2. Root cause analysis

The full investigation, written before any change, is in `vericert-test-env/rem/CHECKPOINT-2-INVESTIGATION.md`. The evidence log is `rem/investigation-b688b4f.txt`, which ran the deployed b688b4f extraction on the fixtures. Line numbers below are from b688b4f.

| Deficiency | Root cause (b688b4f) | Classification |
|---|---|---|
| **Date Released not extracted** | The issuedOn label rule (`extract.ts` 387) knew "issued / reported / report date" but not "released / release date". Separately, `parsePrintedDate` (133–140) refuses `4/11/2026` because day and month are both ≤ 12, and nothing recorded which order the laboratory prints. | Missing rule + deliberate parser refusal with no laboratory convention |
| **Missing blend component quantities** | `quantityResult` / `quantityMg` were single scalars (types.ts 84–85, DB columns). The rule kept the first labelled line and its first "N mg" (391, `pick` 332–342). The second component sits on an unlabelled continuation line. The same cause dropped KPV vials 2–3 (purity and quantity). | Data-model limitation + parser limitation |
| **Missing laboratory findings** | `unpdf.extractText` joins a line's items with at most one space, so the table parser (split on `\|`/TAB/3+ spaces, 399) never recognised the header "Test Method Result" on a typeset PDF. Positional data (`extractTextItems`) was unused. There was a fixed 7-name list (396), no analyte model, and the note "<test>: not on the certificate" (319) asserted absence when parsing had merely failed. | Parser limitation + missing rules + data-model limitation |
| **Contradictory quantity messages** | Two independent paths in `criteria.ts evaluateCriteria`. The dedicated quantity check (59–75) said "Passed". The required-tests loop (77–82) looked only in `testResults`, so a required `quantity` produced "Not performed". `validate.ts` 213 then added "Missing". The duplicate React key `quantity` (panel 893) made it worse. The extraction snapshot was frozen at upload, so a value typed in later still showed "Not found in the PDF". | Logic contradiction + stale snapshot |
| **Qualified purity** | `parseResultNumber` (criteria.ts 27–32) returns null for ">99.50%", so the check was always "requires review". There was no interval logic for > ≥ < ≤ or ranges. The default quantity window was 100–120%. | Acceptance-logic limitation + superseded policy |

## 3. Exact changed files

All changes are uncommitted working-tree changes on top of `b688b4f`. The two untracked files present at the start (`VERICERT_CERTIFICATES_PHASE_1_REPORT_SECTIONS_40_16_TO_END.md`, `VeriCert_Group_2_Audit_Report.txt`) were **not touched**.

**Modified (11 files; +1,163 / −200 lines):**

| File | Purpose |
|---|---|
| `src/lib/coa/types.ts` | Structured types: `Analyte`, `Measurement`, `QuantityComponent`, `QuantityData`, `PurityData`, `RemovedItem`, `ResultOrigin`; `TestResult` gains id / definitionId / category / analytes / page / footnote / sample / origin / review / corrected. `CoaRecord.purityData / quantityData / removedItems`. `ExtractionReport.pages / dateCandidates / unrecognized / skippedRemoved / engine`; discrepancy `label / page / value`. `Laboratory.dateOrder`. `TEST_CATEGORIES` (7), `RESULT_FORMATS`, `TestDefinition`. |
| `src/lib/coa/store.ts` | Reads and writes the new JSON columns and `date_order`. Test-definition and alias storage. Read-only access to the catalog's blend compositions (`listBlendCompositions`). |
| `src/lib/coa/extract.ts` | `inspectPdf` adds positional lines (`extractTextItems`). Rules use cell-aware picks, the Release/Issued vocabulary, structured tests, dates and measures. The gate verifies every date candidate (conflicts, ambiguity, laboratory order), findings through the library, analytes, measurements and page provenance. The "not on the certificate" notes are removed. Engine tag `structured-1`. |
| `src/lib/coa/criteria.ts` | Built on the single assessment (`assessRecord`). Required tests are resolved against dedicated purity/quantity. "Not located" → requires review. "Measured quantity … (no maximum)" wording. Blend labels detected. |
| `src/lib/coa/validate.ts` | "Not located" warnings list only fields **still empty**. The wording no longer claims "not in the PDF". |
| `src/lib/coa/admin.ts` | Library and blends in context. `resolveComponents` (catalog components, exact name match only). Itemised `mergeStructured` on re-extraction. `trackEdits` (removed-items ledger, corrected marking). Cleaners for structured input (limits: 80 findings, 40 measurements, 12 components). Itemised `accept_extracted`. `testingLibrary()`. The overview returns the library. |
| `src/lib/coa/report-view.ts` | The product-page projection (pdp only) carries every measurement, components with labeled quantities, calculated totals (`calculated: true`), the laboratory-reported total, the assessment state and detail, and per-finding analytes, footnote and sample. Public search still carries **no** findings. |
| `src/app/api/executive/certificates/settings/route.ts` | Lab `dateOrder` (MDY/DMY/unset). Criteria: a quantity maximum is refused unless it is the unchanged legacy value or removed. New `test_definition` / `test_alias` POST, `GET` library, `DELETE ?alias=`. Every method requires the executive (command) session. |
| `src/components/executive/CertificatesPanel.tsx` | Mounts the structured editors and the testing library. The single "as printed" inputs remain while a record has ≤ 1 plain measurement (kept in sync). Extraction panel: still-empty fields, date candidates with pages, unrecognised rows, skipped-removed items. Discrepancy labels and pages. Unique check keys. Lab date-order select. Legacy-max keep/remove control. |
| `src/components/executive/CertificatePreviewDialog.tsx` | The private preview shows per-component/per-vial measurements, catalog labeled quantities, the calculated total (labelled), the shared assessment wording, analytes and footnotes. No unit is shown after "ND". |
| `scripts/coa-phase1.mjs` | **Authorized** stale header-comment fix only (no executable change). |

**New:**

| File | Purpose |
|---|---|
| `src/lib/coa/library.ts` (243) | Built-in testing library (46 definitions, aliases, methods, known analytes), dedicated purity/quantity aliases, `normName`, `buildLibrary`, `matchTestName`, `customId`, `SECTION_16` reconciliation rows. |
| `src/lib/coa/layout.ts` (87) | Positional line/cell reconstruction from PDF.js text items (`linesFromItems`); text fallback (`linesFromText`); `layoutText` for grounding. |
| `src/lib/coa/structured.ts` (317) | `readStructured`: results tables by header role, analyte sub-tables, continuation lines, per-vial columns, "Name (method): result" lines, footnotes by marker per page, table carry across pages, labelled date candidates, page-furniture skipping. |
| `src/lib/coa/measurements.ts` (265) | **The one authoritative assessment:** `readPrinted` (interval reading of qualifiers/ranges/ND), `againstMinimum`, `assessQuantity`, `assessPurity`, `totals`, `summary`, legacy adapters. |
| `src/components/executive/CertificateStructured.tsx` (335) | `MeasurementsEditor`, `FindingsEditor` (grouped, searchable, expandable, analytes, library picker), `TestLibrarySettings` (7 groups, search, custom test form, alias form). |
| `scripts/coa-remediation.mjs` (213) | Additive migration (Section 5). |
| `docs/certificates-phase1-remediation/` | Section 36 screenshots + `INDEX.md` (Section 13). |
| `VERICERT_CERTIFICATES_PHASE_1_REMEDIATION_REPORT.md` | This report. |

**Note on `docs/certificates-phase1/`.** My CP1 baseline run of the existing Phase 1 UI suite overwrote these committed screenshots, because the suite writes there. I restored them with `git checkout -- docs/certificates-phase1/` and they are unchanged versus `b688b4f`. The test harness now honours `SHOTS_DIR`, and `rem-seq.sh` now sends them to `vericert-test-env/rem/<tag>-p1-shots/` (the final run stopped before P1-UI, so none were written).

## 4. Data architecture

Everything is stored on the certificate record (JSONB). That keeps the Phase 1 revision, correction and approval model intact, because a revision is still one record snapshot. **Inventory is not read or written, except that** the catalog's `blend_components` is read (read-only) as the authority for labeled component quantities. The approved dependency direction is preserved: certificates do not depend on inventory.

- **Component** (`QuantityComponent`): `{ key, name, productSlug, labeledMg, labeledSource: "catalog" | "manual" | null }`.
  - For a blend strength, components come from the catalog; extracted names are matched to catalog names, slugs and alternate names by **exact normalised key**, never fuzzily.
  - An unmatched extracted component is kept with `labeledMg: null`, which makes the record *incomplete* rather than invented.
  - Only an administrator's manual entry may set a labeled quantity the catalog does not provide.
- **Measurement** (`Measurement`): `{ id, componentKey, sample, position, printed, method, page, source, origin: extracted|manual|legacy, review?, corrected?, note? }`.
  - Used for both purity and quantity. `printed` is always the text as printed; the figure is derived from it at assessment time, never stored as truth.
- **QuantityData**: `{ components[], measurements[], reportedTotal (laboratory-printed, as printed), notPerformed (printed statement), located: extracted|incomplete|not_located }`. **PurityData**: `{ measurements[], notPerformed, located }`.
- **Laboratory finding** (`TestResult`, extended): `{ id, key, definitionId, name, category, method, result, limit, status (laboratory-reported; never inferred), reportedStatus, page, source, sample, footnote, analytes[], origin, corrected, review }`.
- **Analyte** (`Analyte`): `{ name, result (as printed; "ND" stays "ND"), unit, loq, lod, limit, reportedStatus, sample }`. LOQ and LOD are detection limits, not acceptance limits.
- **RemovedItem** ledger: `{ fingerprint, kind, label, removedAt, removedBy }`. Re-extraction never re-adds an item whose fingerprint is in the ledger.
  - Finding fingerprint: `finding:<key>|<method>|<sample>`.
  - Measurement fingerprint: `<kind>:<componentKey>|<sample>|<printed>`.
- **Legacy records** (`purity_data` / `quantity_data` NULL, i.e. every production record today) are read through adapters as one *legacy* measurement each. Nothing is converted.
  - A legacy single quantity on a **blend** is assessed as *incomplete*, never as a complete measurement.

## 5. Database migrations

`scripts/coa-remediation.mjs` is certificate-only and additive:

- `coa_records`: `purity_data JSONB`, `quantity_data JSONB`, `removed_items JSONB` (nullable, no default).
- `coa_laboratories`: `date_order TEXT` + `CHECK (date_order IS NULL OR date_order IN ('MDY','DMY'))`.
- New tables `coa_test_definitions`, `coa_test_aliases`.
- **The single value change (owner policy, Section 11):** the default criterion (`product_slug '*'`) loses its maximum **only if it still holds exactly the original 120**.
  - Product-specific criteria are **never changed**. Any that hold a maximum are listed for owner review.

**Safeguards.**

- Dry run by default: it prints the preconditions, the current state, the plan and the owner-review list, and writes nothing.
- `--apply` runs one transaction and then verifies.
- Fingerprints before and after cover every certificate table, strengths, products, blend compositions, inventory objects, `vc_lot_update` and `lot_certificate_alerts`.
- It is idempotent (IF NOT EXISTS / exact-match guards).
- `--rollback` is refused while any remediation data exists. Otherwise it removes only what the script added, and restores the default maximum only if this script removed it.

**Results (local only, on a fresh copy of `snap_p1` = production schema after Phase 1).**

| Run | Result | Log |
|---|---|---|
| Migration test suite `t-coa-rem-mig.mjs` (dry run writes nothing, atomic failure leaves nothing behind, apply, constraints, idempotent re-apply, rollback refused while data exists, clean rollback, re-apply) | 34/34, first run | `rem/rem-mig-run1.txt` |
| Real script, dry run, via `local.sh` | exit 0; plan as above; product-specific maxima: none; legacy blend quantities: none | `rem/rem-dryrun.txt` |
| Real script, `--apply`, via `local.sh` | exit 0; all fingerprints identical except the criteria row (default max 120 → none) | `rem/rem-apply.txt` |
| Final regression run (fresh chain ref1 → cc1 → cc2 → p1 → rem) | see Section 10 | `rem/final-rem-*.txt` |

**Production order (when separately authorized):**

1. Run the dry run and review its owner-review list (product-specific maxima, legacy blend quantities).
2. Run `--apply`.
3. Deploy the code. The code reads the new columns, so the migration must go first.

**Rollback considerations:**

- Code rollback alone is safe: the old code ignores the new columns.
- The schema rollback is guarded and becomes impossible once structured data has been recorded, by design (it would lose evidence).
- The two earlier production migrations (`coa-strength-id`, `coa-phase1`) were **not re-run and not rolled back**.

## 6. Laboratory testing library

**Built-in:** 46 definitions in 7 categories, plus dedicated purity and quantity aliases. Methods and analytical techniques are attached to their testing objective as methods and aliases, not as duplicate definitions. Examples:

- LC-MS/MS identity is the **identity** definition with method LC-MS/MS.
- ICP-MS is a method of **heavy metals / elemental impurities**.
- The distinctions the owner listed are kept as separate definitions: bioburden ≠ sterility; conformity ≠ USP 905 content uniformity; TFA ≠ full counterion profile; spectral identity ≠ sequence confirmation; chromatographic purity ≠ net peptide content.
- Only documented findings populate results; a definition never implies a test was performed.

**Reconciliation matrix.** The matrix is generated from the code and checked mechanically, not written by hand:

- Generator: `node --import ./ts-hooks.mjs rem-matrix.mjs` → `vericert-test-env/rem/rem-matrix.md`.
- Result: **58/58 Section 16 rows verified.** For each row it checks that the definition exists and that any quoted alias, method or analyte is actually on it. It also checks whether the item's own printed name is recognised automatically.
- Completeness against the assignment text: `rem-sec16-check.mjs` → `rem/rem-sec16-check.txt`.
  - Every capability line in Section 16 maps to a row.
  - The 17 unmatched lines are 13 rules or prose sentences, plus 4 earlier mentions ("Sterility", "Fentanyl", "TFA", "Residual solvents") covered by `sterility`, `fentanyl`, `tfa` and `residual_solvents`.

The matrix columns, for every row:

- **Manual entry** is "yes" for every row: any definition can be added from the findings picker, and dedicated items through the purity/quantity editors.
- **Automatic extraction:** "yes — printed name recognised" for 57 rows. The exception is the catch-all *Other advanced analytical findings*, which is selected by hand or by a custom alias.
- **Evidence:** REM-UNIT, REM-API LIBRARY and REM-UI r10–r14.

| Group | Section 16 item | Definition | Implemented as | Auto (name) |
|---|---|---|---|---|
| A–H | 58 items | see `rem/rem-matrix.md` (full table, 58 rows) | definition / alias / method / analyte / dedicated | 57 yes; 1 catch-all |

The full 58-row table is reproduced in **Appendix A** at the end of this report.

**Custom tests and aliases (no code change).**

- Settings → Testing library → *Add a custom test*: name, category (7), result format (qualitative / numeric / analytes / text), methods, units, limits, active.
  - The id `custom_<slug>` is stable and never changes.
  - A name already recognised (built-in name or alias) is refused (409), pointing to the existing test.
  - Built-ins cannot be edited (400).
  - Creations and updates are audited.
- *Add a printed name (alias)* maps a laboratory's wording to any definition, or to dedicated purity/quantity.
  - The same alias cannot point to two tests (409), and a built-in name cannot be taken (409).
  - Only administrator-added aliases can be removed.
- Proven end to end (REM-API LIBRARY, 15 checks):
  1. An unknown row is reported as unrecognised.
  2. After the custom test is created, re-extraction records it as a finding (category *advanced*, result as printed).
  3. After an alias is added, a second certificate printing the alias maps to the same test.
- **Extraction limitations:**
  - Names are matched exactly after normalisation (case, punctuation, `<71>` → `71`), never fuzzily, so a novel spelling needs an alias.
  - The AI path is unverified (Section 15).
- **No external laboratory-service research was done**, as instructed.

## 7. Owner policy reconciliation

- **Minimum 100%, no maximum.**
  - The migrated default criterion reads minimum 100% with maximum NULL, as the REM-API POLICY check confirms against the database.
  - The settings route refuses to set any maximum (400, "Measured quantity has a minimum only (owner policy)…").
  - The editor shows "No maximum (owner policy)".
  - Check detail wording: "(required ≥ 100% of the labeled quantity; no maximum)".
- **Legacy maxima never auto-fail.**
  - A product-specific maximum stored before the policy is kept by the migration for owner review.
  - In the app it produces **requires review** with "(owner review — not a failure)" and **never** *failed*. REM-API LEGACY MAX: 13.50 mg (135%) against a stored 120% → requires review.
  - Settings lets the owner keep it unchanged or remove it, but not change it (400). After removal the same vial passes.
- **Per component, per sample.**
  - KPV vials 11.40 / **9.80** / 11.17 mg fail on vial 2, although their average (10.79 mg) is ≥ 10 mg (REM-API SAMPLES).
  - KLOW Blend: KPV **9.70 mg** fails although GHK-Cu, BPC-157 and TB-4 are overfilled (REM-UI, screenshot r09).
- **No assumed ratios.** With the blend strength unresolved, no labeled quantity is invented (REM-API BLEND). Labeled quantities come only from the catalog (CJC/Ipamorelin 5 mg / 5 mg) or from an administrator.
- **Calculated total.** 11.98 + 18.79 = 30.77 mg appears only within the same sample, only for exact mg values, and only with ≥ 2 components. It is always labelled "calculated — not printed by the laboratory" in the editor (r07) and the preview (r18).
- **Contradictory messages eliminated.**
  - One assessment feeds the checks, advisories and preview.
  - A required "quantity" or "purity" test resolves to the dedicated check instead of a second "not performed" line.
  - "Not located" items are *requires review*, never *not performed*.
  - Check keys are unique.
  - Failure wording: "1 result is below the minimum — Vial 2: 9.80 mg = 98% of 10 mg — below the 100% minimum."
- **Product-specific configurations needing owner review:** none in the local copy of the production schema. In production this can only be confirmed by the migration's dry run (owner-review list), which I am not authorized to run against production.

## 8. Extraction evidence

**Source of evidence: representative fixtures (`vericert-test-env/rem-fixtures.mjs`), NOT the original audit PDFs.**

- The fixtures are positioned, multi-page PDFs built from the audit-derived values in Sections 3, 20 and 21.
- Their layout is an assumption: label wording, column positions, header text and footnote wording.
- Each page carries "REPRESENTATIVE TEST FIXTURE – not a laboratory document".
- Probe logs on the final code: `rem/final-probe-B.txt` and `rem/final-probe-A.txt` (`node --import ./ts-hooks.mjs rem-probe.mjs B|A`).

**Certificate B — CJC-1295 no DAC/Ipamorelin, report V260902-51 002 (3 pages)**

| Field | Expected (audit-derived) | Actual (final code) | Page | Result |
|---|---|---|---|---|
| Report number | V260902-51 002 | V260902-51 002 | 1 | ✔ |
| Date Issued (from "Date Released") | 2026-09-25 | 2026-09-25 (also printed on pp. 2–3; consistent) | 1 | ✔ |
| Date Tested | not printed → empty | empty, listed as not located | — | ✔ |
| Lot | Blue Cap | Blue Cap | 1 | ✔ |
| Compound / product | CJC-1295 no DAC/Ipamorelin → blend product | matched to `cjc-1295-ipamorelin-blend` | 1 | ✔ |
| Nominal | 20 mg | "20 mg" printed; **not** used as a ratio; catalog strength 5 mg / 5 mg set by the administrator | 1 | ✔ |
| Purity | >99.50% | ">99.50%" (HPLC-UV/VIS) → meets 99% | 1 | ✔ |
| Quantity components | CJC-1295 no DAC 11.98 mg; Ipamorelin 18.79 mg | both, each tied to its catalog component | 1 | ✔ |
| Combined | 30.77 mg (calculated) | 30.77 mg, labelled calculated | — | ✔ |
| Identity | HPLC-UV/VIS, "Pass – Matches Ref. Standard" | same; laboratory status passed | 1 | ✔ |
| Heavy metals | ICP-MS; As 0.01, Cd 0.01, Pb 0.01, Hg 0.005 (LOQ ppm), ND | 4 analytes, LOQs and "ND" as printed | 2 | ✔ |
| Bacterial endotoxins | LAL, <5.00 EU/mg | same | 2 | ✔ |
| Sterility | USP 71, No Growth Detected | same | 2 | ✔ |
| Residual solvents | GC-MS, 16 analytes | 16 analytes, LOQs, "ND" | 3 | ✔ |
| TFA | Ion Chromatography, ND – <0.10% | same | 3 | ✔ |
| Absent tests | no fentanyl, bioburden, chromium | none recorded | — | ✔ |
| Traps | address digits, accreditation #6377.01 | not taken as report number/lot | 1 | ✔ |

**Certificate A — KPV, report V260211-4 016 (2 pages)**

| Field | Expected | Actual | Result |
|---|---|---|---|
| Report number / lot / compound / nominal | V260211-4 016 / LS-KPV102.V.2026 / KPV / 10 mg | same (page 1) | ✔ |
| Date Issued "4/11/2026" — no laboratory date order | must not be guessed | empty; reason "day and month order is ambiguous — … (or set the laboratory's date order)" | ✔ |
| … with the laboratory's order set to month-first, after re-extraction | 2026-04-11 | 2026-04-11 | ✔ |
| Purity per vial | >99.80% ×3 | 3 measurements, Vial 1–3 | ✔ |
| Quantity per vial | 11.05 / 11.32 / 11.17 mg | 3 measurements, Vial 1–3 → passed (each ≥ 10 mg) | ✔ |
| Heavy metals | 4 analytes | 4 analytes (LOQs assumed; not given for A) | ✔ |
| Bacterial endotoxins | "Pass – <5.00 EU/mg*" + footnote | result as printed, laboratory status passed, footnote attached | ✔ |
| Bioburden | "Pass – No Growth Detected" | same | ✔ |
| Absent | no sterility, fentanyl | none recorded | ✔ |

More extraction checks in REM-UNIT (144 checks), all on the final code:

- A same-row header variant (report number and release date on one row).
- Conflicting dates.
- An ambiguous date alongside a different unambiguous one, which counts as a conflict.
- Day-first laboratories.
- Text-only (`|`-separated) layouts.
- Continuation lines.
- Footnotes.
- Not-performed statements.

**The AI-assisted path is classified *unverified*:**

- No API key is configured locally, and the guard blocks the provider.
- Where configured, it sends the same PDF text, now with its positional layout, to the already-configured provider. That adds no new service and no new data.
- Its output passes the same source-grounding gate.
- The rules' structured findings, dates and measurements are always merged in.

## 9. Acceptance criteria matrix

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Date Released / Issued / Issue Date / Release Date → Date Issued | **Passed** | REM-UNIT; REM-API BLEND; r01 |
| 2 | Date Tested read independently | **Passed** | REM-UNIT (both orders, absent) |
| 3 | Conflicting dates → review, never fabricated | **Passed** | REM-API DATES (conflict); REM-UNIT |
| 4 | Ambiguous numeric dates not guessed; laboratory date order | **Passed** | REM-API DATES; r06 (A dated after order set) |
| 5 | Purity qualifiers (>, ≥, <, ≤, ranges, ND) | **Passed** | REM-UNIT; REM-API PURITY (5 cases) |
| 6 | Two-component blend quantities | **Passed** | REM-API BLEND; r04 |
| 7 | Multi-component blend quantities | **Passed** | REM-UI KLOW (4 components); r05 |
| 8 | Sample vials, each judged | **Passed** | REM-API SAMPLES; r06 |
| 9 | Overfill never offsets underfill; no averaging | **Passed** | REM-API SAMPLES; REM-UI K; r09 |
| 10 | Minimum 100%, no maximum; legacy 120% never fails | **Passed** | REM-API POLICY + LEGACY MAX; r08 |
| 11 | No assumed blend ratios | **Passed** | REM-API BLEND (unresolved strength) |
| 12 | Calculated combined total, same sample, labelled | **Passed** | REM-API PREVIEW; r07, r18 |
| 13 | Contradictory quantity messages eliminated | **Passed** | COA-UNIT (updated assertions, Section 10); REM-API SAMPLES wording; r17 |
| 14 | Findings found on all pages, with source and page | **Passed** (representative fixtures) | REM-API BLEND; r10, r15 |
| 15 | Individual heavy-metal and residual-solvent analytes | **Passed** | r13, r14 |
| 16 | Testing library (Section 16, groups A–H) | **Passed** | `rem/rem-matrix.md` 58/58; r11 |
| 17 | Searchable, expandable interface in 7 groups | **Passed** | REM-UI; r10, r11 |
| 18 | Custom tests and aliases without code changes | **Passed** | REM-API LIBRARY; r12 |
| 19 | Manual corrections preserved on re-extraction; removed items stay removed | **Passed** | REM-API LEDGER; r16 (P1-UI: baseline only, not re-run on final build) |
| 20 | Field-level expected vs actual | **Passed** (fixtures) | Section 8 |
| 21 | Private preview / shared data contract | **Passed** | REM-API PREVIEW; r18 (P1-API: baseline only) |
| 22 | Cap/crimp custom color persistence | **Passed** | REM-UI Colors; r19 (P1-UI: baseline only) |
| 23 | Test-record publication protection | **Passed** | REM-UI; r20 (P1-API: baseline only) |
| 24 | Protected inventory safeguards untouched | **Passed** | REM-API INDEPENDENCE; LOT-MIG (final); migration fingerprints (LOT-REL UI: baseline only) |
| 25 | Additive migration with a dry run on disposable DBs | **Passed** | Section 5 |
| 26 | Exact original audit PDFs extracted correctly | **Unverified** — PDFs not available locally; production access not authorized | — |
| 27 | AI-assisted extraction of the new structures | **Unverified** — no key locally; provider blocked by design | — |
| 28 | Production migration / deployment | **Deferred** — requires separate owner authorization | Section 16 |
| 29 | Laboratory link for the Vanguard record | **Deferred (unchanged by instruction)** — no automatic confirmation; CHECK LINK not restored; matching safeguards unchanged | `git diff` (no changes to verification/link code) |

## 10. Regression testing

> **The final full regression is INCOMPLETE.** It ran on final build `8ZfTxS7-nI4QX7A_n9gBp` and completed 20 steps, all passing. During the 21st step (R1-UI) Claude Code stopped it and the local Postgres shim because the machine ran critically low on memory (8 GB RAM, other applications open). I did not restart it: restarting needs the owner's go-ahead once memory allows. **The nine Phase 1 / visual suites listed under "Not re-run on the final build" have NOT been verified against the final code**, and neither have the two remediation browser/API suites in their final form.

**Static checks (final tree):**

- `npx tsc --noEmit -p .`: exit 0 (`rem/final-tsc.txt`).
- `npx eslint src scripts`: 0 errors, 8 warnings (`rem/final-eslint-src.txt`). All 8 are pre-existing and in files this work did not touch.
- `npx eslint .`: 911 errors, all inside `.claude/worktrees/` (other checkouts, not this tree; `rem/final-eslint.txt`).
- `bash local.sh npx next build`: exit 0, BUILD_ID `8ZfTxS7-nI4QX7A_n9gBp` (`rem/final-build.txt`).

**Final regression on the final build.** Command: `REM_MIG=1 bash rem-seq.sh final` (log `rem/final-seq.txt`). Each app suite runs alone via `p1-app-one.sh` on a fresh `snap_rem`.

| Suite (command) | CP1 baseline (b688b4f) | Final build | Log |
|---|---|---|---|
| COA-UNIT `node --import ./ts-hooks.mjs t-coa-unit.mjs` | 169/169 | **169/169** | final-coa-unit.txt |
| MIG `node t-migration.mjs` | 35/35 | **35/35** | final-migration.txt |
| R1-MIG `node t-refinements-mig.mjs` | 44/44 | **44/44** | final-r1-mig.txt |
| cc1 apply `scripts/coa-strength-id.mjs --apply` (local copy) | OK | **OK** | final-cc1-mig.txt |
| LOT-MIG `node t-lot-release-mig.mjs` | 25/25 | **25/25** | final-lot-mig.txt |
| cc2 apply `scripts/lot-release-certificate.mjs --apply` (local copy) | OK | **OK** | final-cc2-mig.txt |
| P1-MIG `node t-coa-phase1-mig.mjs` | 22/22 | **22/22** | final-p1-mig.txt |
| p1 apply `scripts/coa-phase1.mjs --apply` (local copy) | OK | **OK** | final-p1-apply.txt |
| ENGINE `node t-engine.mjs` | 125/125 | **125/125** | final-engine.txt |
| REM-UNIT `node --import ./ts-hooks.mjs t-coa-rem-unit.mjs` | new | **144/144** | final-rem-unit.txt |
| REM-MIG `node t-coa-rem-mig.mjs` | new | **34/34** | final-rem-mig.txt |
| remediation dry run / `--apply` via `local.sh` | new | **exit 0 / exit 0, checks passed** | final-rem-dryrun.txt, final-rem-apply.txt |
| API-A `t-api.mjs` | 143/143 | **143/143** | final-api-A.txt |
| UI `t-ui.mjs` | 43/43 | **43/43** | final-ui.txt |
| S2 `t-stage2.mjs` | 35/35 | **35/35** | final-stage2.txt |
| REG `t-regress.mjs` | 36/36 | **36/36** | final-regress.txt |
| API-B `--sim t-api.mjs` | 40/40 | **40/40** | final-api-B.txt |
| R1-APP `t-refinements-app.mjs` | 66/66 | **66/66** | final-r1-app.txt |

**Not re-run on the final build** (the run was stopped). These figures are baseline results on unmodified b688b4f, **not** the final code:

| Suite | CP1 baseline (b688b4f) | Final build |
|---|---|---|
| R1-UI `t-refinements-ui.mjs` | 58/58 | **interrupted** (partial log `final-r1-ui.txt`, no failures before it stopped) |
| V2-UI `t-visual2-ui.mjs` | 103/105 (2 pre-existing, date-dependent) | not run |
| V3 `t-visual3-ui.mjs` | 180/182 (2 pre-existing, date-dependent) | not run |
| V3-SIGNED-IN `t-visual3-baseline.mjs compare` | 15/15 | not run |
| CERTS `--sim t-certs.mjs` | 56/56 | not run |
| LOT-REL `t-lot-release-ui.mjs` | 34/34 | not run |
| P1-API `t-coa-phase1-api.mjs` | 169/169 | not run |
| P1-UI `t-coa-phase1-ui.mjs` | 30/30 | not run |
| MAT-EDIT `t-coa-material-edit.mjs` | 87/87 | not run |

**Remediation API and browser suites (run earlier on build `GsMeFwOcJLHNKFdqkK_JL`, fresh `snap_rem`; all runs recorded):**

| Suite | Run 1 | Run 2 | Run 3 | Cause of earlier failures |
|---|---|---|---|---|
| REM-API `t-coa-rem-api.mjs` | crashed at 49 pass / 2 fail | 77/81 | **81/81** | All test-side. Run 1: the rejection field is labelled "issue date", not `issuedOn`, and `required_tests` is `text[]`. Run 2: the tagged custom-test name overflowed into the next column in the fixture, and a guessed library-count threshold was wrong. The application behaved correctly in every failed check. |
| REM-UI `t-coa-rem-ui.mjs` | 25/26 | **26/26** | — | Test-side: a triple-click didn't select the input text before typing. |

The only source change after build `GsMeFwOcJLHNKFdqkK_JL` was in `CertificatePreviewDialog.tsx`: no unit after "ND", and the LOQ shown with its unit. So screenshot `r18-private-preview.png` still shows the earlier "ND ppm" wording. REM-API and REM-UI have **not** been re-run on the final build.

**Earlier runs during development (initial failures recorded):**

- COA-UNIT on the new criteria: run 1 was 167/169. The two failures were intended semantic changes: a dedicated check whose value is *not located* is now *requires review* ("not located" wording) instead of *not performed*, and the quantity detail must no longer read "10 mg =" when nothing was measured. The two assertions in `t-coa-unit.mjs` (~161 and ~204) were updated with a justification comment, not deleted or weakened to pass trivially. Run 2: 169/169.
- REM-UNIT: run 1 143/144 (same-row header variant didn't read the report number) → cell-aware pick fix → 144/144.

**Pre-existing failures (baseline, unrelated):** V2-UI and V3 each fail 2 checks. They pin `estimated_available_on = 2026-12-15`, a date that has passed (today is 2026-12-16), and `estimatedAvailabilityLabel()` (`src/lib/products/estimated-availability.ts:73`) hides past dates by design. Not changed.

**To complete the regression** (when the owner agrees and memory allows), from `C:/Users/NateR/vericert-test-env`:

1. Restart the shim: `node pg-shim.mjs`.
2. Rebuild `snap_rem` and run each remaining suite alone, e.g. `REM_MIG=1 bash rem-seq.sh final2`, which re-runs everything. Alternatively, `SNAP=rem bash p1-app-one.sh rem/<log> <suite>` for each of R1-UI, V2-UI, V3, V3-SIGNED-IN, CERTS, LOT-REL, P1-API, P1-UI, MAT-EDIT, REM-API and REM-UI, after `node db-snapshot.mjs save rem` has been refreshed by the chain.

## 11. Security verification

- **Administrative authorization.** Every new and changed route requires the executive (command) session.
  - The settings GET, POST and DELETE refuse signed-out users and customers with 401 (REM-API AUTH, 3 checks).
  - The certificate, preview and contract routes keep their existing checks (code unchanged — `git diff`; P1-API AUTH passed at baseline but was not re-run on the final build).
  - Library and alias changes are audited (`coa_audit`).
- **Input safety.**
  - Structured client input is cleaned server-side with length and count limits (80 findings, 80 analytes per finding, 40 measurements, 12 components).
  - Only a *manual* labeled quantity is accepted from the client; catalog quantities are always re-derived server-side.
  - Test names reject control characters and `<`/`>`.
  - Dates must match MDY/DMY.
- **Untrusted PDFs.**
  - PDF text is data only: every extracted value must be grounded in the document text and pass context and boundary checks.
  - Nothing from a PDF is executed or rendered as HTML.
  - Unknown rows are reported, never auto-created as definitions.
- **Test-record isolation.**
  - Synthetic records cannot be published: Publish is disabled in the UI, and the server returns 409 (REM-UI r20; P1-API at baseline).
  - No fixture record was ever published (REM-API PRIVACY: all hidden and unpublished, none in public search).
- **PDF protections.** No change to the PDF routes, hashing, the byte-for-byte serving or the confirmed-link binding (`git diff` shows no changes there). The P1-API suite that covers them passed at baseline but was **not** re-run on the final build (Section 10).
- **Public data minimisation.** Analytical values (measurements, analytes) appear only in the executive product-page projection and the private preview. Public verification search carries no findings (P1-API check "public search projection has none" — baseline only; REM-API PRIVACY confirms fixture records are absent from public search).
- **External services.** No new dependency or service was added. The network guard blocked all outbound traffic during tests, including Next.js telemetry.

## 12. Protected functionality

Not modified (none of these files appear in `git diff`):

- The inventory release safeguard in `vc_lot_update`.
- The reconciliation-lot restriction.
- The `lot_certificate_alerts` table and its scheduled processing.
- `releaseBlock()` and `syncLotCertificateAlerts()`.
- Order-history certificate links.
- Verification and laboratory-link matching, with no automatic link confirmation and CHECK LINK not restored.
- Storefront, checkout, inventory and catalog code.

Evidence:

- The migration fingerprints show `vc_lot_update`, `lot_certificate_alerts`, strengths, products, blend compositions and inventory unchanged.
- REM-API INDEPENDENCE shows inventory and alert fingerprints unchanged across every certificate action.
- On the final build, LOT-MIG, API A/B, UI, Stage 2, REGRESS and R1-APP passed. LOT-REL, R1-UI, V2, V3 and V3-SIGNED-IN were **not** re-run (memory; Section 10).

## 13. Screenshots

All are in `docs/certificates-phase1-remediation/` (index: `INDEX.md`). They were generated by `t-coa-rem-ui.mjs` (run 2, 26/26) on build `GsMeFwOcJLHNKFdqkK_JL`, which differs from the final build only in the preview's "ND" unit wording (so `r18` shows "ND ppm"): headless Edge, 1440 px, local production build, representative fixtures, nothing published.

| File | Requirement (Section 36) |
|---|---|
| `r01-date-released.png` | Correct automatic Date Released extraction (with printed dates and pages) |
| `r02-qualified-purity.png`, `r02b-qualified-purity-acceptance.png` | Qualified purity and its acceptance interpretation |
| `r03-single-compound.png` | Single-compound measured quantity |
| `r04-two-component-blend.png` | Two-component blend quantity extraction |
| `r05-multi-component-blend.png` | Multi-component blend (4 components) |
| `r06-multiple-vials.png`, `r06b-multiple-vials-purity.png` | Multiple sample vial measurements |
| `r07-combined-calculated.png` | Combined measured quantity calculation (labelled calculated) |
| `r08-minimum-only-criteria.png` | Minimum-only criteria; legacy max shown keep/remove only |
| `r09-component-underfill.png` | Individual component underfill detection |
| `r10-findings-populated.png` | Automatically populated laboratory findings (grouped) |
| `r11-testing-library.png` | Expanded laboratory testing library |
| `r12-custom-test.png` | Custom laboratory test creation |
| `r13-heavy-metal-analytes.png` | Individual heavy-metal analytes |
| `r14-residual-solvent-analytes.png` | Individual residual-solvent analytes |
| `r15-source-and-pages.png` | Source evidence and PDF page references |
| `r16-correction-preserved.png`, `r16b-corrected-marker.png` | Manual correction preserved after re-extraction |
| `r17-consistent-messages.png` | Consistent acceptance messages |
| `r18-private-preview.png` | Private certificate preview |
| `r19-cap-crimp-persisted.png` | Custom cap and crimp color persistence |
| `r20-test-record-protected.png` | Test-record publication protection |

Additional technical evidence is in `C:/Users/NateR/vericert-test-env/rem/`: every suite log (initial and rerun), the migration dry run and apply, the extraction probes, the generated matrix, and `REMEDIATION-PROGRESS.md`.

## 14. Engineering decisions (made without explicit owner direction)

1. **Structured data as JSONB on the record, not new child tables.** Phase 1's revision, correction and approval model works on whole-record snapshots. Child tables would have needed a parallel revision system. The structures are validated server-side.
2. **The laboratory date-order setting.** "Never fabricate a date" plus real day/month ambiguity needs an explicit, owner-controlled convention. The order is never inferred from a single date. Same-document evidence counts only if it is unambiguous and consistent.
3. **The catalog `blend_components` is the authority for labeled component quantities** (read-only). The certificate's printed nominal ("20 mg") is never divided. Extracted component names match catalog names only exactly.
4. **Legacy product-specific maxima are kept but review-only.** The owner set the minimum-only policy. Changing other product configurations in production is outside this authorization, so they are listed by the dry run, flagged for review in the app, and can be removed (not raised) in Settings.
5. **"Not located" means *requires review*, not *not performed*.** A parsing miss is not evidence of absence. This changed two existing COA-UNIT assertions; see Section 10 for the justification.
6. **The laboratory status of a finding without a printed overall result is *requires review*.** Example: heavy metals where every analyte is ND. A pass is never inferred from analyte values, because only the laboratory's printed status or the administrator's confirmation counts.
7. **Unrecognised result rows are reported, not recorded.** This avoids inventing findings while still making the gap visible. An administrator resolves it with a custom test or an alias.
8. **Calculated totals only within one sample, ≥ 2 components, exact mg values, always labelled calculated.** No total is computed for a single compound across vials.
9. **The single "as printed" inputs are kept** while a record has at most one plain measurement. This preserves the Phase 1 workflow and its tests; multi-value records use the structured editor only.
10. **Custom test ids are permanent (`custom_<slug>`) and built-ins are immutable.** This keeps stored findings stable across renames.
11. **Findings only in the executive product-page projection.** Public verification data stays minimal (Phase 1 Section 27.3).

## 15. Remaining limitations

- **The original audit PDFs have not been verified.** Results are on representative fixtures whose layout is an assumption. Real PDFs may use different label wording, column spacing, rotated text, images or multi-line headers.
  - Positional reconstruction depends on column gaps. Text that overlaps the next column (seen with an artificially long fixture name) merges cells; the affected row is then reported as unrecognised, not mis-recorded.
- **AI-assisted extraction is unverified** (no key locally; blocked by design). Whether production has a key configured is unknown.
- **Scanned PDFs (no text layer) are still not extracted.** This is unchanged; they are left for manual entry.
- **Existing production records** keep their legacy single values and are not converted. A legacy blend record shows *incomplete* until an administrator enters per-component values or re-extracts.
- **The catch-all "Other advanced analytical findings"** is selected by hand, or by alias.
- **Pre-existing, date-dependent test failures** (V2-UI, V3) are unrelated to certificates. Their fixtures pin `estimated_available_on = 2026-12-15`, which is in the past as of 2026-12-16. They are not changed, because that is a test-author or owner decision.
- **The 390 px phone layout of the new editors** was exercised only through the existing P1-UI phone checks (no horizontal overflow) and the m02 editor screenshot. There is no dedicated phone screenshot per new editor.
- **No signed-in live (production) checks** were possible, by authorization.

## 16. Release readiness

**Not yet ready for deployment authorization: the regression must be completed first.** Not deployed, committed or pushed. Prerequisites, in order:

0. Complete the final regression (Section 10): restart the local shim, then re-run the nine Phase 1 / visual suites plus REM-API and REM-UI on the final build, one at a time. Pass condition: no failures other than the 2 + 2 pre-existing date-dependent checks in V2-UI / V3 (not yet shown on the final build). Re-generate `r18-private-preview.png`.

1. Owner review of this report and the screenshots, plus an exact-PDF check: upload the two audit PDFs in a local or preview environment (not production) and compare with Section 8.
2. Owner decisions:
   - the date order for Vanguard (month-first is assumed from the audit's 9/25/2026);
   - any product-specific maxima listed by the production dry run;
   - whether AI-assisted extraction is enabled (API key).
3. Authorization to commit and push.
4. Production migration: `node scripts/coa-remediation.mjs` (dry run, review), then `--apply`, **before** deploying the code.
5. Deployment, then signed-in owner checks of the Certificates section, using test records only (never published).

Phase 2 and Phase 3 were **not started**.

---

## Appendix A — Section 16 reconciliation matrix (generated)

Generated by `rem-matrix.mjs` from `src/lib/coa/library.ts` (58 rows; all verified). Source file: `vericert-test-env/rem/rem-matrix.md`.

| Group | Section 16 item | Definition | Implemented as | Manual entry | Automatic extraction (name recognition) | Check |
|---|---|---|---|---|---|---|
| A | Identity | `identity` (Identity) | definition: definition | yes | yes — printed name recognised | verified |
| A | Spectral identity | `identity` (Identity) | method: method Spectral (alias "Spectral Identity") | yes | yes — printed name recognised | verified |
| A | HPLC-based identity | `identity` (Identity) | method: method HPLC-UV/VIS / HPLC (alias "HPLC Identity") | yes | yes — printed name recognised | verified |
| A | Mass spectrometry identity | `identity` (Identity) | method: method Mass spectrometry (MS) (alias "Mass Spectrometry Identity") | yes | yes — printed name recognised | verified |
| A | LC-MS identity confirmation | `identity` (Identity) | method: method LC-MS (alias "LC-MS Identity Confirmation") | yes | yes — printed name recognised | verified |
| A | LC-MS/MS identity confirmation | `identity` (Identity) | method: method LC-MS/MS (alias "LC-MS/MS Identity Confirmation") | yes | yes — printed name recognised | verified |
| A | ATR-FTIR spectroscopy | `identity` (Identity) | method: method ATR-FTIR (alias "ATR-FTIR Spectroscopy") | yes | yes — printed name recognised | verified |
| A | Peptide mapping | `peptide_mapping` (Peptide mapping) | definition: definition | yes | yes — printed name recognised | verified |
| A | Peptide sequence confirmation | `sequence_confirmation` (Peptide sequence confirmation) | definition: definition | yes | yes — printed name recognised | verified |
| A | Amino acid analysis | `amino_acid_analysis` (Amino acid analysis) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| A | Chiral analysis | `chiral_analysis` (Chiral analysis) | definition: definition | yes | yes — printed name recognised | verified |
| A | Disulfide linkage analysis | `disulfide_linkage` (Disulfide linkage analysis) | definition: definition | yes | yes — printed name recognised | verified |
| B | Appearance | `appearance` (Appearance) | dedicated: dedicated Appearance field (definition routes to it) | yes | yes — printed name recognised | verified |
| B | Solubility | `solubility` (Solubility) | definition: definition | yes | yes — printed name recognised | verified |
| B | pH | `ph` (pH) | definition: definition | yes | yes — printed name recognised | verified |
| B | Karl Fischer water or moisture content | `water_content` (Water content (Karl Fischer)) | definition: definition (method Karl Fischer) | yes | yes — printed name recognised | verified |
| B | Net peptide content | `net_peptide_content` (Net peptide content) | definition: definition (distinct from purity) | yes | yes — printed name recognised | verified |
| B | Benzyl alcohol content | `benzyl_alcohol` (Benzyl alcohol content) | definition: definition | yes | yes — printed name recognised | verified |
| C | Sterility, USP 71 | `sterility` (Sterility (USP <71>)) | definition: definition (method USP <71>) | yes | yes — printed name recognised | verified |
| C | Bacterial endotoxins | `endotoxins` (Bacterial endotoxins) | definition: definition | yes | yes — printed name recognised | verified |
| C | Bioburden, USP 61 | `bioburden` (Bioburden (USP <61>)) | definition: definition (distinct from sterility) | yes | yes — printed name recognised | verified |
| C | Total aerobic microbial count | `tamc` (Total aerobic microbial count) | definition: definition | yes | yes — printed name recognised | verified |
| C | Total yeast and mold count | `tymc` (Total yeast and mold count) | definition: definition | yes | yes — printed name recognised | verified |
| C | Specified microorganism testing | `specified_microorganisms` (Specified microorganisms) | definition: definition (analytes per organism) | yes | yes — printed name recognised | verified |
| C | Other microbiological findings | `microbiology_other` (Other microbiological finding) | definition: definition | yes | yes — printed name recognised | verified |
| D | Heavy metals | `heavy_metals` (Heavy metals) | definition: definition (analytes per element) | yes | yes — printed name recognised | verified |
| D | Elemental impurities | `elemental_impurities` (Elemental impurities) | definition: definition (analytes per element) | yes | yes — printed name recognised | verified |
| D | Fentanyl screening | `fentanyl` (Fentanyl) | definition: definition | yes | yes — printed name recognised | verified |
| D | Trifluoroacetic acid (TFA) | `tfa` (TFA (trifluoroacetic acid)) | definition: definition (distinct from counterion profile) | yes | yes — printed name recognised | verified |
| D | Residual solvents analysis | `residual_solvents` (Residual solvents) | definition: definition (analytes per solvent) | yes | yes — printed name recognised | verified |
| D | Counterion analysis | `counterion_analysis` (Counterion analysis) | definition: definition (analytes per counterion) | yes | yes — printed name recognised | verified |
| D | Counterion profile | `counterion_analysis` (Counterion analysis) | alias: alias "Counterion Profile" of counterion analysis | yes | yes — printed name recognised | verified |
| D | Acetate content | `acetate_content` (Acetate content) | definition: definition (also an analyte of counterion analysis) | yes | yes — printed name recognised | verified |
| D | Chloride content | `chloride_content` (Chloride content) | definition: definition (also an analyte of counterion analysis) | yes | yes — printed name recognised | verified |
| D | Impurity identification | `impurity_identification` (Impurity identification) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| D | Related substances | `related_substances` (Related substances) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| E | Conformity | `conformity` (Conformity) | definition: definition (distinct from USP <905>) | yes | yes — printed name recognised | verified |
| E | Vial-to-vial consistency | `vial_consistency` (Vial-to-vial consistency) | definition: definition | yes | yes — printed name recognised | verified |
| E | Batch consistency | `batch_consistency` (Batch consistency) | definition: definition | yes | yes — printed name recognised | verified |
| E | USP 905 content uniformity | `content_uniformity` (Content uniformity (USP <905>)) | definition: definition (method USP <905>) | yes | yes — printed name recognised | verified |
| E | Sample-to-sample variability | `sample_variability` (Sample-to-sample variability) | definition: definition | yes | yes — printed name recognised | verified |
| F | Container closure integrity (CCI) | `container_closure_integrity` (Container closure integrity (CCI)) | definition: definition (distinct from cap inspection) | yes | yes — printed name recognised | verified |
| F | Cap integrity | `cap_integrity` (Cap integrity) | definition: definition | yes | yes — printed name recognised | verified |
| F | Seal integrity | `seal_integrity` (Seal integrity) | definition: definition | yes | yes — printed name recognised | verified |
| F | Extractables | `extractables` (Extractables) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| F | Leachables | `leachables` (Leachables) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| G | Stability testing | `stability` (Stability testing) | definition: definition | yes | yes — printed name recognised | verified |
| G | Degradation analysis | `degradation` (Degradation analysis) | definition: definition (analytes) | yes | yes — printed name recognised | verified |
| G | Additional chromatographic purity testing | `additional_purity` (Additional chromatographic purity) | definition: definition (separate from the dedicated purity field) | yes | yes — printed name recognised | verified |
| G | Ion-exchange chromatography (IEX) | `iex` (Ion-exchange chromatography (IEX)) | definition: definition | yes | yes — printed name recognised | verified |
| G | Hydrophilic interaction liquid chromatography (HILIC) | `hilic` (Hydrophilic interaction chromatography (HILIC)) | definition: definition | yes | yes — printed name recognised | verified |
| G | Size-exclusion chromatography (SEC) | `sec` (Size-exclusion chromatography (SEC)) | definition: definition | yes | yes — printed name recognised | verified |
| G | Other advanced analytical findings | `advanced_other` (Other advanced analytical finding) | definition: definition | yes | by method/alias only (printed name → none) | verified |
| H | Chromatographic purity | `dedicated:purity` | dedicated: dedicated purity structure (every sample; qualified results) | yes | yes — printed name recognised | verified |
| H | Measured peptide quantity | `dedicated:quantity` | dedicated: dedicated quantity structure | yes | dedicated structure (read from the purity / quantity rows) | verified |
| H | Individual blend component quantities | `dedicated:quantity` | dedicated: quantity components | yes | dedicated structure (read from the purity / quantity rows) | verified |
| H | Individual sample vial measurements | `dedicated:quantity` | dedicated: measurements per sample (purity and quantity) | yes | dedicated structure (read from the purity / quantity rows) | verified |
| H | Appearance (dedicated field) | `appearance` (Appearance) | dedicated: dedicated Appearance field | yes | yes — printed name recognised | verified |
