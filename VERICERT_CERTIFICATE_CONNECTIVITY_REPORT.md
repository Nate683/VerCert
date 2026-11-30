# VeriCert — Certificate Connectivity (Phases 1–5): Completion Report

Date: 2026-11-30.
**Status: DEPLOYED.** Application code `f38a521`, pushed 2026-11-29. Live-check fix and live screenshots `0e4e102`.
Both production migrations were applied on 2026-11-27, each with the owner's authorization, before the code was
pushed.

## Executive summary

- **What this work does:** every certificate is now tied to one specific strength (Phase 1). Each place the site shows a
  strength can then say whether its next lot to ship has a published certificate:
  - the product page (Phase 2);
  - order history and the order detail page (Phase 3);
  - the public lists and the shop cards (Phase 4).
- **Release rule:** a lot can only be released for sale with a published certificate for that strength and VeriCert
  lot number. Reconciliation lots can never be released (Phase 5).
- **Results:**

  | Where | Result |
  |---|---|
  | Live, signed out | 102 / 102 |
  | Production, read-only database check, before and after the deploy | 6 / 6 |
  | Full local regression | 1,021 passed / 20 failed |

  All 20 local failures are stale Package 1 test expectations (§7.4), not defects in this work.
- **Phases 2 through 5 show nothing on the live site yet.** Nothing changes for customers until a real certificate is
  published and a lot is released against it:
  - production has **no published certificates**. The only certificate record is a KPV 10mg test record, which is
    pending and hidden;
  - **all 34 inventory lots are reconciliation lots.** Under Phase 5 they can never be released, and none is released
    today.
- **Nothing protected was changed:** the certificate approval, review and publication workflow; certificate storage,
  extraction and PDFs; Vanguard checking; Executive Office Certificates administration; checkout and payment;
  inventory quantities, reservations and orders; product and strength IDs, SKUs and prices; sign-in and registration;
  the signed-in gate on product pages; legal wording. No certificate record was published, approved or altered. The
  BPC-157 20mg test strength stays inactive.

---

## 1. Owner decisions this work follows (2026-11-27)

1. **The "current lot" is the next lot to ship** under first-in, first-out (FIFO). That means the oldest lot that is
   released, not failed, not expired, and still has unreserved stock.
2. **Indicators are per strength only.** Nothing appears on a list that names only a compound.
3. **When there is no certificate, lists show nothing.** "No published certificate" stays only in VERIFY.
4. **The public catalog gets one positive per-strength flag** and nothing else: no lot, laboratory, purity or
   negative flag.
5. **A certificate lost after release:** the lot stays released, and a persistent Executive Office alert is raised.
   It needs an audited acknowledgment, the same pattern as the certificate quality alert.
6. **Reconciliation lots can never be released.** The owner added that returns lots follow the certificate rule too.
7. **The Certificates admin may write the strength link.**

Later decision (2026-11-30): **the VeriCert lot number stays editable on a released lot.** The alert is the control
for that case (§7.5).

---

## 2. What each phase does

### Phase 1 — Permanent strength link on certificates

- **Database:** a new column `coa_records.strength_id` references the strength's permanent ID. It is optional, with no
  default, and the strength can't be deleted while a certificate points to it. It is indexed. Migration:
  `scripts/coa-strength-id.mjs`.
- **Backfill:** only exact product + strength-label matches were linked. In production that was 1 record, the KPV test
  record, linked to KPV-10MG. No record was left unlinked, and nothing else changed (checked by fingerprint).
- **Certificates admin:** when the product or strength is set, it now records the strength's ID on an exact label
  match.
- **Public pages:** they resolve a certificate's strength by ID, so a later strength rename doesn't break the link on
  customer pages.

### Phase 2 — Product page: the certificate for the selected strength

- **Certificate panel:** when the chosen strength's next lot has a published certificate, the panel shows:
  - "You'll receive lot X";
  - the laboratory;
  - the test and issue dates;
  - the report number;
  - the purity exactly as printed on the certificate;
  - the existing view and download actions.
- **Purity badge:** it now shows the certificate's own printed figure for the selected strength. It no longer shows a
  product-wide number typed by staff.
- **History:** "View published certificates — {compound} {strength}" opens the earlier lots' certificates for that
  strength.
- **No certificate:** nothing is shown, and no negative wording is used.
- **Unchanged:** the signed-in gate on product pages.

### Phase 3 — Order history and order detail

- **Order detail page:** a fulfilled lot links to its certificate only when that lot has a published certificate.
  Otherwise the lot number appears without a link.
- **Account order history:** the lots that filled each line are now listed.

### Phase 4 — Lists: a positive "Published certificate" indicator

- **What it looks like:** small gold capitals, matching the label VERIFY already uses.
- **Where it appears:**
  - the public View All list;
  - the signed-out search dropdown;
  - signed-in shop cards that name a single strength.
- **Where it doesn't:** it appears only on a strength whose next lot has a published certificate. Nothing appears on
  compound-only lists, and nothing appears when there is no certificate.
- **Card alignment:** a shop grid reserves the indicator's line on every card once any card in it is certified, so
  rows stay aligned.
- **Public catalog API:** it carries `certified: true` on such a strength and nothing else.
- **Purity:** lists no longer show purity anywhere.

### Phase 5 — Lot release requires a published certificate; alert after release

- **Database rule:** the lot-update function (`vc_lot_update`, the only way a lot becomes released) now refuses to
  release a lot:
  - when it is a reconciliation lot, ever;
  - when there is no **published** certificate for **the same strength** and **the same VeriCert lot number**.
    Letter case and surrounding spaces are ignored.
- **Unchanged rules:** a VeriCert lot number is still required, and a lot that failed testing is still refused.
- **Migration:** `scripts/lot-release-certificate.mjs`. Its dry run checks that the live function matches the
  original before replacing it, and its rollback restores the original function.
- **New table `lot_certificate_alerts`:** at most one open alert per lot. Acknowledging requires a note of at least
  3 characters.
- **Executive Office, Stock and Lots:**
  - each blocked lot says why: "reconciliation lot", "needs a VeriCert lot number" or "no published certificate",
    naming the lot and SKU;
  - Save is disabled for a release that would be refused;
  - "approved" isn't offered for reconciliation lots.
- **Alert when a released lot loses its certificate:**
  - **What happens:** the lot **stays released**, and nothing in stock, availability or checkout changes
    automatically. A red alert banner sits at the top of the stock panel until an administrator acknowledges it with
    a note.
  - **When it is raised:** whenever staff open the stock panel, and by the daily scheduled job.
  - **Audit trail:** raising and acknowledging are both recorded in the lot's inventory history and the activity log.
    An alert can't be acknowledged twice. A new release after an acknowledgment raises a new alert.
- **Layout:** the alerts load together with the stock data, so the panel doesn't jump when a strength is opened.

---

## 3. Production changes

| Date | Change | Authorized | Verified |
|---|---|---|---|
| 2026-11-27 | Phase 1 migration (strength link column + backfill) | Owner | 1 record backfilled, 0 unlinked, all fingerprints unchanged |
| 2026-11-27 | Phase 5 migration (release rule + alert table) | Owner | Function matched the original before replacement; alert table empty; 34 reconciliation lots, 0 released; all fingerprints unchanged |
| 2026-11-29 | Code push `f38a521` | Owner | Live checks below |
| 2026-11-30 | Live-check fix and screenshots `0e4e102` | Owner | Scripts and images only |

No production data was written apart from the two migrations.

---

## 4. Verified live versus locally

### 4.1 Verified live (production, signed out): 102 / 102

| Suite | Result |
|---|---|
| Certificate connectivity (new: `t-live-cc-signed-out.mjs`) | 16 / 16 |
| Package 3 | 22 / 22 |
| Package 1 | 51 / 51 |
| Package 2 | 13 / 13 |

**The certificate connectivity live check confirms:**
- **Deploy and access:** the new build is live. The new staff alert routes and the daily scheduled job refuse
  anonymous requests (401).
- **Public catalog:** strengths carry only label and price, plus `certified: true` where flagged. No strength is
  flagged, which is correct with no published certificates.
- **Search dropdown and View All list (desktop and phone):** the indicator appears on exactly the flagged strengths,
  which is none today. There is no negative wording, all 30 compounds are listed, and the page doesn't scroll
  sideways.
- **Hidden test certificate:** it doesn't appear in search, and its lot page says "No published certificate found."
- **Gate:** product pages still send signed-out visitors to registration.

The first run had one failure, and the check itself was at fault. The search response repeats the query back, so
looking for the lot number in the raw text was wrong. The corrected check reads the results, and it is committed in
`0e4e102`.

### 4.2 Production read-only database check: 6 / 6, before and after the deploy

`scripts/cc-prod-verify.mjs` runs one READ ONLY transaction and prints counts only. It confirmed:
- the strength link column and both indexes are present;
- the lot-update function has the reconciliation and published-certificate rules;
- the only certificate record is the KPV 10mg test record: pending, hidden, not published, linked to KPV-10MG;
- no lot certificate alerts exist;
- 34 lots, all reconciliation lots, and none released.

### 4.3 Verified only locally (production-like test database, never production)

These need a signed-in customer, Executive Office access, or a published certificate, and production has none:

| Area | Local suite | Result |
|---|---|---|
| Phases 1–4: product page panel, history dialog, order history and detail links, indicators, public flag, shop-card alignment, strength link by ID | `t-certs.mjs` | 56 / 56 |
| Phase 5 migration: release rule, reconciliation block, same-strength rule, alert table, rollback | `t-lot-release-mig.mjs` | 25 / 25 |
| Phase 5 in the Executive Office: release refused with reasons, Save disabled, alert banner, acknowledgment and audit, duplicate and re-alert rules, daily job | `t-lot-release-ui.mjs` | 34 / 34 |
| Stock panel doesn't jump when the banner is present (Stage 3 browser suite) | `t-ui.mjs` | 43 / 43 |

**Full local regression** (`run-all.sh`, final run 2026-11-29): **1,021 passed, 20 failed.**
- Every Stage 1–3, Package 2–3, certificate and Phase 5 suite passes.
- The 20 failures are all stale Package 1 expectations (§7.4).
- TypeScript, ESLint and the production build are clean.

The local test database was rebuilt from a read-only copy of the production catalog (products and inventory only),
taken on 2026-11-29 with the owner's authorization. Each test certificate was local only and removed afterwards.

---

## 5. Screenshots

**Local, with test certificates published in the local database only** — `docs/certificate-connectivity/`:

| File | Shows |
|---|---|
| `B-product-A-top-desktop.png` | Product page top: purity badge from the selected strength's certificate |
| `B-product-A-certificate-desktop.png`, `B-product-A-certificate-phone.png` | Certificate panel for the next lot: lot, laboratory, dates, report number, printed purity |
| `B-product-B-no-certificate-desktop.png` | A strength without a certificate: nothing shown, no negative wording |
| `B-history-dialog-desktop.png` | "View published certificates" history for one strength |
| `C-order-history.png` | Account order history listing lots per line |
| `C-order-detail-certified-lot.png` | Order detail: certified lot linked |
| `D-dropdown-desktop.png` | Signed-out search dropdown with the indicator |
| `D-overlay-desktop.png`, `D-overlay-phone.png` | View All list with the indicator |
| `D-shop-card-desktop.png` | Shop card indicator with the reserved line keeping rows aligned |
| `EO-lots-table.png` | Executive Office lots table with the blocked-release reasons |
| `EO-release-blocked.png` | Attempted release without a certificate: reason shown, Save disabled |
| `EO-alert-banner.png` | Alert banner for a released lot that lost its certificate |
| `EO-alert-acknowledged.png` | After acknowledgment: confirmation, banner cleared |

**Live, production, signed out** — `docs/certificate-connectivity/live/`:
- `dropdown-desktop.png` and `dropdown-phone.png`;
- `overlay-desktop.png` and `overlay-phone.png`.

Both show the current production state: KPV and all 30 compounds listed, and no indicator anywhere, because nothing is
published.

---

## 6. Rollback

- **Code:** revert `f38a521` and redeploy.
- **Phase 5 database rule:** `node scripts/lot-release-certificate.mjs --rollback` restores the original lot-update
  function. It drops the alert table only if the table is empty.
- **Phase 1 column:** it is harmless to leave in place, because the old code ignores it.

Rolling back the code without the database rule would keep the release requirement in force, only without the
Executive Office explanations.

---

## 7. NOT DONE — open items

These are known and deliberately outside this work. None is a deployment blocker.

### 7.1 Certificate links in order emails

- **Today:** the payment-confirmed and shipping emails name the lots that filled each line, as plain text, with no
  link.
- **Not done:** linking a lot to its published certificate in those emails. Phase 3 did that on the website only.

### 7.2 The "Certificate of analysis postings" preference never sends

- **Today:** customers can turn on "Certificate of analysis postings" in their account notification preferences
  (`notify_coa`), and the choice is saved.
- **Not done:** **nothing in the system sends an email when a certificate is published**, so the preference has no
  effect.

### 7.3 "Unknown size" error in Certificates after a strength rename

- **The cause:** the Certificates admin's validation (`src/lib/coa/validate.ts`, the `unknown_size` check) still
  compares a record's strength by **label**, not by the new permanent ID.
- **The effect:** if a strength is renamed, a certificate for it shows an "unknown size" error in Certificates. As an
  error, it blocks approving or publishing that record, or a revision of it, until the record's strength is
  re-selected.
- **Customer pages are not affected,** because they resolve by ID.
- **Not changed** because that validation is part of the protected certificate workflow.
- **Workaround:** open the certificate in the Certificates form and select the strength again from the Strength list,
  which shows the current, renamed labels. Saving records the new label and the strength link, which clears the
  "unknown size" error and allows publishing.
  - **Not yet published:** it can then be approved and published as usual.
  - **Already published:** the strength is one of a certificate's identity fields, so saving the change unpublishes
    it. It returns to pending and hidden and has to be reviewed and approved again to go back online. Meanwhile it
    drops off the product page and lists. If a released lot depends on it, the Phase 5 alert is raised. Plan the
    re-selection and the re-approval together.

### 7.4 Twenty stale Package 1 test expectations

- **What fails:** 20 checks in the three local Package 1 suites (migration 12, app 6, browser 2). They expect the
  catalog as it was before Package 1 was applied.
- **Why:** the production catalog the test database is now built from has changed since then:
  - TB-4 is now named "TB-4 (Full Length)";
  - GHK-Cu's CAS number is now `89030-95-5`;
  - Package 1's own changes are already in the data, so its migration test has no "before" state.
- **What's fine:** the **live** Package 1 check already expects the current names and passes 51/51.
- **Not done:** the local expectations still need updating to the current catalog.

### 7.5 VeriCert lot number stays editable on a released lot (owner decision, 2026-11-30)

- **The gap:** the release rule is checked when a lot is released. An administrator can still change the VeriCert lot
  number of an **already-released** lot to one with no published certificate.
- **The control:** this is deliberately left as is. The Phase 5 alert catches it at the next stock-panel visit or
  daily job, and the banner stays until it is acknowledged with an audited note.
- **Why no block:** blocking the edit outright would need another database migration, and the owner decided not to
  add one now.

### 7.6 Not verifiable live until real data exists

- **Phases 2 through 5 show nothing on the live site** until a real certificate is published and a lot is released
  against it.
- **Reconciliation lots:** all 34 current lots are reconciliation lots and can never be released. Every released lot
  will be a newly received lot with its own published certificate.
- **Owner's first real release:** these should be checked signed in, which was tested locally only:
  - the product page panel;
  - the order links;
  - the shop-card and list indicators;
  - the Executive Office release flow.
