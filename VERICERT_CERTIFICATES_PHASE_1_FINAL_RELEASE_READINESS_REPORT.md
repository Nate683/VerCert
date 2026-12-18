# VeriCert Certificates — Phase 1: Final Release-Readiness Report

**Date:** 2026-12-18.

**Scope:** the owner-approved final refinements (Decisions 1–7) on top of:
- the Phase 1 remediation (report of 12-16);
- the final corrections (addendum of 12-18).

**Status:** nothing committed, pushed or deployed. Production was not accessed. No production migration was run, no
certificate was published, and Phases 2 and 3 were not started. **Phase 1 is not formally closed.** Exact original-PDF
verification and live owner acceptance are still outstanding.

**Determination: ready for owner release review** (Section 18).

> **Deployment note (2026-12-18, production deployment):** the owner has not yet authorized external transmission of
> certificate data. Before deployment, a certificate-specific switch was therefore added: certificate AI extraction now
> requires BOTH `ANTHROPIC_API_KEY` AND `COA_AI_EXTRACTION_ENABLED=true`, and is **disabled by default**. Statements below that AI
> extraction is "ON whenever the key is set" describe the build reviewed here (`vIOKKvB0Om2VxaBLkeist`). They are superseded
> by the deployed build (`BwJFYLRGpKfcrUNfQ-EkF` locally). The Executive Assistant still uses the key unchanged. See
> `VERICERT_CERTIFICATES_PHASE_1_PRODUCTION_DEPLOYMENT_REPORT.md`.

---

## 1. Executive summary

- **All seven owner decisions are implemented or documented, and verified locally:**
  - Decision 1: AI-assisted extraction documented and bounded, with the authorization boundary proven by test.
  - Decision 2: Vanguard MDY verified, and a production procedure written.
  - Decision 3: quantity policy (minimum 100%, no maximum), with a read-only maximum listing before any removal.
  - Decision 4: interface — complete correction instructions, readable long names, persistent labels.
  - Decision 5: dynamic dates in the original V2-UI and V3 suites.
  - Decision 6: limits that refuse instead of cutting.
  - Decision 7: owner checklists for Certificates A and B.
- **Two real defects were found and fixed** in this assignment, both in AI-assisted extraction:
  1. An AI proposal that omitted or replaced the printed strength, compound or lot could make a **genuine conflict
     disappear**. The deterministic reading is now always kept for the identity checks, and any disagreement is shown
     to the administrator.
  2. The provider call used SDK defaults (10-minute timeout, 2 retries), which exceed the routes' 120 s limit. A slow
     provider would have **lost the upload** before the rules fallback ran. The call is now bounded to 40 s with
     1 retry.
- **Two silent truncations were turned into refusals:**
  - a strength correction longer than 60 characters;
  - an alias longer than 80 characters.
- **Final regression on the final build `vIOKKvB0Om2VxaBLkeist`:** 38 suites, **2,162 checks, 0 failures**, plus 4
  migration-apply verifications and the dry run. Each server suite ran alone from a fresh snapshot. tsc is clean.
  ESLint shows 0 errors and the 8 pre-existing warnings.
- **Not verified, and not claimed:**
  - live AI provider quality, pricing and confidentiality terms;
  - production configuration;
  - the original laboratory PDFs;
  - physical-device phone testing;
  - live owner acceptance.

## 2. Evidence categories used in this report

| Tag | Meaning |
|---|---|
| **[L] Verified local** | An actual run in this environment, on the final build or final source, in the final5 regression (2026-12-18 15:55–16:28) |
| **[F] Representative fixture** | Constructed from the assignment's values. The layout is an assumption, not the laboratory's PDF |
| **[R] Previously completed unaffected regression** | **None is relied on.** Every suite was re-run on the final build (Section 12) |
| **[B] Actual final-build testing** | Server suites against `next start` of build `vIOKKvB0Om2VxaBLkeist`, identified by source hashes (`rem3/final5-build-hashes.txt`); no source file is newer than the build |
| **[X] Unverified external AI performance** | Only a local mock provider was used. No external request was made, and the real key was never read or used |
| **[P] Unverified production configuration** | Production was not accessed |
| **[O] Deferred exact original-PDF verification** | The two audit PDFs are not available locally, and retrieving them was not authorized |
| **[A] Deferred live owner acceptance** | The checklists are prepared but not performed |

## 3. Resolution of the seven owner decisions

| Decision | Resolution | Evidence | Status |
|---|---|---|---|
| 1. AI assists, humans authorize | Documented (Section 5). Bounded call. Identity floor. AI cannot approve, publish, release inventory, accept quality, confirm a link, acknowledge a failure, or resolve a conflict. Rules fallback works with AI off | AI-AUTH 24/24, AI-GATE 36/36, the whole regression with AI off [L][F]; live provider [X] | Passed locally; live AI unverified |
| 2. Vanguard date order MDY | Verified locally; production procedure written | REM-UNIT, DATES 19/19 [L][F]; procedure Section 6 | Passed locally; production setting deferred [P][A] |
| 3. Quantity: minimum 100%, no maximum | Policy verified. Read-only dry-run listing (5 sections) before any removal. Removal is keep-or-remove only, audited | REM-UNIT, ACCEPT, MAXIMA 24/24 [L] | Passed locally; production listing deferred [P] |
| 4. Interface refinements | Complete strength-correction instructions; long names in full; persistent labels | VIS 43/43, EDITOR-SHOTS 11/11, v01–v11 [L][F] | Passed (desktop + 390 px emulation); one cosmetic item disclosed |
| 5. Dynamic dates in the original V2-UI / V3 | `FUTURE_DATE` = Chicago today + 365 days in the ORIGINAL suites. The repository copies are byte-identical | V2-UI 105/105, V3 182/182 [L][B] | Passed |
| 6. Refuse, never cut | Exact 4 MiB save boundary; 1,000 / 1,001 analytes; the PDF is kept when a structure is refused; two remaining silent cuts converted | LIMITS 39/39 [L][B] | Passed |
| 7. Owner checklists A and B | Written with every value from the assignment (A1–A17, B1–B20) | `docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md` | Document passed; performance deferred [O][A] |

## 4. Changed files and reasons

### 4.1 Changed in this assignment

The other modified and new files were already present at the start of this assignment and are recorded in the
baseline (`rem3/start-tracked.diff`, `rem3/start-hashes.txt`).

| File | Change | Reason |
|---|---|---|
| `src/lib/coa/extract.ts` | Bounded provider call: `AI_TIMEOUT_MS` 40,000 and `AI_MAX_RETRIES` 1. `COA_AI_TIMEOUT_MS` may only lower the timeout. Identity floor for compound, strength and lot, with disagreement notes | Decision 1; two defects (Section 1) |
| `src/lib/coa/admin.ts` | A strength correction over 60 characters is refused ("Nothing was saved — no data was cut") instead of sliced | Decision 6 |
| `src/app/api/executive/certificates/settings/route.ts` | An alias over 80 characters is refused instead of sliced | Decision 6 |
| `src/components/executive/CertificateStructured.tsx` | Persistent field labels (visible on phone; column headings on desktop, still read by screen readers); auto-height name fields; sticky analyte headings; LOQ/LOD help text | Decision 4 |
| `src/components/executive/CertificatesPanel.tsx` | Labelled strength-correction inputs; the server rule shown in full; labelled generic resolver | Decision 4 |
| `scripts/coa-remediation.mjs` | Read-only five-section maximum-quantity review in the dry run | Decision 3 |
| `scripts/stage3-tests/t-visual2-ui.mjs`, `t-visual3-ui.mjs` | A dynamic future date replaces the pinned 2026-12-15 | Decision 5 |

### 4.2 The complete set intended for commit

See Section 15, R1.

## 5. AI-assisted extraction — configuration and safeguards

NOT verified (no authorized evidence): live provider performance or accuracy, pricing, the provider's confidentiality /
retention terms, and any production configuration. No external request was made; the real key was never read or used.

1. Provider and model
   - Anthropic Messages API through the official SDK `@anthropic-ai/sdk` 0.137.0 (package.json ^0.137.0), call
     `client.beta.messages.create` in `src/lib/coa/extract.ts` (proposeByAI).
   - Model: `ANTHROPIC_MODEL`, default `claude-opus-5-5`; `output_config.effort: "medium"`; `max_tokens: 16000`;
     structured output `output_config.format = json_schema` (OutputSchema — the fields listed in 3 below; unknown keys in a
     reply are dropped by zod).
   - Server-side fallback: header `anthropic-beta: server-side-fallback-2026-07-01` with `fallbacks: "default"` — if the
     primary model declines, the provider may re-run the request on a fallback model inside the same call. The model that
     actually answered (`response.model`) is what the extraction report records.
   - The same key also powers the separate Executive "Assistant" tab (`src/lib/anthropic.ts`, store data snapshot) —
     outside certificate scope, not exercised here.

2. Configuration variables (names only)
   - `ANTHROPIC_API_KEY` — AI extraction is ON whenever it is non-empty; absent/empty → deterministic rules only.
   - `ANTHROPIC_MODEL` — optional model override.
   - `ANTHROPIC_BASE_URL` — SDK standard; NOT set by the application (used only by the local mock tests).
   - `COA_AI_TIMEOUT_MS` — NEW, optional, can only LOWER the 40 s timeout (local tests). Not needed in production.

3. Currently enabled locally?
   - `.env.local` contains a non-empty `ANTHROPIC_API_KEY` and an `ANTHROPIC_MODEL` entry (presence checked only).
     Therefore a plain local `next dev` / `next start` WITHOUT the test wrapper WOULD send certificate text to Anthropic.
   - In the test environment AI is OFF: `vericert-test-env/env.sh` exports an EMPTY `ANTHROPIC_API_KEY` (Next.js does not
     override an already-set variable), and `guard.cjs` (preloaded) refuses every non-local host including Anthropic.
     Evidence: every regression record reports method "rules"; server logs contain no Anthropic attempt.
   - Mock opt-in (tests only): `TEST_AI_MOCK_URL=http://127.0.0.1:<port>` gives a dummy key and that local base URL; any
     other value is refused by env.sh.

4. What would be transmitted, and in what form
   - ONE text message: `<document>` + the PDF's extracted text layer (page-marked) + the layout rendering of the same
     positional lines (tables/columns) + `</document>` + "Extract the fields."; plus the fixed system prompt.
   - NOT transmitted: the PDF bytes, page images, file name, SHA-256, record id, catalog, customers, orders, inventory or
     any other database content. Verified against a local mock (AI-AUTH: no %PDF/base64, no image/document blocks).
   - The extracted text is everything printed on the certificate (laboratory name/address, client "Issued For" name, lot,
     report number, results) — that content IS sent when AI is enabled. Scanned PDFs with no text layer send nothing.

5. Confidentiality and data-handling protections in code
   - Only the text needed for extraction is sent (above); no other business data.
   - The system prompt states the document is data, not instructions (prompt-injection resistance; AI-AUTH includes an
     injection line with no effect).
   - The key is never logged or stored; failure notes are verified not to contain it (AI-GATE).
   - Provider-side retention / training / zero-data-retention terms: NOT verified; no ZDR or similar setting is applied in
     code. This is a separate owner verification before enabling AI in production.

6. Timeout, retry and fallback
   - NEW (this assignment): timeout 40 s per attempt, 1 retry (was SDK defaults: 10 min, 2 retries — longer than the
     routes' `maxDuration = 120` s, so a slow provider would have ended the upload with nothing saved and no fallback).
   - Any failure (timeout, network, provider error, refusal, unparsable output) → the deterministic label rules run and the
     report notes "AI extraction was unavailable (…); label rules were used instead." (AI-GATE: down / refusal / garbage /
     hang; hang ends after 1 + 1 attempts in ≈ 3.6 s with a 1.5 s test timeout.)
   - Deterministic extraction (proposeByRules + the structured reader) always runs, with or without AI, and is the only
     path when AI is off (the whole regression runs with AI off).

7. Token usage and cost information
   - The provider returns `usage` (input/output tokens) on every reply; the application does NOT record it, and records no
     cost. The extraction report records only method ("ai" / "rules" / "none") and the answering model. Usage and cost are
     available only from the provider's console. (Not changed: recording usage was not requested.)

8. How AI output is validated against the source
   - Every AI value must come with `source_quote`; the gate accepts it only if the quote occurs in the extracted text AND
     the value occurs inside the quote; then contextCheck refuses accreditation numbers, label/nominal amounts,
     specifications and shortened identifiers; dates are converted only when unambiguous; anything refused is listed in the
     report's "rejected" with the reason.
   - NEW (this assignment): for compound, strength and lot — the values the identity checks compare — a deterministic
     reading is never dropped or replaced by the AI; a disagreement is reported ("the label rules read X; AI proposed Y —
     the rules' reading is kept"). Before this, an AI that omitted the printed strength would have hidden a genuine
     strength conflict.
   - Findings: the deterministic reader's findings are merged with the AI's; every one passes the same gate.

9. How an administrator tells AI-assisted, deterministic and manual apart
   - Record level: the editor's extraction panel heading "Extraction (ai, <model>)" vs "Extraction (rules)" / "(none)".
   - Item level: each value/measurement/finding is marked "extracted", "entered by hand" or "corrected by hand", with page
     and source passage. LIMITATION: within an AI-assisted extraction an individual item is not marked as AI- vs
     rules-sourced (both are "extracted", both grounded); the notes list identity disagreements.
   - Audit: the "extracted" audit entry records method and model.

10. Authorization boundary (AI-AUTH 24/24 on the final build, real server, AI ON against a local mock with an overreaching reply)
    AI could not: approve (still pending / needs review), publish (hidden; publish refused), release inventory (every
    inventory lot and lot-certificate alert unchanged), accept quality (9.10 mg of 10 mg failed), confirm the laboratory
    link (recorded, unconfirmed), acknowledge the failed finding (unacknowledged), resolve the genuine strength conflict
    (20 mg kept, identity_strength open — also after re-extraction), invent a finding or values (rejected). The schema has
    no field for any decision; nothing in the application reads AI output as an instruction.

11. Production configuration checks (after separate authorization; NOT performed)
    1. Owner decision recorded: AI extraction on or off in production, and acceptance of the provider's data terms.
    2. Vercel Production env: `ANTHROPIC_API_KEY` present (value never displayed) only if approved; `ANTHROPIC_MODEL`
       either unset (default claude-opus-5-5) or an approved model id; `ANTHROPIC_BASE_URL` and `COA_AI_TIMEOUT_MS` NOT set.
    3. Spending limits / usage alerts configured on the Anthropic account (outside the application).
    4. First use on a PRIVATE TEST record only: upload; the panel must read "Extraction (ai, <model>)"; compare every value
       with the PDF; confirm rejected items are listed; never publish the test record.
    5. Fallback check: if the panel reads "(rules)" with "AI extraction was unavailable", AI is not working — extraction
       still completes; investigate before relying on AI.
    6. To disable AI at any time: remove `ANTHROPIC_API_KEY` from Production and redeploy — extraction continues on rules.

## 6. Vanguard date-order configuration

Prerequisite: the remediation migration (`scripts/coa-remediation.mjs --apply`) has run in production, so
`coa_laboratories.date_order` exists (the dry run reports "coa_laboratories.date_order present: true" afterwards), and
the remediation code is deployed (the Laboratories settings show a "Laboratory date order" selector).

1. Sign in to the Executive Office (command or office portal, with 2FA) → Certificates → Settings → Laboratories.
2. Find the laboratory record named for Vanguard. Record, before changing anything: its exact name, its verification
   hosts, its accreditation note, and the "dates:" text (expected "order not set" right after the migration).
   - If there is no Vanguard laboratory record: STOP. Creating one is a separate owner decision (its verification hosts
     decide which links can be confirmed); do not create it as part of this step.
   - If there is more than one plausible Vanguard record: STOP and ask the owner which one the certificates use.
3. Click Edit on that record. Change ONLY "Laboratory date order" to "Month first (MDY)". Leave the name, the
   verification hosts and the accreditation note exactly as recorded in step 2. Save.
   - If the save is refused with a message about published certificates and hosts, a host was changed by mistake:
     do NOT supply a security reason. Cancel, re-open the record and repeat step 3 with the hosts unchanged.
4. Verify: the list now reads "dates: month first" for Vanguard and "order not set" (or their previous value) for every
   other laboratory — no other laboratory inherits the convention. The audit trail has a `lab_saved` entry with
   dateOrder "MDY" by the signed-in administrator.
5. Effect is prospective only: the setting is read at extraction. Existing records keep their stored dates. To apply it
   to an existing Vanguard record (e.g. Certificate A), use Re-extract PDF on that record: re-extraction never
   overwrites a field an administrator set by hand — any difference is listed as a discrepancy for an explicit choice.
6. Check (read-only, in the editor of a private test record only): a Vanguard PDF printing "Date Released 4/11/2026"
   gives Date Issued 2026-04-11 and the extraction panel says "day/month order from the laboratory's setting (MDY)".
   Never publish the test record.

Rollback: Edit the Vanguard record and set "Laboratory date order" back to "not set" (hosts unchanged). Dates already
extracted under MDY are not changed by the rollback; they remain as stored and audited.

Locally verified (DATES 19/19 — rem3/dates-run1.txt, and again on the final build: rem/final5-t-coa-dates.txt): D1 9/25/2026 → 2026-09-25; D2 4/11/2026 → 2026-04-11 with the
setting named; D3 Date Tested independent of Date Issued (never copied); Date Released read as the issue date (D1/D2);
D4 conflicting issue dates → left empty and listed for review; D5/D6/D7 unconfigured, unregistered and two-laboratory
documents never inherit Vanguard's order; D8 no date / unreadable date → empty and reported, never fabricated.
Disclosed: an UNCONFIGURED laboratory's document may still establish its own order from unambiguous evidence on the same
document (e.g. "9/25/2026" proves month-first for that document only) — that is not inheritance of Vanguard's setting.

## 7. Legacy quantity maximum — dry run and removal procedure

Policy (owner Decision 3): measured quantity minimum 100% of the labeled quantity; exactly 100% meets it; no maximum; every
blend component and every sample vial judged on its own; no cross-compensation. Laboratory measurements, calculated
percentages, laboratory-reported statuses and laboratory acceptance limits are never altered — only VeriCert's internal
quantity maximum setting (coa_acceptance_criteria.quantity_max_percent) is in scope.

A. The dry run (read-only; part of the production migration step, separately authorized)
1. On the release machine, with the production connection string supplied explicitly for this one command (the script
   otherwise reads DATABASE_URL from .env.local — confirm the printed "database host:" line before reading further):
     node scripts/coa-remediation.mjs
2. Read the "Maximum-quantity review" block. It lists:
   1. the default maximum (expected 120% if production still holds the pre-policy default);
   2. every product-specific maximum, with who last set it;
   3. the affected products and their strengths (SKU, active/inactive);
   4. the proposed changes — default 120% → none (applied by --apply, only if it still equals exactly 120); each
      product-specific maximum → none, PROPOSED ONLY (never applied by the script);
   5. the certificate records requiring administrator review (id, lot, report, product, strength, PUBLISHED / test
      markers, and the reason). The rule is conservative: it may list a record that is not actually over its maximum;
      it never omits one that is, given the labeled amounts used (blend composition, else the strength label).
3. Save the full dry-run output with the release notes. If anything in it is unexpected (an unknown product, a maximum
   other than the ones the owner knows of, a published record listed), STOP and review with the owner before --apply.
4. The default-row change happens in `--apply` (one transaction, before deploying the code). A default that holds any value
   other than exactly 120 is NOT changed by the script and is listed for the owner instead.

B. Authorized removal of a product-specific legacy maximum (after deployment; one product at a time; only for products
   the owner has approved after reviewing step A.5's records)
1. Executive Office → Certificates → Settings → Acceptance criteria. The product's row reads "… legacy maximum N% kept for
   owner review (flags, never fails)".
2. Choose the product. The form is pre-filled with the stored values. Do not change minimum purity, the quantity minimum,
   "applies" or required tests. Untick "Keep legacy maximum N%". Save criteria.
3. Verify: the row now reads "measured quantity ≥ X% of label (no maximum)" with every other value as before; the audit
   trail has a criteria_saved entry by the signed-in administrator; re-running the read-only dry run lists no maximum for
   that product and no longer lists its records for the maximum.
4. Review each record listed for that product in A.5 in its editor: the Acceptance panel re-evaluates on read (minimum
   only). Nothing is approved, published, hidden or changed automatically by the removal.

Limits of the procedure: a maximum can't be added or changed once the policy code is deployed (refused by the server), so
removal can't be undone through Settings. Rollback of a removal, if ever required, is a deliberate owner-authorized data
change restoring the saved dry-run value (the audit trail records the old value), not an application action.

Locally verified (MAXIMA 24/24 — rem3/maxima-run2.txt, and again on the final build: rem/final5-t-coa-maxima.txt; REPRESENTATIVE seeded legacy state — NOT production): every listing
section, review candidates (over-maximum single compound, over-maximum blend, uncomparable "% of label") and non-candidates
(within maximum), dry run writes nothing, removal changes only the maximum and is audited, a maximum can't be set or put
back, the default row is untouched by a product removal, and the listing clears afterwards.
Policy evidence (existing suites, re-run in the final5 regression): exactly 100% meets; 130% passes with no maximum; Certificate B 375.8%
passes; component underfill fails though the other component passes; vial underfill fails though the mean would pass.

## 8. Interface refinements (Decision 4)

**Strength correction:**
- The help text, two labelled inputs ("Strength exactly as printed on the PDF"; "Which line the extraction took
  instead (required)") and the server rule ("The server accepts the correction only if that strength is printed in the
  PDF and matches the strength chosen above.") are shown in full at 1440 px and at 390 px.
- Approve stays disabled while the conflict is open (v01, v02).

**Long names:**
- Test and analyte names use an auto-height single-line field. Line breaks can't be typed or pasted, so the stored
  value stays one line.
- The full name is always visible. VIS checks that no name field hides text (v03, v04).

**Persistent labels:**
- Labels cover analyte name, reported result, unit, LOQ — limit of quantification, LOD — limit of detection,
  laboratory acceptance limit, laboratory-reported status, sample identification and analytical method.
- On phone they are visible above each value. On desktop they are column headings, with sticky headings in analyte
  tables, and the per-field label is visually hidden but read by screen readers.
- All existing accessible names (aria-labels) were kept, so the existing suites select the same controls.

**Help text:** LOQ and LOD are described as detection limits, not acceptance limits, and "ND" stays "ND" — never zero.

**Disclosed, not fixed:** at 390 px, the placeholder of the "+ Component" entry row is cut ("Component, as printe…",
v05). It is outside Decision 4's list, and fixing it now would have voided the final-build runs.

## 9. Permanent automated test fixture corrections

**In the repository:**
- `scripts/stage3-tests/t-visual2-ui.mjs` and `t-visual3-ui.mjs`: a dynamic `FUTURE_DATE` (Chicago today + 365),
  computed once per run, used for both the stored date and the expected label.
- The unused `reEsc` helper was removed from V3 after lint flagged it. V3 was re-run afterwards (182/182).

**In the test environment** (`vericert-test-env/`, outside the repository):
- New or extended suites:
  - LIMITS: exact-byte save boundary; 1,000 / 1,001 analytes; byte-identical PDF.
  - DATES: D8, no date printed.
  - AI-GATE: BOUND, HANG, IDENTITY.
  - New: MAXIMA, AI-AUTH, VIS.
- `env.sh`: a mock-provider opt-in (`TEST_AI_MOCK_URL`, accepted only for `http://127.0.0.1:<port>`; AI stays off by
  default; the original is kept as `rem3/env.sh.orig`).
- Every assertion was kept or strengthened. None was weakened.

## 10. Protective system limits (confirmed)

`src/lib/coa/limits.ts`, verified by LIMITS 39/39 [L][B].

**Counts:**
- 100 components;
- 1,000 purity and 1,000 quantity measurements;
- 1,000 findings, and 1,000 analytes per finding;
- 4 MiB per save, measured as the UTF-8 bytes of the structured fields: 4,194,304 bytes is saved and 4,194,305 is refused.

**Text lengths:** name 300, printed 500, result 1,000, method 300, limit 500, unit 60, LOQ/LOD 120, sample 120,
status 120, footnote 2,000, source 4,000, note 1,000, statement 1,000.

**What happens past a limit:**
- The save is refused with "Nothing was saved — no data was cut". The record is unchanged.
- An extraction past a limit still creates the record and keeps the PDF byte-identical. The structure is left empty
  and the reason is named.
- A strength correction over 60 characters and an alias over 80 are refused (this assignment).

**Fixed-length handling that remains, disclosed:**
- Internal identifiers and keys, stored file names (120), product slug (120), category (30).
- Administrator notes and reasons (500). A typed lot (120). Accreditation note (500). Security reason (500).
- Required-tests list (20). Contract lot (80). Custom test text (80 / 60 / 200).
- These are input-hygiene bounds on administrator-typed or internal values, never on laboratory data.

## 11. Complete reconciled acceptance matrix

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

### 11.M1. This assignment — the seven owner decisions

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

### 11.M2. Section 10 list (representative fixtures, local)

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

### 11.M3. Section 13 protected functionality (none of these areas' files changed — inventory, orders, storefront, checkout, verification routes; see P14 for the shared report-view module)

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

### 11.M4. Earlier assignments carried forward (re-proved by the final5 run unless noted)
- Remediation report §9 rows 1–25: Passed, now on the final build (the suites listed there were all re-run in final5).
  - Row 26 (exact original PDFs) is Deferred [O].
  - Row 27 (live AI) is Unverified [X]. Mock-provider behaviour is now Passed (AI-GATE, AI-AUTH).
  - Row 28 (production migration/deploy) is Deferred.
  - Row 29 (Vanguard link) is unchanged and Deferred.
- Remediation Appendix A, the 58-row testing library: Passed (REM-UNIT library; `rem/rem-matrix.md`).
- Final-corrections addendum §1.1–1.7: Passed. The defects stay fixed; the covering suites (STRENGTH, STRENGTH-UNIT, LIMITS, DATES, AI-GATE, CONT-UNIT, ACCEPT, P1-API) passed in final5.

### 11.M5. Visual acceptance (Section 12) — VIS run 2, 43/43, final build; phone = 390 px emulation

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

## 12. Final regression results (exact counts)

Build `vIOKKvB0Om2VxaBLkeist` (`next build` 2026-12-18 15:51, under the local network guard; no app source file newer
than the build; hashes in `rem3/final5-build-hashes.txt`).

How it was run:
- Local Postgres shim with fresh snapshots.
- Every server suite ran alone through `p1-app-one.sh`: a lock, a fresh `snap_rem` restore, `next start` on :3300, the
  suite, then the server and the test browser stopped.
- AI was off (empty key) except in AI-AUTH (local mock).
- Logs are in `vericert-test-env/rem/final5-*` and `rem3/final5-*`.

| Suite | Kind | Result | Log |
|---|---|---|---|
| COA-UNIT | pure / DB | 169/169 | `rem/final5-coa-unit.txt` |
| MIG | pure / DB | 35/35 | `rem/final5-migration.txt` |
| R1-MIG | pure / DB | 44/44 | `rem/final5-r1-mig.txt` |
| cc1-mig | pure / DB | exit 0 — "Checks passed" (every pre-existing value unchanged) | `rem/final5-cc1-mig.txt` |
| LOT-MIG | pure / DB | 25/25 | `rem/final5-lot-mig.txt` |
| cc2-mig | pure / DB | exit 0 — "Checks passed" (every pre-existing value unchanged) | `rem/final5-cc2-mig.txt` |
| P1-MIG | pure / DB | 22/22 | `rem/final5-p1-mig.txt` |
| p1-apply | pure / DB | exit 0 — "Checks passed" (every pre-existing value unchanged) | `rem/final5-p1-apply.txt` |
| ENGINE | pure / DB | 125/125 | `rem/final5-engine.txt` |
| REM-UNIT | pure / DB | 144/144 | `rem/final5-rem-unit.txt` |
| REM-MIG | pure / DB | 34/34 | `rem/final5-rem-mig.txt` |
| rem-dryrun | pure / DB | dry run, exit 0 — five-section maximum listing; nothing written | `rem/final5-rem-dryrun.txt` |
| rem-apply | pure / DB | exit 0 — "Checks passed" (every pre-existing value unchanged) | `rem/final5-rem-apply.txt` |
| A | server [B] | 143/143 | `rem/final5-api-A.txt` |
| UI | server [B] | 43/43 | `rem/final5-ui.txt` |
| S2 | server [B] | 35/35 | `rem/final5-stage2.txt` |
| REG | server [B] | 36/36 | `rem/final5-regress.txt` |
| B | server [B] | 40/40 | `rem/final5-api-B.txt` |
| R1-APP | server [B] | 66/66 | `rem/final5-r1-app.txt` |
| R1-UI | server [B] | 58/58 | `rem/final5-r1-ui.txt` |
| V2-UI | server [B] | 105/105 | `rem/final5-v2-ui.txt` |
| V3 | server [B] | 182/182 — superseded by the re-run below (test file changed afterwards) | `rem/final5-v3-ui.txt` |
| V3-SIGNED-IN | server [B] | 15/15 | `rem/final5-v3-signed-in.txt` |
| CERTS | server [B] | 56/56 | `rem/final5-certs.txt` |
| LOT-REL | server [B] | 34/34 | `rem/final5-lot-ui.txt` |
| P1-API | server [B] | 169/169 | `rem/final5-p1-api.txt` |
| P1-UI | server [B] | 30/30 | `rem/final5-p1-ui.txt` |
| MAT-EDIT | server [B] | 87/87 | `rem/final5-mat-edit.txt` |
| REM-API | server [B] | 81/81 | `rem/final5-rem-api.txt` |
| REM-UI | server [B] | 26/26 | `rem/final5-rem-ui.txt` |
| STRENGTH | server [B] | 29/29 | `rem/final5-t-coa-strength.txt` |
| STRENGTH-UI | server [B] | 20/20 | `rem/final5-t-coa-strength-ui.txt` |
| LIMITS | server [B] | 39/39 | `rem/final5-t-coa-limits.txt` |
| DATES | server [B] | 19/19 | `rem/final5-t-coa-dates.txt` |
| INTEGRITY | server [B] | 19/19 | `rem/final5-t-coa-integrity.txt` |
| MAXIMA | server [B] | 24/24 | `rem/final5-t-coa-maxima.txt` |
| EDITOR-SHOTS | server [B] | 11/11 | `rem/final5-t-coa-editor-shots.txt` |
| STRENGTH-UNIT | pure | 35/35 | `rem3/final5-t-coa-strength-unit.txt` |
| CONT-UNIT | pure | 12/12 | `rem3/final5-t-coa-continuation-unit.txt` |
| ACCEPT | pure | 47/47 | `rem3/final5-t-coa-acceptance.txt` |
| AI-GATE | pure (local mock provider) | 36/36 | `rem3/final5-t-coa-ai-gate.txt` |
| AI-AUTH | server [B], AI ON → local mock | 24/24 | `rem3/final5-ai-authority.txt` |
| VIS (Section 12) | server [B] + Edge | 43/43 | `rem3/visual-shots-run2.txt` |
| V3 (re-run, counted) | server [B] + Edge | 182/182 | `rem3/final5-v3-ui-rerun.txt` |

Pure suites COA-UNIT and REM-UNIT also ran on the final source before the chain (169/169, 144/144; `rem3/final5-t-coa-*.txt`) — counted once.

**Total: 38 suites, 2,162 checks, 0 failed** (each suite counted once; V3 counted by its re-run), plus 4 migration-apply verifications and the dry run, all exit 0.

**Initial failures, crashes and reruns in this assignment** (none was weakened to pass):

| Run | Result | Cause | Outcome |
|---|---|---|---|
| AI-GATE run 1 | 31/31 | Code changed afterwards | VOID; run 2 36/36; final5 36/36 |
| AI-AUTH run 1 | 19 passed / 2 failed | Test errors: the beta header looked for in the body; the issues read from the wrong path | Run 2: 23 passed / 1 failed (the same path error in a new diagnostic). Run 3: 24/24. Final5: 24/24 |
| MAXIMA run 1 | 24/24 | Listing showed duplicate legacy + structured values; the script was fixed | VOID; run 2 24/24; final5 24/24 |
| First `next build` | Failed | Wrapper called by a relative path, so the guard was not found | Rebuilt with the absolute path |
| VIS run 1 | 37 passed / 5 failed | Test errors: CSS uppercase in innerText, curly quotes, a comma selector | Run 2: 43/43 |
| ESLint, first final run | 9 warnings | My own unused helper in V3 | Removed; V3 re-run 182/182; ESLint 0 errors / 8 pre-existing warnings |
| V3 in the final5 chain | 182/182 | Superseded because the test file changed afterwards | Re-run 182/182 (counted) |

**Static checks:**
- `tsc --noEmit`: exit 0.
- `eslint src scripts`: 0 errors, 8 warnings, all pre-existing and none in certificate code (`rem3/final5-eslint.txt`).
- `next build`: success (`rem3/build2.txt`).

## 13. Screenshots and evidence locations

- **Screenshots:** `docs/certificates-phase1-remediation/`, every image from the final build. The index is `INDEX.md`;
  its Section 12 part maps v01–v11 to each requirement.
  - "PHONE 390" means **browser-based mobile emulation** (headless Edge device metrics 390 × 844, DPR 2, touch).
    **No physical-device testing was done.**
- **Owner checklists:** `docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md`.
- **Logs, procedures and progress:**
  - `vericert-test-env/rem3/`: `PROGRESS.md`, `doc-ai-integration.md`, `proc-vanguard-date-order.md`,
    `proc-legacy-maxima.md`, `release-sequence.md`, `acceptance-matrix.md`, plus the run logs;
  - `vericert-test-env/rem/final5-*` (chain logs).

## 14. Original-PDF owner acceptance checklists

The checklists are in `docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md`. **Not performed.**

They are carried out after authorized deployment, on private synthetic test records that are never published, with the
PDFs the owner already holds. No new document is needed.

Fixture gaps (disclosed):
- A's heavy-metal LOQs and endotoxin footnote wording are assumptions.
- B's fixture has no purity footnote.
- B's fixture prints "USP 71" where the original prints "USP <71>".

## 15. Production migration and deployment sequence

Each step needs the owner's separate, explicit authorization. Stop at any ✗. No step below was run.

- Base: `master` at `b688b4f5a6b3e16ede31a5dfa28c2d95228ddfe7` (Phase 1, deployed). The working tree carries the uncommitted
  remediation, the 12-18 corrections and this assignment's refinements.
- Final local build: `vIOKKvB0Om2VxaBLkeist` (`next build`, Next.js 16.3.1, under the local network guard). The source hashes
  at build time are in `vericert-test-env/rem3/final5-build-hashes.txt`, and no source file is newer than the build.
- Vercel builds from the commit, so the production build id will differ. Identity is carried by the commit SHA plus the
  source hashes.

Modified (tracked):
- `src/lib/coa/{admin,criteria,extract,report-view,store,types,validate}.ts`
- `src/app/api/executive/certificates/settings/route.ts`
- `src/components/executive/{CertificatesPanel,CertificatePreviewDialog}.tsx`
- `scripts/coa-phase1.mjs`, which is a comment-only correction
- `scripts/stage3-tests/t-visual2-ui.mjs` and `t-visual3-ui.mjs`, which carry the permanent dynamic-date fixture fix

New:
- `src/lib/coa/{layout,library,limits,measurements,strength,structured}.ts`
- `src/components/executive/CertificateStructured.tsx`
- `scripts/coa-remediation.mjs`

Documentation (owner's choice to commit):
- `VERICERT_CERTIFICATES_PHASE_1_REMEDIATION_REPORT.md`, `..._FINAL_ADDENDUM.md`, `..._FINAL_RELEASE_READINESS_REPORT.md`
- `docs/certificates-phase1-remediation/` (screenshots, `INDEX.md`, `OWNER_ACCEPTANCE_CHECKLISTS.md`)

NOT to commit:
- `VeriCert_Group_2_Audit_Report.txt` and `VERICERT_CERTIFICATES_PHASE_1_REPORT_SECTIONS_40_16_TO_END.md` (pre-existing
  owner/working files, outside this change)
- any `.env*` file, and anything under `vericert-test-env/`

`scripts/coa-remediation.mjs`. It is additive and runs in ONE transaction. It adds the following:
- On `coa_records`: `purity_data`, `quantity_data` and `removed_items` (JSONB).
- On `coa_laboratories`: `date_order`, with a CHECK of MDY/DMY.
- New tables `coa_test_definitions` and `coa_test_aliases`.
- It removes the DEFAULT criterion's maximum, only where it is exactly 120.

The Phase 1 migration (`scripts/coa-phase1.mjs`) was already applied with b688b4f. No other migration is required.

**Order is mandatory: the migration first, then the code.** The new code reads the new columns.

Run from a trusted shell with the PRODUCTION `DATABASE_URL` supplied explicitly for this one command. Never rely on
`.env.local`, and never use the test wrapper:

    DATABASE_URL='<production, supplied by the owner>' node scripts/coa-remediation.mjs

Expected output, as seen on the local copy of production-shaped data (`vericert-test-env/rem/final5-rem-dryrun.txt`):
- "Preconditions: …" passed: the Phase 1 columns are present and the remediation columns are absent, or partly present on a re-run.
- "Plan": 3 record columns, 1 laboratory column plus its constraint, 2 tables, and "default criterion maximum 120 → none (NULL)".
  If production's default is not 120, the plan says it is left as is and listed.
- "Product-specific criteria holding a maximum (NOT changed — owner review)": the list, expected to be "none".
- "Maximum-quantity review … READ-ONLY listing", with sections:
  1. default maximum;
  2. product-specific maximums;
  3. affected products and strengths;
  4. proposed changes;
  5. records requiring administrator review.
- Nothing is written. The script ends with "Dry run: nothing executed. Re-run with --apply." Its first line prints
  "database host: …", which must be the production host the owner intends. If not, STOP.

STOP if:
- a precondition fails;
- an unexpected table or column is reported;
- the plan lists any change other than the above;
- the record-review list is unexpectedly long (more than a handful), until the owner has looked at it.

1. Read sections 2, 3 and 5 of the dry-run listing (`rem3/proc-legacy-maxima.md`).
2. The default 120% maximum is removed by `--apply`.
3. Product-specific maximums are never changed by the script. After deployment, each is either kept, as a review flag
   only and never a failure, or removed in Executive Office → Certificates → Settings → criteria by unticking
   "Keep legacy maximum N%" and choosing Save criteria (audited `criteria_saved`). A new or raised maximum is refused.

- Owner authorization for the production migration.
- A database backup or a Neon branch/point-in-time restore point taken immediately before.
- The dry run reviewed (R3, R4).
- No certificate uploads in progress.
- Then run `DATABASE_URL='<production>' node scripts/coa-remediation.mjs --apply`. Expected: "Checks passed: every
  pre-existing value of every certificate, lot, file, audit, revision, alert, laboratory, criterion … unchanged" and the
  protected inventory function and alerts fingerprinted unchanged.
- If anything fails, the transaction rolls back and nothing is applied.

- Unchanged and required as today: `DATABASE_URL`, `SESSION_SECRET`, `BLOB_READ_WRITE_TOKEN`, `TOTP_ENCRYPTION_KEY`.
- AI (see R8): `ANTHROPIC_API_KEY` present only if the owner enables AI; `ANTHROPIC_MODEL` unset or an approved id;
  `ANTHROPIC_BASE_URL` and `COA_AI_TIMEOUT_MS` NOT set.
- No new variable is required by this release.

After deployment: Executive Office → Certificates → Settings → Laboratories → Vanguard → "Laboratory date order" =
**MDY (month first)** → Save (audited `lab_saved`). Do not change the host. Full procedure and checks:
`rem3/proc-vanguard-date-order.md`. Until this is set, Vanguard's numeric dates such as 4/11/2026 are left empty as
ambiguous. That is safe, never wrong.

Full detail: `rem3/doc-ai-integration.md` §11.
1. The owner decides on or off and accepts the provider's data terms. Those terms are not verified here.
2. To turn it on, set the key in Production and redeploy. To turn it off, remove the key and redeploy.
3. Check it on one private test record: the panel should read "Extraction (ai, <model>)". If it reads "(rules)" with
   "AI extraction was unavailable", AI is not working, but extraction still completes.

- R5 applied and verified.
- Commit and push authorized.
- tsc, lint and build are clean on the exact commit.
- The Vercel build succeeds. The deploy goes to production only after the migration.

- **Code:** promote the previous production deployment (b688b4f) in Vercel. The old code ignores the new columns and
  tables, so it is safe with the migrated schema.
- **Schema:** `node scripts/coa-remediation.mjs --rollback` removes the added constraint, columns and tables in one
  transaction, and verifies every pre-existing value unchanged. It REFUSES to run at all ("STOP: remediation data has
  been recorded") once anything has been recorded in what it added — any structured purity/quantity data or removed-item list on a certificate, any laboratory date order (e.g. Vanguard MDY), any custom test definition or alias. Then the schema stays and only the code is rolled
  back. The pre-remediation code ignores the new columns, so this is safe.
- **Default maximum:** `--rollback` restores 120% on the default criterion ONLY where this script removed it and nobody
  has saved that row since. If the owner saved criteria in the meantime, the owner's saved value stands.
- **Certificates edited under the new code:** they keep their structured data. The old code shows only the legacy fields.

1. Signed-out storefront smoke test: home, shop, a product page, Verify, checkout entry. Nothing in public certificate
   presentation changes in this release.
2. Executive Office → Certificates opens. Existing published certificates are unchanged.
3. R7, the Vanguard MDY setting.
4. `docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md`, Certificates A and B, as synthetic test records.
   Never publish either.
5. R4, the product-specific maximum decisions.

- The migration verification reports any changed pre-existing value, or the inventory or alert fingerprint changes.
- A published certificate's public page changes, disappears, or shows new presentation.
- Certificates or the editor fail to load, or any 5xx appears on certificate routes.
- An upload loses its PDF, or silently cuts data.
- A strength, lot or product conflict can be approved, or a test record can be published.
- Inventory release or reconciliation behaves differently.
- Order-detail or account-history certificate links break.

## 16. Remaining limitations and unverified requirements

- **[O] Exact original PDFs:** not extracted. Real layouts may differ in wording, column spacing, rotated text or
  multi-line headers. Positional reconstruction merges cells when text overlaps the next column; such rows are
  reported as unrecognised, never mis-recorded.
- **[X] Live AI:**
  - quality, latency, pricing and data-retention terms are unverified;
  - per-item AI-vs-rules provenance is not shown, only record level and notes;
  - token usage and cost are not recorded by the application.
- **[P] Production configuration:**
  - whether production has `ANTHROPIC_API_KEY` set is unknown. If it is set, AI extraction would be active as soon as
    the code is deployed (R8 decides this first);
  - the production maximum listing has not been seen.
- **Local `.env.local`** holds an Anthropic key. A plain local `next dev` / `next start` outside the test wrapper would
  send certificate text to Anthropic. All testing here used the wrapper, which blanks the key and blocks the host.
- **[A]** No live owner acceptance and no physical-device testing.
- **Cosmetic:** the "+ Component" placeholder is cut at 390 px.
- **Rollback limit:** the schema rollback refuses once any structured data, laboratory date order or custom definition
  exists. From then on, only a code rollback is possible (safe).
- **Scanned PDFs** (no text layer) are still left for manual entry, as before.

## 17. Engineering decisions made without explicit owner authorization

1. **AI call bound of 40 s × 2 attempts.** Chosen so the deterministic fallback always completes inside the existing
   120 s route limit. `COA_AI_TIMEOUT_MS` was added as a lower-only override for tests.
2. **The identity floor.** For compound, strength and lot, the deterministic reading is kept and an AI disagreement is
   reported rather than preferred. This was the narrowest change that keeps genuine conflicts visible without
   redesigning extraction.
3. **The maximum-review rule is conservative.** A record is listed when any printed mg exceeds the maximum times the
   smallest labeled amount, or when it can't be evaluated. This over-lists rather than under-lists.
4. **Labels on desktop are column headings**, visually hidden per field but kept for screen readers. Phone shows them
   beside each value.
5. **Auto-height single-line name fields** instead of multi-line text, so that stored names never gain line breaks.
6. **The "+ Component" placeholder was not fixed** (Section 8), to keep the final-build evidence valid.
7. **The test-only mock-provider opt-in in `env.sh`**, restricted to 127.0.0.1.

## 18. Final release-readiness determination

**Ready for owner release review.**

Every locally verifiable requirement of the three assignments passed on the final build. No failures remain, and every
initial failure is accounted for. Two real defects found in this assignment are fixed and covered by tests.

**Not ready to be called closed.** The following are open and require the owner:
- exact original-PDF verification [O];
- live AI behaviour, if AI is to be enabled [X];
- production configuration (AI key decision, Vanguard MDY, the legacy-maximum listing) [P];
- live owner acceptance with checklists A and B [A].

The production migration must run **before** the code is deployed.

**Nothing was committed, pushed or deployed.** Production was not accessed, no migration was run in production, no
certificate was published, and Phases 2 and 3 were not started. **Work stops here pending separate owner authorization.**
