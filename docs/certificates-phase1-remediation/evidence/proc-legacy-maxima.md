### Legacy internal quantity maximum — review and authorized removal procedure (NOT executed in production)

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

Locally verified (MAXIMA 24/24, rem3/maxima-run2.txt, REPRESENTATIVE seeded legacy state — NOT production): every listing
section, review candidates (over-maximum single compound, over-maximum blend, uncomparable "% of label") and non-candidates
(within maximum), dry run writes nothing, removal changes only the maximum and is audited, a maximum can't be set or put
back, the default row is untouched by a product removal, and the listing clears afterwards.
Policy evidence (existing suites, re-run in CP9): exactly 100% meets; 130% passes with no maximum; Certificate B 375.8%
passes; component underfill fails though the other component passes; vial underfill fails though the mean would pass.
