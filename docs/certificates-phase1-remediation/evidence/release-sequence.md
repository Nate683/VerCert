## Production release sequence — prepared for later owner authorization (NOTHING here has been executed)

Each step needs the owner's separate, explicit authorization. Stop at any ✗. No step below was run.

### R0. Final source and build identification
- Base: `master` at `b688b4f5a6b3e16ede31a5dfa28c2d95228ddfe7` (Phase 1, deployed). The working tree carries the uncommitted
  remediation, the 12-18 corrections and this assignment's refinements.
- Final local build: `vIOKKvB0Om2VxaBLkeist` (`next build`, Next.js 16.3.1, under the local network guard). The source hashes
  at build time are in `vericert-test-env/rem3/final5-build-hashes.txt`, and no source file is newer than the build.
- Vercel builds from the commit, so the production build id will differ. Identity is carried by the commit SHA plus the
  source hashes.

### R1. Files intended for commit (exactly these; nothing else in the tree)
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

### R2. Required migration script
`scripts/coa-remediation.mjs`. It is additive and runs in ONE transaction. It adds the following:
- On `coa_records`: `purity_data`, `quantity_data` and `removed_items` (JSONB).
- On `coa_laboratories`: `date_order`, with a CHECK of MDY/DMY.
- New tables `coa_test_definitions` and `coa_test_aliases`.
- It removes the DEFAULT criterion's maximum, only where it is exactly 120.

The Phase 1 migration (`scripts/coa-phase1.mjs`) was already applied with b688b4f. No other migration is required.

**Order is mandatory: the migration first, then the code.** The new code reads the new columns.

### R3. Production dry run (read-only)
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

### R4. Owner review of legacy maximum quantity settings (Decision 3)
1. Read sections 2, 3 and 5 of the dry-run listing (`rem3/proc-legacy-maxima.md`).
2. The default 120% maximum is removed by `--apply`.
3. Product-specific maximums are never changed by the script. After deployment, each is either kept, as a review flag
   only and never a failure, or removed in Executive Office → Certificates → Settings → criteria by unticking
   "Keep legacy maximum N%" and choosing Save criteria (audited `criteria_saved`). A new or raised maximum is refused.

### R5. Migration application prerequisites
- Owner authorization for the production migration.
- A database backup or a Neon branch/point-in-time restore point taken immediately before.
- The dry run reviewed (R3, R4).
- No certificate uploads in progress.
- Then run `DATABASE_URL='<production>' node scripts/coa-remediation.mjs --apply`. Expected: "Checks passed: every
  pre-existing value of every certificate, lot, file, audit, revision, alert, laboratory, criterion … unchanged" and the
  protected inventory function and alerts fingerprinted unchanged.
- If anything fails, the transaction rolls back and nothing is applied.

### R6. Required production environment configuration checks (Vercel, Production; inspect names, never print values)
- Unchanged and required as today: `DATABASE_URL`, `SESSION_SECRET`, `BLOB_READ_WRITE_TOKEN`, `TOTP_ENCRYPTION_KEY`.
- AI (see R8): `ANTHROPIC_API_KEY` present only if the owner enables AI; `ANTHROPIC_MODEL` unset or an approved id;
  `ANTHROPIC_BASE_URL` and `COA_AI_TIMEOUT_MS` NOT set.
- No new variable is required by this release.

### R7. Vanguard date-order configuration (Decision 2)
After deployment: Executive Office → Certificates → Settings → Laboratories → Vanguard → "Laboratory date order" =
**MDY (month first)** → Save (audited `lab_saved`). Do not change the host. Full procedure and checks:
`rem3/proc-vanguard-date-order.md`. Until this is set, Vanguard's numeric dates such as 4/11/2026 are left empty as
ambiguous. That is safe, never wrong.

### R8. AI-assisted extraction configuration and verification (Decision 1)
Full detail: `rem3/doc-ai-integration.md` §11.
1. The owner decides on or off and accepts the provider's data terms. Those terms are not verified here.
2. To turn it on, set the key in Production and redeploy. To turn it off, remove the key and redeploy.
3. Check it on one private test record: the panel should read "Extraction (ai, <model>)". If it reads "(rules)" with
   "AI extraction was unavailable", AI is not working, but extraction still completes.

### R9. Deployment prerequisites
- R5 applied and verified.
- Commit and push authorized.
- tsc, lint and build are clean on the exact commit.
- The Vercel build succeeds. The deploy goes to production only after the migration.

### R10. Rollback procedures and limitations
- **Code:** promote the previous production deployment (b688b4f) in Vercel. The old code ignores the new columns and
  tables, so it is safe with the migrated schema.
- **Schema:** `node scripts/coa-remediation.mjs --rollback` removes the added constraint, columns and tables in one
  transaction, and verifies every pre-existing value unchanged. It REFUSES to run at all ("STOP: remediation data has
  been recorded") once anything has been recorded in what it added — any structured purity/quantity data or removed-item list on a certificate, any laboratory date order (e.g. Vanguard MDY), any custom test definition or alias. Then the schema stays and only the code is rolled
  back. The pre-remediation code ignores the new columns, so this is safe.
- **Default maximum:** `--rollback` restores 120% on the default criterion ONLY where this script removed it and nobody
  has saved that row since. If the owner saved criteria in the meantime, the owner's saved value stands.
- **Certificates edited under the new code:** they keep their structured data. The old code shows only the legacy fields.

### R11. Post-deployment owner acceptance checklist
1. Signed-out storefront smoke test: home, shop, a product page, Verify, checkout entry. Nothing in public certificate
   presentation changes in this release.
2. Executive Office → Certificates opens. Existing published certificates are unchanged.
3. R7, the Vanguard MDY setting.
4. `docs/certificates-phase1-remediation/OWNER_ACCEPTANCE_CHECKLISTS.md`, Certificates A and B, as synthetic test records.
   Never publish either.
5. R4, the product-specific maximum decisions.

### R12. Conditions that require stopping or rolling back
- The migration verification reports any changed pre-existing value, or the inventory or alert fingerprint changes.
- A published certificate's public page changes, disappears, or shows new presentation.
- Certificates or the editor fail to load, or any 5xx appears on certificate routes.
- An upload loses its PDF, or silently cuts data.
- A strength, lot or product conflict can be approved, or a test record can be published.
- Inventory release or reconciliation behaves differently.
- Order-detail or account-history certificate links break.
