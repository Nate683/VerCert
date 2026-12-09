# VeriCert — Certificate Architecture: Read-Only Assessment

**Date:** 2026-11-30
**Type:** Read-only architecture assessment. This report is the only file created. No code, test, configuration,
schema, migration, database record, inventory, order or production system was touched.
**Scope:** The November 27, 2026 assessment assignment, plus the mandatory reconciliation (Sections 0 and 0.1) with the
certificate connectivity work (Phases 1–5) that is live in production.

**How to read the evidence labels used throughout:**

| Label | Meaning |
|---|---|
| **[CODE]** | Established in this assessment by reading the current source at `1b58a39` |
| **[REPORTED]** | Stated in an earlier report or commit message; not re-verified here |
| **[TEST-EXISTS]** | A test file covers it. **No test was run during this assessment**, so this proves nothing about current behavior |
| **[UNVERIFIED]** | Can't be confirmed without running the app, signing in, or accessing production |
| **[RECOMMENDATION]** | An architectural proposal for owner review. Not an approved requirement |

---

## Contents

1. Executive summary
2. Repository state at the start
3. Section 0.1 — Reconciliation with the live Phases 1–5 (Conflicts A, B, C and further conflicts)
4. Existing certificate architecture and data flow
5. Files, routes, components and functions
6. Database structures, relationships, constraints and indexes
7. PDF storage and access
8. PDF extraction, provenance, manual correction and re-extraction
9. The Vanguard link: historical root cause and current behavior
10. Publication gates: frontend and backend
11. Manual confirmation, advisory findings and acknowledgment
12. Administrative preview, audit history and security
13. Current certificate selection and chronology
14. Historical retention, browsing window and exact lookup
15. Same-lot corrections and replacements
16. Late historical lot entry
17. Genuine retests and failed-retest warnings
18. Chronological edge cases
19. Cap and crimp metadata
20. Recommended shared published-certificate data contract
21. Verify Before You Buy
22. Every Lot Certified
23. Product Detail Page
24. Historical PDP viewer state
25. Inventory independence: findings and certificate-side dependencies
26. Functionality that must be preserved
27. Missing or conflicting functionality, and minimum changes
28. Proposed certificate-only schema changes, migration, backfill and rollback
29. Phase 1, 2 and 3 implementation recommendations
30. Architectural assessment matrix (P1-01 to P3-08, plus live capabilities)
31. Existing test coverage, gaps and future test plan
32. Security and data-integrity risks
33. Potential regressions
34. Known open items carried in from the live build
35. Outstanding owner decisions (register)
36. Historical evidence limitations and areas not verifiable
37. Final working-tree status and confirmation of no unauthorized actions

---

## 1. Executive summary

**The certificate system is much further along than the assignment's historical framing (Section 4) assumes.** Many of
the November 9–13 problems were already fixed by the COA lifecycle work (`7161af7`, November 14) and the Vanguard work
(`7978ab4`, `d76dd2b`):

- **Owner publication authority already exists.** [CODE]
  - Scientific and extraction findings are **advisory**: acknowledged, never a veto (`src/lib/coa/validate.ts:8-14`).
  - The automated Vanguard page check is **information only** (`validate.ts:167-187`, `admin.ts:468-475`).
  - Publication requires the original PDF, the stored laboratory URL and an explicit **Confirm laboratory link**,
    re-checked on the server (`admin.ts:524-541`).
- **One shared public certificate search already serves both public experiences.** [CODE]
  - Verify Before You Buy and Every Lot Certified call the same endpoint (`/api/verify/search`).
  - They render the same component (`CertificateResults`) and use the same ordering (`src/lib/coa/chronology.ts`).
- **Chronology is already certificate-only.** [CODE] It orders lots by the immutable time the lot number was first
  entered (`coa_lots.first_uploaded_at`). Inventory plays no part.
- **Same-lot corrections, retest grouping, soft delete, drafts, synthetic-record isolation, a protected preview and a
  per-record audit trail all exist.** [CODE]

**The main gaps against the November 27 requirements:**

1. **The Product Detail Page (live Phase 2) picks its "current" certificate by FIFO inventory, not by certificate
   chronology.** This is a genuine conflict (Conflict B).
   - The PDP's "current" lot can differ from the one the two public experiences show.
   - With zero sellable stock, the PDP shows no current certificate and no purity at all.
2. **Phase 4's catalog "Published certificate" indicator is also FIFO-dependent.** This is a further conflict not named
   in Section 0.1 (Conflict D).
3. **Phase 5's release gate and alerts are a software dependency between Inventory and Certificates** (Conflict C).
   - **Direction:** inventory release reads certificate state. Certificate publication never reads inventory release.
   - So it is not a stock-dependent publication gate.
   - It is still a release change and an automatic inventory warning, which Sections 6.1 and 17 prohibit.
4. **Order-history certificate links (live Phase 3) contradict Sections 6.2 and 32 as written** (Conflict A). They are a
   read-only, downstream display, and the certificate system does not depend on them.
5. **Pre-existing certificate-side inventory dependencies remain:**
   - an advisory `lot_not_in_catalog` finding that must be **acknowledged** before approval and publication;
   - an `inventory_lot_mismatch` advisory;
   - an "Inventory availability" control and a "Historical lot (sold out / disposed)" checkbox in the certificate
     editor;
   - an inventory-worded **QUALITY ALERT — REVIEW INVENTORY / REMOVE FROM SALE** raised on publication.
6. **Missing entirely:**
   - cap and crimp colors;
   - a late historical-entry control (an effective ordering date);
   - the 12-month browsing window;
   - a digital laboratory-results snapshot on the PDP;
   - interactive in-place historical selection on the PDP;
   - public failed-retest warnings;
   - a corrected report that changes its report number or laboratory URL without unpublishing the existing version.

**Smallest overall path.** Almost everything needed is certificate-side and additive:

- one shared server function for "the published lots of one strength, in chronology order";
- two nullable columns on `coa_lots` for cap and crimp;
- one effective-ordering column on `coa_lots`;
- a revision path that allows identity fields.

The three live conflicts (A, B, C) and the further conflicts (D–F) need **owner decisions before any phase starts**.
Reversing C would need a database migration; A, B and D would not.

**The certificate system needs no change to inventory schemas or code to meet the assignment.** Bringing the live
Phase 5 into line with Sections 6.1 and 17 would, because the gate lives in the inventory function `vc_lot_update`.
Section 6.2 says to stop for owner review in exactly that case, so this report does not recommend proceeding either
way. See Section 3.3.

---

## 2. Repository state at the start

| Item | Value |
|---|---|
| Branch | `master` |
| Revision | `1b58a39b80eccd2e804ad11c47c4f05c7f40eb9f` ("Certificate connectivity report: Phases 1-5, live and local verification, open items") |
| Working tree | ` M scripts/stage3-tests/t-refinements-app.mjs`<br>` M scripts/stage3-tests/t-refinements-mig.mjs`<br>` M scripts/stage3-tests/t-refinements-ui.mjs`<br>`?? VeriCert_Group_2_Audit_Report.txt` |

All four pre-existing changes were preserved untouched. Nothing was stashed, reset or cleaned.

---

## 3. Section 0.1 — Reconciliation with the live Phases 1–5

### 3.0 A note on the Section 0 summary versus the code

Section 0 says Phase 2 "renders an honest empty state" when a strength has no published certificate. **The code renders
nothing at all** [CODE]:

- `src/app/shop/[slug]/StrengthCertificate.tsx:17-18`: "A strength with no published certificate has no entry, and then
  nothing at all is rendered — no panel, no message, no placeholder."
- `StrengthCertificate.tsx:51`: `if (!data) return null;`
- The connectivity report agrees (§2, Phase 2: "No certificate: nothing is shown, and no negative wording is used"). The
  screenshot `docs/certificate-connectivity/B-product-B-no-certificate-desktop.png` shows it.

Section 24.2 of the assignment requires "an honest no-published-certificate state". This is assessed as **partially
implemented** (Section 23).

### 3.1 Conflict A — Order history certificate integration

**Live implementation** [CODE]:

- **`src/lib/orders/lots.ts:15-44`:**
  - `fulfilled()` reads `inventory_allocations` joined to `inventory_lots` for committed allocations.
  - It then calls `publishedStrengthLots()` (`src/lib/coa/public.ts:130-138`) and sets
    `certified = true` when that strength + VeriCert lot has a published certificate (`lots.ts:39`).
- **`src/app/order/[reference]/page.tsx:219-237`:** order detail. A certified lot links to `/lot/<lot>`. Otherwise
  the lot number is plain text.
- **`src/app/account/page.tsx:67-69, 207-229`:** account order history. It lists each line's fulfilling lots, linked
  the same way.
- **Lineage:** the lot *numbers* on order pages predate Phase 3 (Stage 3 final corrections, `lots.ts:4-9`). Phase 3 added
  the `certified` flag, the link, and the account-history list.

**Requirements it conflicts with:**

- §6.2: "There is no authorization for a new cart, customer-account, order-history or actual-shipment certificate
  integration."
- §32 lists "Order history integration" and "Customer-account certificate integration" among the exclusions.
- §6.2 also says: "Existing functioning read-only cross-references to published certificates should be preserved without
  expanding their scope."

**Genuine or apparent?** **Genuine against the letter, but low-risk in direction.**

- **Direction:** orders read certificates. Nothing in the certificate system reads orders. Publication, chronology and
  selection are unaffected.
- **Why it's genuine:** this is exactly an "order-history … certificate integration". The assignment was written the
  same day the owner made the Phase 3 decision (November 27), so it reads as excluding it.
- **Why it may be acceptable:** now that it is deployed, it also fits the §6.2 description of an "existing functioning
  read-only cross-reference to published certificates". The two clauses of §6.2 pull in opposite directions for this
  feature. Only the owner can say which one governs.

**What bringing it into compliance would take:**

- **Code:** in `src/lib/orders/lots.ts`, drop the `publishedStrengthLots` import and the `certified` field (lines 2,
  15-20, 35, 39). In `src/app/order/[reference]/page.tsx:219-237`, render the lot as text only. In
  `src/app/account/page.tsx:67-69, 207-229`, remove the lot list, or keep it without links.
- **Database migration:** none.
- **Tests:** revise group C of `scripts/stage3-tests/t-certs.mjs`.

**What would be lost:** customers could no longer click from an order straight to the certificate for the lot they
received. Lost evidence: the t-certs group C results, and the screenshots `C-order-history.png` and
`C-order-detail-certified-lot.png`.

**The alternative (amending the requirement):** treat Phase 3 as an approved, frozen, read-only cross-reference. Amend
§6.2 and §32 to say "no **further** order or account certificate integration". Phases 1–3 would leave it alone, and
only check that `/lot/<lot>` keeps resolving.

**Owner decision A:** *Should the live order-detail and account order-history links from a fulfilled lot to its
published certificate stay as an approved read-only cross-reference, or be removed to match Sections 6.2 and 32?*

### 3.2 Conflict B — Product Detail Page default certificate selection

**Live implementation** [CODE]:

- **`src/lib/coa/public.ts:174-200`, `strengthCertificates()`:**
  - Line 178 calls `nextFifoLots(...)` (`src/lib/inventory.ts:314-325`). That returns, per strength, the VeriCert lot
    number of the oldest **eligible** lot with **unreserved stock**: `vc_lot_eligible(...)` and
    `physical_quantity - reserved_quantity > 0`, ordered by `received_at`.
  - Line 189: `currentLot` = the published lot matching that FIFO lot, or `null`.
  - Line 196: `history` **overrides** the shared chronology. `current: currentLot`, and every other lot (including the
    chronology's real current) becomes historical.
  - Line 195: `purityPercent` (the purity badge and spec row) comes from the FIFO lot only.
- **`src/app/shop/[slug]/StrengthCertificate.tsx`:**
  - Lines 16-18 and 70: "You'll receive lot X".
  - Lines 28-45: the badge and spec row.
  - Lines 112-120: the history dialog fed with the FIFO-overridden `history`.

**Requirements it conflicts with:**

- §24.1: "The default certificate is determined exclusively by the shared certificate chronology. It must not be
  selected based on inventory quantities, FIFO, shipping allocations or physical availability."
- §13.1: current "does not mean: The lot currently being shipped."
- §5.1 and §23: the same primary certificate on all three surfaces.
- §6: presentation must not depend on "Inventory quantities … FIFO allocation … Physical stock remaining".
- P1-14 and P3-01.

**Genuine or apparent? Genuine.** Three concrete consequences:

1. **Inconsistent "current" lot.** Suppose the owner publishes lot 013 while vials of lot 012 remain. The PDP says
   "current: 012" and VERIFY says "current: 013". That is exactly the §13.3 example, with the opposite result.
2. **Zero stock hides the current certificate.** With zero sellable stock, `nextFifoLots` returns nothing.
   `current` is `null`, so there is no current panel and no purity, even though published certificates exist. Only
   the "View published certificates" link remains (`StrengthCertificate.tsx:112-119`).
3. **The PDP makes a shipment promise.** "You'll receive lot X" is the guarantee §13.1 says the current certificate is
   not.

**What bringing it into compliance would take:**

- **Code:**
  - In `public.ts:174-200`, delete the `nextFifoLots` call and the override at lines 188-196. Use `group.current`
    and `group.historical` from `buildGroups` (the shared chronology) directly.
  - Remove the `nextFifoLots` import (`public.ts:2`) if nothing else uses it.
  - In `StrengthCertificate.tsx:69-71`, replace "You'll receive lot" with neutral current-certificate wording.
  - Decide what the badge shows. Recommendation: the current chronological lot's printed purity, or nothing (owner
    decision F2 in Section 35).
- **Database migration:** none.
- **Tests:** rewrite the FIFO-movement assertions in t-certs group B and C (`t-certs.mjs:243-295`, "V1 is sold out now
  → the product page's lot moves to V2").

**What would be lost:**

- The "lot you'll receive" message, which the owner asked for on November 27 (decision 1 in the connectivity report).
- The guarantee that the PDP purity figure belongs to the lot that ships.
- Evidence: the t-certs B and C FIFO assertions, and the screenshots `B-product-A-certificate-desktop.png`,
  `B-product-A-certificate-phone.png` and `B-product-A-top-desktop.png`.

**The alternative (amending the requirement):** keep the FIFO "you'll receive" line as a **separate, clearly labelled
inventory fact**, and make the certificate section itself follow chronology. That is two things on the page, not one,
and §6 would still forbid the FIFO read on the PDP. If the owner wants this, §6 and §24.1 have to be amended
explicitly.

**Owner decision B:** *Should the Product Detail Page's default certificate follow the shared certificate chronology
(newest published lot, the same as VERIFY), removing the live "You'll receive lot X" FIFO selection — yes or no?*

### 3.3 Conflict C — Certificate-to-inventory software dependency (Phase 5)

**Live implementation** [CODE]:

- **Database: the live `vc_lot_update` function.** Its source is `UPDATED` in `scripts/lot-release-certificate.mjs:30-56`.
  It was applied to production on 2026-11-27 [REPORTED].
  - Lines 31-36: a reconciliation lot can never move to `approved`.
  - Lines 38-49: a lot can't move to `approved` unless a published, non-test, non-deleted `coa_records` row exists with
    the same `strength_id` and the same VeriCert lot (trimmed, case-insensitive).
  - The original function is in `scripts/stage3-sql.mjs:1074`.
- **Database: the new table `lot_certificate_alerts`** (`lot-release-certificate.mjs:60-77`). It has a foreign key to
  `inventory_lots` and `product_strengths`, and at most one open alert per lot.
- **Application, `src/lib/lot-certificate-alerts.ts`:**
  - `syncLotCertificateAlerts()` (lines 48-71) raises an alert for every released lot without a published certificate,
    and writes a zero-quantity `inventory_movements` entry through `vc_inv_move`.
  - `acknowledgeLotCertificateAlert()` (lines 102-121) records the acknowledgment.
- **Callers:**
  - `src/app/api/cron/reservations/route.ts:25` (daily cron);
  - `src/app/api/executive/lot-certificate-alerts/route.ts:5` (every stock-panel load);
  - `src/components/executive/LotCertificateAlerts.tsx`, `StockPanel.tsx`, `LotsSection.tsx:135-138, 185, 251` (the UI
    reasons and the disabled Save);
  - `src/lib/inventory.ts:282-301` (`releaseBlock()` reads `coa_records`).

**Requirements it conflicts with:**

- §6.1: "this physical operational process must not be converted into a new software dependency between Certificates
  and Inventory. Do not create: … Stock-dependent publication gates. Automatic inventory-release functionality. …
  New inventory warnings or status controls."
- §17: "Do not introduce automatic inventory holds, release changes, quarantines, stock warnings or inventory mutations
  as part of this project."
- §6.2: "Preserve existing … Lot release safeguards."
- §32 excludes "Inventory release or quarantine controls".

**Genuine or apparent? Genuine in part, apparent in part. The direction matters:**

| Prohibited item | Does Phase 5 do it? | Finding |
|---|---|---|
| Stock-dependent **publication** gate | **No** | Certificate publication (`admin.ts:524-541`) never reads inventory. The gate runs the other way: **release** reads certificates. |
| **Automatic** inventory release | **No** | Nothing releases a lot automatically. Phase 5 only *refuses* a manual release. |
| Automatic quarantine / hold / un-release | **No** | `lot-certificate-alerts.ts:5-8`: a released lot stays released, and stock and checkout are untouched. |
| Inventory mutation | **Marginal** | Raising or acknowledging an alert writes a zero-quantity `lot_updated` row to `inventory_movements` (lines 64-66, 109-110). Quantities are unchanged, but it is a write to inventory history driven by certificate state. |
| **New software dependency between Certificates and Inventory** | **Yes** | `vc_lot_update` and `releaseBlock()` read `coa_records`. Unpublishing, deleting or changing the identity of a certificate now has an inventory-side effect: an alert. |
| **Release change** | **Yes** | The approval rule for lots was tightened. |
| **New inventory warning or status control** | **Yes** | The red "RELEASED LOT WITHOUT A PUBLISHED CERTIFICATE — REVIEW INVENTORY" banner, and the blocked-release reasons. |

There is a timing question the owner must settle. Phase 5 was decided on November 27 and built under the connectivity
assignment, not "as part of this project". But the November 27 assessment assignment says it supersedes conflicting
earlier instructions, so the conflict stands until the owner rules.

**What bringing it into compliance would take:**

- **Database migration required.** Run `node scripts/lot-release-certificate.mjs --rollback`
  (`lot-release-certificate.mjs:143-149`).
  - It restores the original `vc_lot_update`.
  - It drops `lot_certificate_alerts` **only if empty**. Production has no alerts today [REPORTED], so it would be
    dropped.
  - **Caution:** the rollback removes **both** new rules. The reconciliation-lot rule (owner decision 6) is an
    inventory safeguard that doesn't depend on certificates. If the owner wants to keep it, the rollback must be
    replaced by a new migration that removes only the certificate clause (lines 38-49).
- **Code:**
  - delete `src/lib/lot-certificate-alerts.ts`, its two API routes, `LotCertificateAlerts.tsx` and the cron call
    (`cron/reservations/route.ts:4, 25-27`);
  - remove the `coa_records` reads from `inventory.ts:282-301`, and the certificate reasons in `LotsSection.tsx`;
  - **these are inventory files.** §6.2 forbids modifying inventory code under this project, so this would need its own
    separate authorization.
- **Tests:** retire `t-lot-release-mig.mjs` (25) and `t-lot-release-ui.mjs` (34), and revert the "publish a test
  certificate before releasing" setup added to `t-api`, `t-engine`, `t-stage2`, `t-ui` and `t-regress` in `f38a521`.

**What would be lost:**

- The guarantee that no lot can be sold without a published certificate for that exact lot and strength.
- The alert for a certificate withdrawn after its lot was released.
- Evidence: 25 + 34 local tests, 6/6 production read-only checks covering the function, and the screenshots
  `EO-lots-table.png`, `EO-release-blocked.png`, `EO-alert-banner.png` and `EO-alert-acknowledged.png`.

**The alternative (amending the requirement):** keep Phase 5 as an approved **inventory-side** control, outside the
certificate project. Amend §6.1 and §17 to say that the certificate system must not read or change inventory, and that
inventory release may read published-certificate status (one direction only). Phases 1–3 would then:

- never make publication, chronology or presentation depend on inventory, which is already true of the publication
  path;
- treat `vc_lot_update`, `lot_certificate_alerts` and `syncLotCertificateAlerts` as protected inventory code;
- keep the alert's certificate test identical to the release rule. Both use `strength_id` + trimmed, case-insensitive
  lot + the published predicate (`lot-certificate-alerts.ts:41-44`). Any change to the published predicate in
  `store.ts:202-203` would have to be mirrored there.

**Owner decision C:** *Should the live Phase 5 lot-release certificate gate and released-lot alerts stay as an approved
inventory-side control (amending Sections 6.1 and 17 to allow inventory to read certificate status), or be removed
under a separately authorized inventory change and database migration?*

### 3.4 Further conflicts found during inspection

#### Conflict D — Phase 4 indicator depends on FIFO stock

- **Live code** [CODE]:
  - `certifiedStrengthIds()` (`src/lib/coa/public.ts:140-150`) flags a strength only when its **next FIFO lot**
    (`nextFifoLots`) has a published certificate.
  - It is used by `src/app/api/public-catalog/route.ts:16`, `src/app/page.tsx:49`, `src/app/shop/(catalog)/page.tsx:28`
    and `src/app/shop/[slug]/page.tsx:79` (through `withCertifiedStrengths`).
  - It is rendered by `CertificateAvailable.tsx`, `CatalogOverlay.tsx`, `PublicSearchBox.tsx`, `ProductCard.tsx` and
    `src/lib/products/certificate-tile.ts:22-25`.
- **Conflicts with:** §6 (certificate presentation must not depend on stock availability, FIFO or physical stock) and
  P1-14. A strength with published certificates and zero stock shows no indicator; restocking an uncertified lot
  removes it.
- **Genuine.** The indicator is a certificate fact (§20) computed from inventory.
- **What compliance would take:**
  - Change `certifiedStrengthIds` to "this strength has at least one published certificate" (or a current chronological
    lot), with no `nextFifoLots`.
  - No migration.
  - Rewrite the t-certs D assertions.
  - **The indicator's meaning changes** from "the lot you'll get is certified" to "this strength has published
    documentation".
- **The alternative:** remove the indicator entirely. The three experiences in the assignment don't include catalog
  indicators, and §32 excludes the ordinary search.
- **Owner decision D:** *Should the live "Published certificate" list indicator stop depending on FIFO stock (flag any
  strength with a published certificate), be removed, or stay as an approved inventory-dependent exception?*

#### Conflict E — Certificate editor carries inventory-dependent findings and controls (pre-existing, November 14)

- **`validate.ts:111-113`, `lot_not_in_catalog`:** an **advisory**. Advisories must be acknowledged before approval or
  publication (`admin.ts:118-119, 508, 532`). The check is whether `products.batch_numbers` lists the lot, which is
  inventory record presence. In effect, an extra acknowledgment step is required whenever inventory doesn't list the
  lot.
- **`validate.ts:135-137`, `inventory_lot_mismatch`:** an advisory comparing `inventory_lot` to the lot number.
  `inventory_lot` is derived from `products.batch_numbers` in `admin.ts:167-169`.
- **`validate.ts:126-133`, `availability_mismatch` and `product_hidden`:** information only. These read product
  availability. They are harmless and honest, but they are a certificate-side read of availability.
- **`CertificatesPanel.tsx:647-658`:** the editor's "Inventory availability" select (`inventory_status`) and
  "Historical lot (sold out / disposed)" checkbox.
  - Their only consumer, `lotAvailability()` (`public.ts:27-45`), **has no callers** (dead code [CODE]).
  - They change nothing public. They are certificate-side inventory status controls that §6.1 says not to create (they
    were created before that requirement).
- **Conflicts with:** §6 ("must not depend on … Inventory record presence"), §6.1 ("New inventory warnings or status
  controls"), P1-06 ("No inventory association or stock-status requirement").
- **Genuine for `lot_not_in_catalog` and `inventory_lot_mismatch`** (they add an acknowledgment requirement driven by
  inventory). **Apparent for the warnings** (information only). **Dead weight for `inventory_status` and
  `lotAvailability`.**
- **Smallest compliant change (certificate-only, no migration):**
  - delete the two advisories;
  - delete `lotAvailability`;
  - hide the "Inventory availability" select;
  - relabel or repurpose the "Historical lot" checkbox. See Section 16: it could become the late-entry control.
  - **Leave the columns in place** (`inventory_lot`, `inventory_status`, `historical`). Dropping them is unnecessary
    and riskier.
- **Owner decision E:** *Remove the inventory-based certificate findings and controls (`lot_not_in_catalog`,
  `inventory_lot_mismatch`, "Inventory availability", "sold out / disposed" wording) from the Certificates editor?*

#### Conflict F — The publication-time QUALITY ALERT is worded as an inventory instruction (pre-existing)

- **Live code** [CODE]:
  - `raiseQualityAlert()` (`admin.ts:592-600`) is called on publish (line 539) and on publishing a revision (line 563).
  - It opens `coa_inventory_alerts` with the reason "QUALITY ALERT — REVIEW INVENTORY / REMOVE FROM SALE".
  - Acknowledging it asks "what was done about the inventory" (`admin.ts:582`).
  - The UI is at `CertificatesPanel.tsx:194-212, 539-544`.
- **Conflicts with:** §17 ("Do not introduce … stock warnings") and §6.1 ("New inventory warnings").
- **But it also partly satisfies §17.1:** "A failed retest must create or preserve a persistent honest warning within
  Certificates".
- **Genuine only in its wording and target.** The mechanism (a persistent, acknowledged, audited warning inside
  Certificates) is what §17.1 asks for.
- **Smallest change:** reword it as a certificate finding, for example "FAILED LABORATORY FINDING — ACKNOWLEDGED, NOT A
  PASS". Drop the inventory instruction. No migration: the table and column names can stay.
- **Owner decision F:** *Reword the existing publication-time quality alert from an inventory instruction ("review
  inventory / remove from sale") to a certificate-only failed-finding warning?*

#### Conflict G — `unknown_size` hard error compares by label

- **Live code:** `validate.ts:108-110` compares `record.sizeLabel` to the product's current labels. This is the known
  open item; see Section 34.
- **Conflicts with:** §12.1 (no reliance on editable display names). It is a **hard** publication blocker, which §10
  doesn't list.
- **Genuine.** Fix it in Phase 1, certificate-only: validate against `strengthId` where present, and fall back to the
  label only when `strengthId` is null.

#### Conflict H — Corrected report cannot change report number or laboratory URL without unpublishing

- **Live code:**
  - `uploadCorrection` skips identity fields when it proposes values (`admin.ts:298`).
  - `editRecord` takes a published record off the public site whenever an identity field changes, including
    `labReportId` and `verificationUrl` (`admin.ts:330, 391, 403-413`).
- **Conflicts with:** §15: "A pending corrected replacement must not displace the existing valid published report… The
  replacement must update the corresponding … Independent laboratory verification URL. Laboratory report identity, if
  changed." Also P1-09.
- **Genuine.** See Section 15 for the smallest change.

#### No conflict — public results carry no analytical values

The public results deliberately carry **no analytical values** (`types.ts:201-214`, `CertificateResults.tsx:15-17`).
This matches §23: no digital grid on the public experiences.

### 3.5 Classification of every live Phase 1–5 capability

| Live capability | Classification against this assignment | Basis |
|---|---|---|
| P1: `coa_records.strength_id` (FK, index, backfill) | **Already implemented**: satisfies §5.2 and §12.1 permanent strength identity | `scripts/coa-strength-id.mjs:93-94`; `admin.ts:161-166` |
| P1: public paths resolve strength by id | **Already implemented** | `public.ts:60-62, 182` |
| P1: admin validation still label-based | **Conflicting** (Conflict G) | `validate.ts:108-110` |
| P2: PDP certificate panel (lot, laboratory, dates, report no., printed purity, two actions) | **Partially implemented** (fields match §24) **and conflicting** (FIFO selection, Conflict B) | `public.ts:174-200`; `StrengthCertificate.tsx:47-123` |
| P2: PDP history dialog | **Partially implemented** (§26 wants in-place historical selection; the dialog shows public-style results with no digital findings) | `StrengthCertificate.tsx:112-120` |
| P2: PDP empty state | **Partially implemented** (renders nothing; §24.2 asks for an honest no-certificate state) | `StrengthCertificate.tsx:51` |
| P2: product-wide typed purity removed from the PDP | **Already implemented** (resolves the §27.1 "legacy static purity" redundancy) | `certified-purity.ts:12-14` |
| P3: order and account lot links | **Conflicting** (Conflict A) / **requires owner decision** | `orders/lots.ts`; `order/[reference]/page.tsx:219-237`; `account/page.tsx:207-229` |
| P4: catalog, overlay, dropdown and shop-card indicator | **Conflicting** (Conflict D) / **requires owner decision** | `public.ts:140-158` |
| P5: release gate in `vc_lot_update` | **Conflicting** (Conflict C) / **requires owner decision** | `lot-release-certificate.mjs:38-49` |
| P5: reconciliation-lot rule | **Outside this assignment** (pure inventory safeguard); preserve under §6.2 | `lot-release-certificate.mjs:31-36` |
| P5: `lot_certificate_alerts` | **Conflicting** (Conflict C) | `lot-certificate-alerts.ts` |
| Live verification evidence (102/102 live, 6/6 production) | **[REPORTED] only.** Nothing was re-run here, and production was not accessed. | Connectivity report §4 |

---

## 4. Existing certificate architecture and data flow

```
                       EXECUTIVE OFFICE → CERTIFICATES  (CertificatesPanel.tsx)
                                   │  requireCommandSession() on every route
                                   ▼
  /api/executive/certificates  (POST upload, GET overview)
  /api/executive/certificates/[id]  (GET, PATCH fields | action, DELETE)
  /api/executive/certificates/[id]/pdf       (admin-only original PDF, any status)
  /api/executive/certificates/[id]/preview   (admin-only PREVIEW PUBLIC VIEW)
  /api/executive/certificates/settings       (laboratories, acceptance criteria)
                                   │
                                   ▼
  lib/coa/admin.ts  ── upload → extract → edit (drafts) → mark reviewed → confirm link
        │              → acknowledge advisories → approve → PUBLISH / unpublish / revise / delete
        ├── lib/coa/extract.ts         (PDF.js text layer; AI or rules; grounding gate)
        ├── lib/coa/validate.ts        (error / advisory / warning)
        ├── lib/coa/criteria.ts        (acceptance criteria → advisory findings)
        ├── lib/coa/verification-url.ts, url-check.ts, lab-record-rules.ts (link rules; diagnostic check)
        └── lib/coa/store.ts           (Postgres; every write audited in coa_audit)
                                   │
              ┌────────────────────┴──────────────────────────────────┐
              ▼                                                        ▼
  Postgres: coa_records, coa_files (PDF bytes, base64), coa_lots (chronology),
            coa_revisions, coa_audit, coa_laboratories, coa_acceptance_criteria,
            coa_inventory_alerts
              │  PUBLISHED_WHERE = approved ∧ public ∧ published_at ∧ ¬deleted (∧ ¬is_test)
              ▼
  lib/coa/public.ts  listPublishedRecords → toSearchable → search.ts buildGroups → chronology.ts groupLots
     │                                     (current = newest coa_lots.first_uploaded_at; rest historical)
     ├─► /api/verify/search ─► VerifySearch ─► CertificateResults
     │        ├── Header: VERIFY BEFORE YOU BUY panel (VerifyHeader.tsx)
     │        └── /how-we-test: Every Lot Certified (EveryLotCertified.tsx)
     ├─► /lot/[lot] page ─► CertificateResults
     ├─► /api/verify/certificate/[id] ─► original PDF (published only)
     ├─► strengthCertificates() ─► PDP (StrengthCertificate.tsx)  ◄── nextFifoLots()  [Conflict B]
     ├─► certifiedStrengthIds() ─► catalog / overlay / dropdown / cards ◄── nextFifoLots()  [Conflict D]
     └─► publishedStrengthLots() ─► orders/lots.ts ─► order detail, account history  [Conflict A]

  INVENTORY (protected) ── vc_lot_update / releaseBlock() / syncLotCertificateAlerts ──reads──► coa_records  [Conflict C]
```

**Direction summary** [CODE]:

- The **publication** path (`admin.ts`) reads inventory only through the advisory and informational findings in
  Conflict E.
- The **public chronology** path (`chronology.ts`, `search.ts`) reads no inventory.
- **Inventory-dependent reads** happen in the PDP selection (B) and the list indicator (D).
- **Inventory → certificate reads** happen in the Phase 5 code (C).

---

## 5. Files, routes, components and functions

### Library: `src/lib/coa/`

| File | Lines | Role |
|---|---|---|
| `types.ts` | 228 | Record shapes and status vocabularies: `CoaRecord` (54-114), `CoaLot` (119-129), `CoaRevision` (133-145), `InventoryAlert` (148-161), `ExtractionReport` (165-175), `TestResult` (46-52), `PublicReport` (204-214), `CertificateGroup` (219-228) |
| `store.ts` | 618 | Postgres access. `PUBLISHED_WHERE` (202-203), `listPublishedRecords` (204-212), `ensureLot` (300-306), `listLots` (308-310), revisions (341-416), alerts (449-475), files (477-529), labs (537-570), criteria (573-600), `audit` / `listAudit` (605-618) |
| `admin.ts` | 627 | Workflow: `context` (64-79), `withValidation` (100-125), `derive` (154-179), `proposeFromPdf` (183-216), `uploadCertificate` (235-275), `uploadCorrection` (281-317), `editRecord` (375-434), `act` (454-590), `raiseQualityAlert` (594-600), `removeRecord` (606-625) |
| `validate.ts` | 195 | `linkConfirmed` (43-47), `unacknowledged` (51-53), `validateRecord` (55-195) |
| `criteria.ts` | 83 | `criteriaFor`, `labeledStrengthMg`, `parseResultNumber`, `evaluateCriteria` |
| `extract.ts` | 387 | `inspectPdf` (34-56); grounding gate (58-215); rules extractor (~220-295); `proposeByAI` (329-370); `extractCertificate` (~372-387) |
| `verification-url.ts` | 48 | `checkVerificationUrl`: https, host allowlist, not a homepage or search page |
| `url-check.ts` | 38 | `checkLinkLive`: server fetch, diagnostic only |
| `lab-record-rules.ts` | 62 | `isVanguardRecordUrl`, `isUnreadableLabRecord` (now used only to word a warning) |
| `chronology.ts` | 61 | `lotKey`, `orderReports`, `groupLots`: **the** ordering rules |
| `search.ts` | 227 | `tokenScore`, `queryScore`, `buildGroups` (147-177), `searchCertificates` (180-227) |
| `public.ts` | 230 | `includeTestRecords` (21-23), `lotAvailability` (29-45, **unused**), `publicLabUrl` (49-53), `toSearchable` (55-80), `searchPublic` (94-109), `publicGroupsForLot` (112-117), `publishedStrengthLots` (130-138), `certifiedStrengthIds` (142-150), `withCertifiedStrengths` (154-158), `strengthCertificates` (174-200), `publicRecordById` (203-206), `previewGroupsForRecord` (212-230) |

### Routes

| Route | Access | Purpose |
|---|---|---|
| `src/app/api/executive/certificates/route.ts` | executive | list, upload |
| `src/app/api/executive/certificates/[id]/route.ts` | executive (line 28 comment; `requireCommandSession` at 31) | read, edit, actions (13-26), delete |
| `src/app/api/executive/certificates/[id]/pdf/route.ts` | executive | original PDF, any status (12-28) |
| `src/app/api/executive/certificates/[id]/preview/route.ts` | executive | preview (13-19) |
| `src/app/api/executive/certificates/settings/route.ts` | executive | laboratories and criteria |
| `src/app/api/verify/search/route.ts` | public, rate-limited 120/min (11-12) | shared search |
| `src/app/api/verify/certificate/[id]/route.ts` | public, published only | original PDF, `no-store` (14-34) |
| `src/app/lot/[lot]/page.tsx` | public | permanent lot page |
| `src/app/shop/[slug]/page.tsx` | signed-in (71-73) | PDP |
| `src/app/how-we-test/page.tsx:149` | public | Every Lot Certified |

### Components

- `src/components/verify/VerifyHeader.tsx`, `VerifySearch.tsx`, `CertificateResults.tsx`, `CertificateActions.tsx`,
  `EveryLotCertified.tsx`.
- `src/components/Header.tsx:11, 115, 189-197, 215`: where the verify control is mounted.
- `src/components/executive/CertificatesPanel.tsx` (867 lines): the admin UI.
- `src/app/shop/[slug]/StrengthCertificate.tsx`: the PDP.

### Executive authentication

`requireCommandSession()` → `requireExecutiveSession()` (`src/lib/executive/require-auth.ts:26-28`). Executive 2FA
was deployed earlier (memory: `4337e2b`) [REPORTED]. The 2FA path was not re-traced here.

---

## 6. Current certificate database structures

Read from the migration definitions. **The live production schema was not inspected** (production access isn't
authorized). [CODE / UNVERIFIED-LIVE]

### `coa_records` (`scripts/coa-verification.mjs:75-121` + `coa-lifecycle.mjs:89` + `coa-strength-id.mjs:93`)

- **Identity:** `id` (PK), `lot_number`, `product_slug` (**no FK**), `compound_name`, `size_label`, `sku`,
  `strength_id` (FK → `product_strengths(id)` ON DELETE RESTRICT, nullable), `inventory_lot`.
- **Laboratory:** `laboratory_id` (FK → `coa_laboratories`), `laboratory_name`, `lab_report_id`.
- **Dates:** `tested_on`, `issued_on` (TEXT, YYYY-MM-DD).
- **Findings:** `purity_result`, `purity_percent`, `quantity_result`, `quantity_mg`, `appearance`, `test_results`
  (JSONB array of `{key, name, method, result, status}`).
- **Documents:** `file_id` (FK → `coa_files`), `verification_url`, `verification_status`, `verification_note`,
  `verification_checked_at`.
- **Workflow:** `extraction` (JSONB), `review_status`, `approval_status`, `rejection_reason`, `public_visibility`,
  `inventory_status`, `historical`, `disposition_on`, `is_test`, `created_*`, `updated_*`, `approved_*`.
- **Lifecycle columns:** `published_at` / `published_by`, `link_confirmed_url` / `_by` / `_at` / `_report_id`,
  `warnings_acknowledged` (JSONB), `warnings_acknowledged_by` / `_at`, `deleted_at` / `_by`, `manual_fields` (TEXT[]).
- **CHECK:** `public_visibility = 'hidden' OR approval_status = 'approved'` (line 120), plus enum checks.
- **Indexes:**
  - `coa_records_lot_report`: **UNIQUE** on `(upper(lot_number), coalesce(upper(lab_report_id),''))` (line 124). This
    is **global across products**.
  - `coa_records_file`: UNIQUE on `file_id`.
  - `coa_records_public` on `(approval_status, public_visibility, is_test)`.
  - `coa_records_published` on `(product_slug, size_label)` where published and not deleted (`coa-lifecycle.mjs:126`).
  - `coa_records_strength` on `strength_id` (`coa-strength-id.mjs:94`).

### `coa_lots` (`coa-lifecycle.mjs:90-101`)

- **Columns:** `id`, `lot_key` (**UNIQUE, global**), `lot_number`, `product_slug`, `size_label`, `first_uploaded_at`,
  `chronology_source` ∈ {`upload`, `backfill`}, `needs_review`, `review_note`, `created_at`.
- **No FK** to products or strengths, and no `strength_id`.
- **Written only by `ensureLot`** (`store.ts:300-306`): `INSERT … ON CONFLICT (lot_key) DO NOTHING`. That is what makes
  the chronology immutable.

### Other tables

| Table | Definition | Notes |
|---|---|---|
| `coa_revisions` | `coa-lifecycle.mjs:102-115` | At most **one pending** per record (unique partial index). `previous` keeps the replaced values (lineage). |
| `coa_files` | `coa-verification.mjs:61-73` | `sha256` UNIQUE, `data_base64`, `text_layer` |
| `coa_audit` | `coa-verification.mjs:128-137` | `record_id`, `action`, `actor`, `at`, `details` JSONB; index `(record_id, at)` |
| `coa_laboratories` | `coa-verification.mjs:50-59` | `name` UNIQUE, `verification_hosts` TEXT[] |
| `coa_acceptance_criteria` | `coa-verification.mjs:139-149` | One row per product slug, `'*'` = default |
| `coa_inventory_alerts` | `coa-lifecycle.mjs:116-125` | Quality alert (Conflict F) |
| `lot_certificate_alerts` | `lot-release-certificate.mjs:60-77` | Phase 5 (Conflict C) |

### Lot identity findings (§12.2)

- **A VeriCert lot number is globally unique as a lot** (`coa_lots.lot_key UNIQUE`).
- **A report number is unique within a lot** (`coa_records_lot_report`).
- One lot number can't belong to two products or strengths without the `lot_association_conflict` advisory
  (`validate.ts:149-151`). `coa_lots` stores only the first product and strength.
- **The certificate lot has no link to inventory** (`inventory_lots` is never referenced by `coa_*`). This already
  meets §12.2: "must not require a corresponding Inventory or Stock lot record". [CODE]

### Manufacturer lot

Not modelled on certificates. It exists only on `inventory_lots` (`LotDetailsInput.manufacturerLot`,
`inventory.ts:333-340`).

---

## 7. PDF storage and access

- **Storage** [CODE]: the original bytes are stored as base64 in Postgres `coa_files.data_base64`, with a SHA-256
  (`store.ts:495-508`).
  - The PDFs are **not** in Vercel Blob.
  - The hash is re-checked on every read; a mismatch throws (`store.ts:511-520`).
  - The original is never modified (extraction works on a copy, `extract.ts:43`).
- **Limits:** 4 MB and 40 pages. The content is validated (header, trailer, readable by PDF.js; encrypted files
  refused) (`extract.ts:25-56`). The filename is sanitized (`admin.ts:264`).
- **Duplicates:** identical bytes are refused (`admin.ts:239-249`).
- **Public access** (`/api/verify/certificate/[id]`):
  - only for a currently published, non-test, non-deleted record (`publicRecordById` → `listPublishedRecords`);
  - the id must be a 36-character UUID;
  - anything else gets a plain 404;
  - headers are `private, no-store` and `nosniff`.
- **Admin access:** any status, executive only (`pdf/route.ts`).
- **Superseded PDFs:**
  - Publishing a correction swaps `file_id` atomically (`store.ts:393-416`), so the old file has no public URL.
  - Draft corrections keep the old file stored but unreferenced (`store.ts:256-259`).
- **Risk:** base64 in Postgres inflates storage by about 33% and loads whole files into memory. Fine at the current
  scale; noted in Section 32.

---

## 8. PDF extraction, provenance, manual correction and re-extraction

| §8 requirement | Status | Evidence |
|---|---|---|
| Upload the original unchanged | **Already implemented** | §7 |
| Extract only what is printed | **Already implemented** | AI or rules, then a **grounding gate**: a value is kept only if its quoted source passage appears verbatim in the text layer and contains the value (`extract.ts:8-23, 58-215`). Discarded values are listed in `rejected`. |
| Keep the source text | **Already implemented** | `ExtractionReport.found[field] = {value, source}` (`types.ts:171`). Stored on the record and in the `extracted` audit entry (`admin.ts:272`). |
| Flag missing or uncertain values | **Already implemented** | `missing`, `rejected`, `notes`, shown as warnings (`validate.ts:190-191`) |
| Manual entry and correction of every field | **Already implemented** | `EDITABLE` (`admin.ts:321-324`) |
| Manual corrections survive re-extraction | **Partially implemented** | `manual_fields` is remembered on every edit (`admin.ts:385`). A correction upload never overwrites them (`admin.ts:299`). **There is no "re-extract" action on an existing record**: the only path is uploading a corrected PDF. |
| No silent overwrite | **Already implemented** | As above. Identity fields are never proposed on a correction (`admin.ts:298`). |
| Incomplete drafts can be saved | **Already implemented** | `editRecord` doesn't need completeness (`admin.ts:372-374`) |
| Report number vs accreditation number | **Partially implemented** | The rules extractor excludes "certificate #" accreditation lines (`extract.ts:276-277`). The AI prompt carries the same instruction [CODE, not exercised live: there is no local API key, per memory]. |
| Measured vs nominal quantity | **Partially implemented** | The rules extractor reads the label claim separately and excludes "label/declared/client quantity" from `quantityResult` (`extract.ts:273, 285`). Criteria compare measured mg to the labelled strength (`criteria.ts:58-74`). |
| Printed lot vs unrelated identifiers | **Partially implemented** | Lot and report numbers are kept separate. `same_ids` warning (`validate.ts:86-88`). A truncated lot candidate can still be proposed; the administrator must correct it. |
| Test, issue, import and publication dates kept apart | **Already implemented** | `tested_on`, `issued_on`, `created_at`, `published_at` and `coa_lots.first_uploaded_at` are separate |
| A blank result is never a pass | **Already implemented** | `TEST_STATUSES` (`types.ts:24`); `evaluateCriteria` marks missing as `not_performed` (`criteria.ts:48-49, 63-64, 79`) |
| Units, qualifiers, limits and methods | **Partially implemented** | `result` is stored **as printed** (keeping units and qualifiers). `method` exists. **There is no separate field for limit or specification, unit, or LOD/LOQ.** Purity and quantity have no `method` field. |

**Minimum change (Phase 1):**

- Add a "Re-extract from this PDF" action that reuses `proposeFromPdf` and skips `manual_fields`, the same as
  `uploadCorrection`.
- Optionally add `limit` and `unit` to the `TestResult` JSON. **No migration** is needed: it is JSONB.
- Add an optional `method` for purity and quantity, either as a JSON entry or by modelling purity and quantity as
  `test_results` entries. **[RECOMMENDATION]**

**Tests:** no unit tests exist for the grounding gate or the rules extractor (Section 31).

---

## 9. The Vanguard link: historical root cause and current behavior

**Historical root cause** [CODE + REPORTED]:

- `checkLinkLive` (`url-check.ts:11-38`) fetches the page server-side and looks for the report or lot number in the raw
  HTML (lines 29-31).
- Vanguard pages are built in the browser. The server receives a small identical shell for every URL (memory: 946-byte
  shell; also `lab-record-rules.ts:6-8`).
- So the check always fails with the exact historical message: `url-check.ts:32`, "The page loads but doesn't show this
  certificate's report or lot number…".
- Before `7978ab4` and `7161af7`, `invalid` blocked approval.

**Is the mechanism still present?** **Yes, but it no longer gates anything.** [CODE]

- The CHECK LINK action is labelled "A diagnostic only: its result never invalidates a link a person confirmed, and never
  blocks publication" (`admin.ts:468-475`).
- `validate.ts:179-186` turns any result into a `warning`. A Vanguard content-only failure gets "couldn't be read
  automatically … confirm it by eye".
- Publication requires **manual confirmation** (`admin.ts:476-491, 530`; `validate.ts:174-178`). Confirmation records
  the URL, actor, time and report number. It is invalidated if the URL or report number changes (`validate.ts:43-47`).
- The code never builds a URL (`verification-url.ts:5-6`).

**Stale documentation:** the comment in `lab-record-rules.ts:9-13` still says "Anything else follows the normal rule:
only a link the check marked 'valid' may be approved". That no longer matches `validate.ts`. Correct the comment in
Phase 1.

**URL-security controls that must stay** (`verification-url.ts:19-48`) — mandatory and appropriate:

- https only;
- no credentials, whitespace or control characters;
- the host must be on the laboratory's `verification_hosts`;
- not a homepage or search page;
- a lab report or lot number must exist first;
- `rel="noopener noreferrer"` on the public link (`CertificateActions.tsx:49`).

**A subtle risk:** `publicLabUrl` (`public.ts:49-53`) **re-runs the host check at read time** against the current
laboratory record.

- If an administrator later edits a laboratory's hosts, a published certificate's laboratory button silently disappears.
  The PDF button stays, so the pair goes out of sync. §23.1 requires the two actions to stay synchronized.
- **[RECOMMENDATION]**:
  - **either** make laboratory-host edits warn when they would hide published links;
  - **or** trust the confirmation snapshot (the confirmed URL passed the host check when it was confirmed).
- **Owner decision OD-13.**

**Recommended manual-confirmation approach:** keep what exists. The label is already "Confirm laboratory link"
(`CertificatesPanel.tsx:642`). Phase 1 items:

1. Make CHECK LINK clearly optional, or remove it (owner decision OD-12). It is the only remaining place the server
   fetches Vanguard.
2. Require reconfirmation when the **PDF** changes. Today only a URL or report-number change resets it; a corrected PDF
   with the same report number keeps the old confirmation. §9.1 recommends reconfirmation on a material PDF change.
   **[RECOMMENDATION]**: store the file sha in `link_confirmed_*`, as a new column or inside the audit entry, and
   compare it.

---

## 10. Publication gates: frontend and backend

**Server-side enforcement:** `act()` in `admin.ts:454-590`. `approve` (505-514) and `publish` (524-541) re-check
everything at the moment of the action. **The frontend** disables buttons from the server-computed `canApprove` and
`canPublish` (`admin.ts:118-119`; `CertificatesPanel.tsx:324-327, 686-694`). The frontend and backend use **the same
evaluation**, so there is no frontend-only gate.

### Hard errors (block approve and publish)

| Gate | Code | Classification |
|---|---|---|
| `missing_fileId` | `validate.ts:77`; `admin.ts:529` | **Mandatory and appropriate** (§10) |
| `missing_verificationUrl` | `validate.ts:78` | **Mandatory and appropriate** |
| `link_not_confirmed` | `validate.ts:174-178`; `admin.ts:530` | **Mandatory and appropriate** |
| `verification_link_address` | `validate.ts:172-173` | **Mandatory** (URL security) |
| `test_record` | `validate.ts:89`; `admin.ts:526` | **Mandatory** (synthetic protection) |
| `missing_lotNumber`, `missing_productSlug`, `missing_sizeLabel`, `missing_laboratoryId`, `missing_labReportId` | `validate.ts:71-83` | **Mandatory** (record identity, §10 "record identity") |
| `unknown_product`, `unknown_lab` | `validate.ts:106, 140` | **Mandatory** (identity) |
| `unknown_size` | `validate.ts:108-110` | **Conflicting** (label-based, Conflict G) |
| `duplicate` (same lot + report number) | `validate.ts:147`, plus a DB unique index | **Mandatory** (integrity) |
| `bad_testedOn` / `bad_issuedOn` / `bad_dispositionOn` (not a real date) | `validate.ts:92-101` | **Mandatory** (integrity) |
| `future_*` (date after the server's UTC day) | `validate.ts:96` | **Requires owner clarification**: a laboratory in a later time zone could issue "tomorrow" relative to UTC. Minor. |
| `date_order` (tested after issued) | `validate.ts:98-100` | **Requires owner clarification**: a genuine report that prints this would be unpublishable. §10.1 suggests it should be advisory. |
| `not_reviewed` | `validate.ts:193` | **Requires owner clarification**: not in the §10 mandatory list, but it is the workflow step. Recommend keeping it. |
| Approval before publish (two steps) | `admin.ts:527` | **Requires owner clarification**: §10 doesn't mention a separate approval. Recommend keeping it (it already exists, and it is cheap). |

### Advisories (must be acknowledged; never block after acknowledgment)

| Advisory | Code | Classification |
|---|---|---|
| `missing_issuedOn` | `validate.ts:84` | Advisory, appropriate |
| `compound_mismatch`, `strength_mismatch` | `validate.ts:114-125` | Advisory, appropriate |
| `lot_association_conflict` | `validate.ts:149-151` | Advisory, appropriate |
| `oos_*`, `missing_test_*`, `review_*` | `validate.ts:155-160` | Advisory, appropriate (§10.1) |
| `test_failed_*`, `test_open_*` | `validate.ts:161-165` | Advisory, appropriate (§10.1) |
| `lot_not_in_catalog`, `inventory_lot_mismatch` | `validate.ts:111-113, 135-137` | **Conflicting** (Conflict E) |

**Warnings (information only):** `missing_testedOn`, `same_ids`, `availability_mismatch`, `product_hidden`,
`other_certificate`, `link_check_result`, `extraction_*`. All are appropriate. `availability_mismatch` and
`product_hidden` are harmless reads of availability (Conflict E, apparent).

### Acknowledgment model

- An acknowledgment is stored as `{code, message}` pairs (`admin.ts:492-504`).
- A changed finding (different wording) needs a fresh acknowledgment (`validate.ts:49-53`).
- The acknowledgment never changes the result. `test_results` and `purity_*` are untouched [CODE].

This satisfies §10.1: "acknowledgment must not modify the actual scientific result".

### Gaps

- **There is no explicit "acknowledged ≠ passed" display rule on public surfaces**, because nothing scientific is shown
  publicly yet. Phase 3 must carry the actual status, never "passed" because of an acknowledgment.
- **Unpublish takes an optional reason only** (`admin.ts:542-549`). That is acceptable.

---

## 11. Manual confirmation, advisory findings and acknowledgment

The architecture already exists: see Sections 9 and 10. Phase 1 needs only the targeted changes listed there:

- PDF-change reconfirmation;
- Conflict E and F wording;
- the `date_order` decision;
- the CHECK LINK decision.

**No new status model is needed.**

---

## 12. Administrative preview, audit history and security

### Preview

**Exists** [CODE]:

- `previewGroupsForRecord` (`public.ts:212-230`), executive-only route (`preview/route.ts:13-19`).
- Works for drafts, pending revisions and synthetic records.
- Shows the record placed in the real current/historical chronology, marked "Preview — not public"
  (`CertificateResults.tsx:76-80`).
- Uses the admin PDF route. **Does not publish or write anything.**

**Gaps:**

1. It previews only the **public verification** layout, not the PDP digital snapshot (that doesn't exist yet).
2. It shows no cap or crimp (they don't exist yet).
3. It shows no advisory warnings in the preview itself.
4. A new lot that isn't in `coa_lots` yet falls back to the record's `createdAt` (`chronology.ts:55-56` via
   `groupLots`). That is correct.
5. Its `same()` matcher falls back to names when either record lacks a `strength_id` (`public.ts:221-222`). That differs
   slightly from the id-only PDP path.

**Smallest approach:** extend the same function to return the PDP data contract (Section 20), and render the PDP
section component in the admin panel with `preview: true`.

### Audit

`coa_audit` records actor, time, action and details for every step [CODE]:

| Event | Where |
|---|---|
| uploaded, extracted | `admin.ts:271-272` |
| edited (with a from/to diff), link_changed | `admin.ts:424-425` |
| approval_withdrawn | `admin.ts:426-432` |
| reviewed, link_checked, link_confirmed | `admin.ts:465, 473, 488` |
| warnings_acknowledged (with note), approved, rejected | `admin.ts:501, 511, 520` |
| published, unpublished | `admin.ts:537, 546` |
| revision_saved, report_replaced / revision_published, revision_discarded | `admin.ts:397, 561, 569` |
| correction_uploaded | `admin.ts:308, 313` |
| deleted, restored | `admin.ts:613, 575` |
| inventory_alert_raised / acknowledged | `admin.ts:599, 584` |

`logActivity` mirrors the key steps. The panel shows the per-record audit list (`[id]/route.ts:35`;
`CertificatesPanel.tsx:409, 428`).

**Audit gaps:**

- **Lot metadata changes** (cap, crimp, effective date) have no audit because they don't exist yet. They need
  `audit(null, …)` with a lot reference, or a `lot_id` in details.
- Retest association isn't an explicit event (implicit through the shared lot number).
- `coa_audit.record_id` has **no FK** and no lot column.

### Security

- **Unauthorized publication and admin access:** every executive route checks the session server-side.
- **Draft and synthetic exposure:** blocked in `PUBLISHED_WHERE` + `is_test` (`store.ts:202-209`). `includeTestRecords()`
  is true only in `next dev` with an explicit flag (`public.ts:21-23`). Phase 5's SQL also excludes `is_test`.
- **Unsafe uploads:** see Section 7.
- **Unsafe URLs:** see Section 9.
- **Stale superseded certificates:** atomic swap, no-store, every page `force-dynamic` (`search/route.ts:6`,
  `certificate/[id]/route.ts:5`, `lot/[lot]/page.tsx:7`, `shop/[slug]/page.tsx:38`). **No cache layer exists to
  invalidate**, so §20's "cache invalidation" is met trivially today. Any future caching must add tag invalidation on
  publish, unpublish, revise and delete.
- **Cross-strength mistakes:** customer paths match on `strength_id` (`public.ts:126-133, 182`). **But search groups by
  `productSlug + sizeLabel` text** (`search.ts:129-130`), using the *current* label resolved through `strength_id`
  (`public.ts:62, 73`). Two strengths that briefly share a label could merge into one group. Low risk; centralize on
  `strength_id` (Section 20).
- **Internal notes and customer data:** `toSearchable` exposes only `PublicReport` fields. `productSlug`, `aliases` and
  `strengthId` are server-only (`search.ts:19-29`). **[UNVERIFIED]**: the JSON response wasn't inspected live, but
  `buildGroups` copies only the whitelisted fields (`search.ts:152-165`).

---

## 13. Current certificate selection and chronology

**The rules** [CODE] (`chronology.ts:3-14, 46-61`):

- Lots are ordered by `coa_lots.first_uploaded_at` descending, with ties broken by lot number ascending.
- **Current** = the newest lot with at least one published report. The rest are historical, newest first.
- Within a lot, reports are ordered by `testedOn ?? issuedOn` descending, then `issuedOn`, then report number, then id.
- "Original testing" and "Retest" labels appear only when the dates support them (lines 39-43).
- Only published reports are passed in, so drafts can't displace the current lot.
- When the current lot loses its last published report, the next lot becomes current automatically.

**When the date is set** (`ensureLot`, `store.ts:300-306`, INSERT … DO NOTHING):

- at upload, if the lot number was extracted (`admin.ts:269`, the record's `createdAt`);
- at the edit that first enters it (`admin.ts:423`, `new Date()`);
- at publish, for safety (`admin.ts:536`, the record's `createdAt`).

This matches §13.1 ("the date/time when that lot's COA was first entered into the system").

**Edge: a lot number entered after upload.** If the lot number wasn't found at upload and is typed days later, the lot's
date is the **edit time**, not the PDF upload time. Arguably still "first entered". **Owner decision OD-03.**

**Who uses the shared chronology:**

| Surface | Uses `groupLots`? |
|---|---|
| Verify Before You Buy | Yes |
| Every Lot Certified | Yes |
| `/lot/[lot]` | Yes |
| Admin preview | Yes |
| **PDP** | **No.** It calls `buildGroups` and then overrides `current` with FIFO (Conflict B). |

**Duplicated selection logic** (§20):

1. `strengthCertificates` override (`public.ts:187-196`).
2. `certifiedStrengthIds` (`public.ts:142-150`) is a separate "current" notion, FIFO-based.
3. `publicGroupsForLot` (`public.ts:112-117`) and `searchPublic` both rebuild groups from scratch on every call. That is
   consistent, but done twice.
4. The SQL "published" predicate exists in three places:
   - `store.ts:202-203` (`PUBLISHED_WHERE`);
   - `lot-release-certificate.mjs:45-46`;
   - `lot-certificate-alerts.ts:42-44`.
   They are identical today, but have to be kept in step by hand.
5. `listPublishedRecords` orders by `issued_on` (`store.ts:209`), which is irrelevant to chronology (`groupLots`
   re-sorts) but potentially misleading.

---

## 14. Historical retention, browsing window and exact lookup

| Requirement | Status | Evidence |
|---|---|---|
| Rolling 12-month historical window | **Missing** | No date filter anywhere. Every published lot of a strength is listed. |
| No fixed lot-count limit | **Already implemented** for lots | `groupLots` has no cap. **But** search caps **groups** (product + strength) at 12 (`search.ts:49, 200`) and suggestions at 8 (`search.ts:48`). Those are search-breadth limits, not history limits. |
| Older exact-lot lookup | **Already implemented** (trivially, since nothing ages out) | `/lot/<lot>` (`public.ts:112-117`); search by exact or partial lot (`search.ts:108-115`) |
| An exact historical search is never redirected to the current lot | **Already implemented** | Matched lots are flagged with "Matches your search" (`CertificateResults.tsx:57-63`); groups are shown in full |
| Legitimate records are never deleted | **Already implemented** | Soft delete only (`store.ts:246-254`) |
| Withdrawn, unpublished, superseded and synthetic records stay out | **Already implemented** | `PUBLISHED_WHERE` |

**What the window needs [RECOMMENDATION]:** one cutoff in the shared contract (Section 20).

- Historical lots whose ordering date is older than 12 months are left out of **browsing**.
- They are still returned for **exact-lot** and report-number queries, and on `/lot/<lot>`.
- The primary stays visible even past 12 months (§18 suggestion).
- No schema change is needed.

**Owner decisions:**

- **OD-05:** which date the window uses: the lot ordering date, the newest test date, or the issue date.
- **OD-06:** a rolling 365 days or calendar months, and the time zone.

---

## 15. Same-lot corrections and replacements

**Exists** [CODE]:

- `uploadCorrection` (`admin.ts:281-317`).
- **Published report:** creates a pending `coa_revisions` row. The published version stays public. `publish_revision`
  applies it atomically, swapping the PDF and values together, setting `published_at`, and saving `previous` for lineage
  (`store.ts:389-416`; `admin.ts:550-565`).
- **Unpublished draft:** takes the new PDF directly. The old file stays stored (`admin.ts:309-314`).
- **Chronology is unaffected:** `coa_lots` is keyed by lot, and the revision doesn't touch it. §15 "Reset the lot's
  chronology / promote a historical lot" can't happen [CODE].
- **Content edits to a published record** also become pending revisions (`admin.ts:390-399`).
- At most one pending revision per record (DB index).

**Gaps:**

1. **A corrected report with a different report number or laboratory URL** can't go through the revision path
   (Conflict H). Today the administrator must edit the published record, which **unpublishes it at once**
   (`admin.ts:403-413`). There would be a public gap until it is re-confirmed and republished. §15 says the pending
   replacement must not displace the existing version.
   - **Smallest change [RECOMMENDATION]:** allow `labReportId` and `verificationUrl` (and their link confirmation) in a
     `correction` revision.
     - Validate the merged record, including `link_not_confirmed`, against the revision's own confirmation fields. The
       `coa_revisions` table **already has** `link_confirmed_url`, `_by` and `_at` columns (`coa-lifecycle.mjs:109`),
       which are unused today.
     - Keep the product, strength and lot identity edits unpublishing, as now (those mean a wrongly associated record,
       not a correction).
     - Probably no migration: `link_confirmed_report_id` could go in the patch JSON.
2. **The revision is invisible publicly by design.** No public "corrected" marker exists. **Owner decision OD-09**
   (whether customers see "Corrected report, replaces report X").
3. **The correction vs retest choice relies on the report number.** Same report number means correction; a different
   one means retest (`admin.ts:231-234, 251-262`). A genuine corrected report with a *new* number is treated as a retest
   and shows *alongside* the obsolete report, which §15 forbids ("Leave conflicting obsolete and replacement reports
   simultaneously presented"). The upload flow offers "upload as correction" only on a same-report conflict
   (`CertificatesPanel.tsx:243-249`).
   - **Smallest change:** an explicit operation choice at upload: **New Lot / Replace Existing COA / Add Historical Lot
     / Add Genuine Retest** (§16). It reuses the existing functions; only the UI selects the path.

---

## 16. Late historical lot entry

**Status: Missing** [CODE].

- `coa_lots.first_uploaded_at` is immutable and set from the upload time (`store.ts:300-306`).
- An older lot uploaded today becomes **primary**, which §16 forbids.
- The existing "Historical lot (sold out / disposed)" checkbox (`records.historical`, `CertificatesPanel.tsx:655-656`)
  **has no effect on public ordering**. Its only consumer, `lotAvailability`, is dead code.
- The `coa_lots` columns `chronology_source`, `needs_review` and `review_note` exist but have no UI.

**Smallest change [RECOMMENDATION]:** a certificate-only additive migration on `coa_lots` (Section 28):

- `effective_ordering_at` (nullable);
- `chronology_source` extended to allow `'manual'`;
- `effective_set_by` / `effective_set_at`.

`groupLots` would sort on `effective_ordering_at ?? first_uploaded_at`. The real import timestamp stays truthful in
`first_uploaded_at`.

**Admin flow:**

- "Add Historical Lot" asks for the effective date.
- The preview shows the resulting position before publication.
- The setting is audited.

**Reuse:** the `historical` checkbox can't safely be reused as is. It is per **record**, not per lot, and carries
"sold out / disposed" inventory meaning. **Recommend** replacing it with the lot-level control. **Owner decision
OD-04.**

---

## 17. Genuine retests and failed-retest warnings

| Requirement | Status | Evidence |
|---|---|---|
| Retests grouped under the original lot, each with its own PDF, URL, findings and dates | **Already implemented** | One `coa_records` row per report; grouping by `lotKey` (`chronology.ts:46-52`) |
| Ordered within the lot, newest testing first | **Already implemented** | `orderReports` (`chronology.ts:31-44`) |
| A retest of a historical lot never promotes it | **Already implemented** | Lot order uses `first_uploaded_at`, not the test date |
| A failed retest creates a persistent warning in Certificates | **Partially implemented** | `test_failed_*` / `oos_*` advisories, plus the persistent `coa_inventory_alerts` quality alert on publish (`admin.ts:592-600`), worded as inventory (Conflict F) |
| Acknowledgment ≠ pass | **Already implemented** (admin side) | Section 10 |
| An older pass must not conceal a newer failure | **Missing** (public side) | Public results show **no status at all** (`CertificateResults.tsx:15-17`). Reports are listed newest first, so a failed retest appears at the top, but nothing marks it as failed. |
| No inventory holds or mutations | **Already implemented** for certificates; see Conflict F wording | — |

**Smallest change [RECOMMENDATION]:**

- Add a derived `warnings` array to the shared contract (Section 20): for example, `{kind: "failed_finding",
  reportId, test}` for any published report in the lot with a `failed` test or a failed criterion.
- All three surfaces render one restrained line. Wording: **owner decision OD-10**.
- The **primary report** within a multi-report lot: **owner decision OD-08**. Today it is "newest testing first"
  (`StrengthCertificate.tsx:195` takes `reports[0]` for purity).

---

## 18. Chronological edge cases

Recommendations for owner review. None of these is approved.

| Case | Current behavior [CODE] | Recommendation |
|---|---|---|
| Draft entered before a newer lot but published after it | It sorts by its **own** first-entry time, so it lands *below* the newer lot (historical) | Keep it (stable, deterministic). Show its placement in the preview. **OD-03** |
| Two lots with identical dates | Lot number ascending (`chronology.ts:59`) | Fine. Use descending lot number if the owner prefers. |
| Missing ordering date | Falls back to the earliest record `createdAt` (`chronology.ts:56`) | Fine |
| Ambiguous legacy data | `coa_lots.needs_review` / `review_note` exist with no UI | Surface them in the admin lot view |
| Historical backfill | Only `'backfill'` from the November 14 migration | Use `effective_ordering_at` + `'manual'` |
| Withdrawn primary | The next published lot becomes current automatically (`chronology.ts:9-10`) | Keep it. The failed-finding warning keeps failures visible. |
| A selected historical report corrected or withdrawn | Every read is live; no stale copy | On the PDP, re-fetch on selection (Section 24) |
| Primary older than 12 months | n/a (no window) | Keep the primary visible |
| 12-month cutoff | — | **OD-05 / OD-06** |
| Cache invalidation | Nothing cached | Add tag invalidation only if caching is introduced |

---

## 19. Cap and crimp metadata

**Status: Missing.** `grep -i crimp|cap_color` over `src` and `scripts` finds nothing [CODE].

**Where it belongs** [RECOMMENDATION]:

- On **`coa_lots`**, which is already the certificate-lot entity (one row per lot, independent of reports and
  inventory).
- That keeps it through corrections and retests automatically (§19).
- Add two nullable TEXT columns: `cap_color` and `crimp_color`. Optionally `cap_color_custom` / `crimp_color_custom`,
  or one free text with a controlled-vocabulary check in the app.

**Writes:**

- A small admin "Lot details" control in Certificates.
- Audited.
- Never guessed. NULL renders as "Not recorded" or is omitted: **owner decision OD-11**.

**`coa_lots` currently has no `strength_id`.** It isn't needed for colors (the lot is globally unique), but adding a
nullable `strength_id` would let the chronology group on the permanent id (Section 20).

---

## 20. Recommended shared published-certificate data contract

**One server function** [RECOMMENDATION], for example in `src/lib/coa/public.ts`:

```ts
publishedCertificatesForStrength(strengthId, opts?: { includeBeyondWindow?: boolean; previewRecordId?: string })
  → {
      strengthId, productSlug, compoundName, sizeLabel, sku,
      current: Lot | null,              // chronology only (groupLots); never FIFO
      historical: Lot[],                // newest first; within window unless includeBeyondWindow
      olderAvailable: boolean,          // there are lots beyond the window (exact-lot lookup still works)
    }
Lot    = { lotNumber, orderingDate, capColor, crimpColor, warnings: Warning[], reports: Report[] }
Report = { id, laboratoryName, labReportId, testedOn, issuedOn, testing, pdfUrl, verificationUrl,
           findings?: Finding[]  /* PDP only; omitted for the two public surfaces */ }
```

**Build it from what exists:**

- `listPublishedRecords` (the one `PUBLISHED_WHERE`);
- `listLots`;
- `groupLots`.

**Group by `strength_id`**, not by the label text. `searchPublic`, `publicGroupsForLot`, the PDP and the admin preview
all call it. Search keeps its own *matching*, but takes groups from this function.

**What it removes:**

- the FIFO override (`public.ts:187-196`);
- the separate `certifiedStrengthIds` notion (if Conflict D is resolved);
- the label-based `groupKeyOf` (`search.ts:129-130`).

**What it never reads:** `inventory_*`, `strength_inventory` or `nextFifoLots`.

**The SQL published predicate:** keep `PUBLISHED_WHERE` as the single TS source. If Phase 5 stays, add a comment
cross-reference to the two SQL copies.

**Records with a NULL `strength_id`:**

- Today they are searchable but never attached to a strength (`public.ts:119-124`).
- The contract must decide: they stay search-only until re-linked.
- Production has none [REPORTED: "0 unlinked"].

---

## 21. Verify Before You Buy

| Item | Status | Evidence |
|---|---|---|
| Inline panel under the header, no redirect, no sign-in | **Already implemented** | `VerifyHeader.tsx:7-9, 44-80`; `Header.tsx:197` |
| Actual emblem | **Already implemented** | `/VeriCert-Emblem-Gray-Gold.svg` (`VerifyHeader.tsx:31`) |
| Approved wording | **Already implemented** | "Verify before you buy" (61), "Find the published Certificate of Analysis for a compound, strength or lot." (64) |
| Placeholders | **Already implemented** | `VerifySearch.tsx:35-36`: exact historical strings |
| Desktop, mobile and menu placements | **Already implemented** [CODE]; visual **[UNVERIFIED]** this session | `Header.tsx:115, 189, 193, 215` |
| Focus, keyboard and dismissal | **Already implemented** | Escape (`VerifyHeader.tsx:45-51`); combobox ARIA (`VerifySearch.tsx:197-202`); list Escape doesn't close the panel (140-142); auto-focus (75) |
| Search: compound, alias, strength, SKU, partial or exact lot, report number | **Already implemented** | `search.ts:82-127` |
| Normalization | **Already implemented** | `compact` (`search.ts:51`) |
| No guessed identity | **Already implemented** | Lot and report numbers exact, prefix or substring only; typo tolerance for names only (`search.ts:108-115`) |
| Several candidates shown explicitly | **Already implemented** | All groups listed; nothing chosen (`search.ts:14-16`) |
| A catalog candidate is never presented as verified | **Already implemented** | Labelled "No published certificate" (`VerifySearch.tsx:235`; `search.ts:209-225`) |
| Error and no-result states | **Already implemented** | Rate-limit and unavailable messages (96, 100); empty-state copy (`VerifySearch.tsx:23-30`) |
| Current + historical results, two actions | **Already implemented** | `CertificateResults.tsx` |
| Cap and crimp | **Missing** | Section 19 |
| Failed-finding warning | **Missing** | Section 17 |
| 12-month window | **Missing** | Section 14 |
| Action wording | **Requires owner decision** (OD-14) | Live: "Verify VeriCert COA" / "Verify with {lab}" (`CertificateActions.tsx:43, 53`). §23.1 proposes "VIEW VERICERT COA" / "VERIFY AT VANGUARD" |
| BAC Water excluded from search | **Not applied** to certificate search | Catalog candidates come from `listProducts()` + `pricedSizes` (`public.ts:95-107`); no exclusion. This matches §23.2. |

**Package 3 header arrangement:** must be preserved. No Phase 2 change to `Header.tsx` is needed.

---

## 22. Every Lot Certified

| Item | Status | Evidence |
|---|---|---|
| A distinct section with its own search (not a link) | **Already implemented** | `EveryLotCertified.tsx:12-74`; mounted at `how-we-test/page.tsx:149` |
| Heading, approved supporting text, motto with curly quotes, gold-ink | **Already implemented** | Lines 46-55: exact text |
| Navy-gold emblem focuses the search | **Already implemented** | Lines 35-44 |
| Same endpoint and component as the header | **Already implemented** | Lines 5, 68 |
| Desktop search about 75% width, centred | **Already implemented** (710px of a 944px column, lg+ only): **do not repeat** | Lines 64-69; memory: closeout Nov 10, `bb1cfae` |
| Mobile and header unaffected by that sizing | **Already implemented** | Applied only at `lg:` |

**Gaps:** the same as Verify Before You Buy (cap/crimp, warnings, window, action wording). **No layout change is needed
for Phase 2.**

---

## 23. Product Detail Page

**Route:** `src/app/shop/[slug]/page.tsx`. Signed-in only (`requireCustomerForPage`, lines 71-73). `force-dynamic`.

**Placement today:**

| Element | Line |
|---|---|
| Gallery | 198 |
| Purity badge | 211-213 |
| Add-to-cart panel | 219 |
| **Certificate panel** | **235** |
| Specs (with the certified purity row) | 237-251 |
| Description | 262 |
| Related compounds | 271 |

**Strength switching** [CODE]:

- All strengths' certificate data is loaded server-side once and keyed by `strengthKey` (the id, or the label as
  fallback: `src/lib/products/strengths.ts:16-18`).
- Client components read the same `useStrength()` as price and availability (`StrengthCertificate.tsx:12-14, 29, 36,
  48`).
- **So there is no stale or cross-strength data, and no network fetch on switching.** This satisfies §24.2 / P3-02 for
  the existing fields.
- **[TEST-EXISTS]** t-certs B "strength switch".

| Requirement | Status |
|---|---|
| §24.1 default = shared chronology | **Conflicting** (Conflict B) |
| §24.2 per-strength retrieval, never another strength's certificate | **Already implemented** (id-matched, `public.ts:182`) |
| §24.2 honest no-certificate state | **Partially implemented** (renders nothing) |
| §25 digital findings snapshot (purity, measured quantity, sterility, endotoxins, fentanyl, identity) | **Missing.** Only the printed purity (`StrengthCertificate.tsx:96-101`). The data largely exists on the record (`purity_result`, `quantity_result`, `test_results` with `method`, `result`, `status`); it isn't passed to the client. |
| §26 interactive historical selection | **Partially implemented** (the modal dialog lists historical lots in the public layout; no in-place switch, no findings) |
| §27.1 legacy static purity | **Resolved** (the product-level purity is stripped: `certified-purity.ts`). No static lot field remains on the PDP. The JSON-LD Purity property (`page.tsx:134-138`) uses the FIFO purity; it must follow the chosen default after Conflict B. |
| Duplicate widgets | **Risk.** Badge + spec row + panel show the same purity three times when present |

**Phase 3 data exposure:**

- The digital snapshot needs `findings` (Section 20) sent only for the PDP.
- The public contract must keep omitting them (`types.ts:201-203`).

---

## 24. Historical PDP viewer state

**Recommended [RECOMMENDATION]:** everything stays in local component state inside `StrengthCertificatePanel`.

```
const [selected, setSelected] = useState<{ lot: string; reportId: string } | null>(null)
```

- `null` = the current lot.
- **Reset to null whenever the strength changes:** key the panel on `strengthKey(selected)`.
- **Data:** already preloaded for every lot of every strength (as today), so selection needs no server call and no
  write.
- **Freshness:** a correction or withdrawal published while the page is open is picked up on the next navigation
  (`force-dynamic`). If the owner wants live protection, re-validate the selected report on selection through
  `/api/verify/certificate/[id]` HEAD. **OD-15.**
- **Browser behavior** (refresh, back button, shareable link): not decided. Default: nothing in the URL, so a refresh
  returns to the current lot (**OD-15**).
- **Never touches:** the price, image, quantity, `StrengthProvider` or any purchase control. The panel is already
  separate from `AddToCartPanel`.
- **Required elements:** a clearly visible "Viewing historical COA" marker and a "Return to current" button, with the
  wording decided by the owner.

---

## 25. Inventory independence: findings and certificate-side dependencies

### Certificate-side reads of inventory or catalog stock state

| # | Location | Reads | Effect | Classification |
|---|---|---|---|---|
| 1 | `public.ts:174-200` (`strengthCertificates`) | `nextFifoLots` | PDP current lot and purity | **Conflict B** |
| 2 | `public.ts:142-150` (`certifiedStrengthIds`) | `nextFifoLots` | List indicator | **Conflict D** |
| 3 | `public.ts:83` (`publishedSearchables`) | `withStock(products)` | Loads stock but **doesn't use it** for search output | **Harmless but unnecessary.** Remove the `withStock` call (certificate-only). |
| 4 | `validate.ts:111-113, 135-137` | `products.batch_numbers` | Acknowledgment required | **Conflict E** |
| 5 | `validate.ts:126-133` | availability status | Information warning | **Apparent** |
| 6 | `admin.ts:167-169` (`derive`) | `products.batch_numbers` → `inventory_lot` | Feeds #4 | **Conflict E** |
| 7 | `public.ts:29-45` (`lotAvailability`) | stock, status | **Unused** | Dead code: remove |
| 8 | `CertificatesPanel.tsx:647-658` | `inventory_status`, `historical` | No public effect | **Conflict E** |
| 9 | `admin.ts:592-600` | none (wording only) | Inventory-worded alert | **Conflict F** |

### Inventory → certificate reads (Phase 5)

`vc_lot_update`, `releaseBlock()` and `syncLotCertificateAlerts()`. **Conflict C.**

### Order → certificate reads (Phase 3)

`orders/lots.ts`. **Conflict A.**

### What is already independent [CODE]

The publish action, chronology, search, `/lot`, the PDF route, the preview and the lot identity tables (`coa_lots`,
`coa_records`) have no inventory reference apart from items 3–6 above.

### P1-14 fixtures (future)

The local test database (`scripts/stage3-tests/seed-local.mjs`, PGlite shim) can represent:

- no inventory row;
- zero stock;
- nonzero stock;
- an unreleased lot;
- a released lot.

A future test can then assert identical certificate output across all of them. After B and D are resolved, this would
pass by construction.

---

## 26. Functionality that must be preserved

- Executive authentication, 2FA and the Certificates tab layout.
- Upload, drag-and-drop and duplicate detection.
- The extraction grounding gate.
- `manual_fields`.
- Drafts.
- Synthetic isolation.
- Confirm laboratory link.
- Advisory acknowledgment.
- Approve, publish, unpublish, revisions, soft delete and restore.
- The audit trail.
- The preview.
- Laboratories, acceptance criteria and their thresholds (do not modify them).
- The shared search, its matching rules, the `/lot/<lot>` permanent page (QR target) and the PDF route.
- The Package 3 header arrangement.
- The Every Lot Certified copy, motto, emblem and 710px desktop column.
- Phase 1 `strength_id`.
- The signed-in PDP gate.
- Everything in inventory, orders, checkout, payments and pricing.
- The reconciliation-lot rule, if the owner keeps it.

---

## 27. Missing or conflicting functionality, and minimum changes

| # | Item | Minimum change | Schema? | Phase |
|---|---|---|---|---|
| 1 | PDP FIFO selection (B) | Use chronology; drop `nextFifoLots` | No | 3 (or a standalone correction once B is decided) |
| 2 | Indicator FIFO (D) | Per owner decision | No | 2 |
| 3 | Order links (A) | Per owner decision | No | none / separate |
| 4 | Release gate and alerts (C) | Per owner decision | **Yes, if removed** | separate inventory change |
| 5 | Inventory advisories and controls (E) | Delete the advisories, hide the controls, remove `lotAvailability` and the unused `withStock` | No | 1 |
| 6 | Quality-alert wording (F) | Reword | No | 1 |
| 7 | `unknown_size` by label (G) | Validate against `strengthId` | No | 1 |
| 8 | Correction with a new report number or URL (H) | Allow them in a correction revision, with revision-level confirmation | Probably no (columns exist) | 1 |
| 9 | Operation choice (New / Replace / Historical / Retest) | Upload-time choice routing to the existing functions | No | 1 |
| 10 | Late historical entry | `coa_lots.effective_ordering_at` + `'manual'` source | **Yes (additive)** | 1 |
| 11 | Cap and crimp | `coa_lots.cap_color`, `crimp_color` | **Yes (additive)** | 1 (data), 2/3 (display) |
| 12 | Re-extract action | Reuse `proposeFromPdf` | No | 1 |
| 13 | Reconfirm on PDF change | Compare the file sha at confirmation | Maybe (or audit-based) | 1 |
| 14 | Shared contract | New function; refactor callers | No | 1 (service), 2/3 (consumers) |
| 15 | 12-month window | In the contract | No | 1 / 2 |
| 16 | Failed-finding warnings, public | In the contract + one line per surface | No | 1 / 2 / 3 |
| 17 | PDP digital snapshot | New section component | No (JSONB `test_results` suffices; optional limit and unit keys) | 3 |
| 18 | PDP in-place history | Local state | No | 3 |
| 19 | PDP honest empty state | One neutral line | No | 3 |
| 20 | Preview of the PDP layout, cap/crimp and warnings | Extend `previewGroupsForRecord` | No | 1 / 3 |
| 21 | Stale comment in `lab-record-rules.ts:9-13` | Correct it | No | 1 |
| 22 | Laboratory-host edit silently hides links | Warn, or trust the snapshot | No | 1 |

---

## 28. Proposed certificate-only schema changes, migration, backfill and rollback

**One additive migration on `coa_lots`** [RECOMMENDATION]. Not created, not run.

```sql
ALTER TABLE coa_lots ADD COLUMN IF NOT EXISTS cap_color TEXT;              -- nullable, no default
ALTER TABLE coa_lots ADD COLUMN IF NOT EXISTS crimp_color TEXT;            -- nullable, no default
ALTER TABLE coa_lots ADD COLUMN IF NOT EXISTS effective_ordering_at TEXT;  -- nullable; NULL = use first_uploaded_at
ALTER TABLE coa_lots ADD COLUMN IF NOT EXISTS metadata_updated_at TEXT, ADD COLUMN IF NOT EXISTS metadata_updated_by TEXT;
-- chronology_source CHECK widened to include 'manual' (drop + re-add the CHECK by name)
-- optional: ADD COLUMN strength_id TEXT REFERENCES product_strengths(id) ON DELETE RESTRICT (backfill from coa_records)
```

**Why existing structures don't suffice:**

- `records.historical` is per report and carries inventory meaning.
- `first_uploaded_at` must stay truthful.
- There is no place for lot-level physical metadata.

**Impact:**

- No existing value changes. New columns read NULL, so ordering and display are identical until set.
- PDFs and URLs are untouched.

**Backfill:**

- None for colors (never guess them, §19.2).
- None for the effective date.
- An optional `strength_id` backfill only where every published record in the lot agrees.

**Ambiguous legacy data:** leave NULL and set `needs_review`.

**Approach:** follow the existing migration pattern:

- dry run first, with BEFORE/AFTER fingerprints of `coa_records`, `coa_files`, `coa_audit` and `coa_lots`;
- `--apply` in one transaction;
- `--rollback` drops only the new columns if all are NULL, else stops.

This is the same pattern as `scripts/coa-strength-id.mjs` and `scripts/lot-release-certificate.mjs`.

**Optional:** `coa_revisions` may need `link_confirmed_report_id` (item 8). The patch JSON can hold it instead, which
avoids a migration.

**Migration risk:** low. It touches no inventory, order, product or strength table, except as an FK target if the
optional `strength_id` is added.

---

## 29. Phase 1, 2 and 3 implementation recommendations

**Before any phase:** owner decisions A–F (Section 35). Item 1 (Conflict B) affects Phase 1's contract design even
though the PDP change itself belongs to Phase 3.

### Phase 1 — Certificates and shared data

- Items 5–14, 20–22 from Section 27.
- The `coa_lots` migration (Section 28).
- The shared contract function with unit tests (Section 31), including the 12-month window and warnings.
- **No public visual changes.**
- Callers can switch to the contract with byte-identical output, which proves equivalence before Phase 2.

### Phase 2 — Public verification

- Switch search and `/lot` to the contract (grouping by strength id).
- Render cap and crimp, the failed-finding line, "older lots available" for the window, and the final action wording.
- Resolve Conflict D if the owner chooses that.
- **No layout change** to the header or the Every Lot Certified section.

### Phase 3 — PDP

- Default from the contract (resolves B).
- Honest empty state.
- Digital snapshot (final fields chosen by the owner).
- In-place history with local state.
- Cap and crimp.
- Purity shown once rather than three times (owner decision).
- JSON-LD follows the default.

---

## 30. Architectural assessment matrix

Status key: **AI** already implemented · **PI** partially implemented · **M** missing · **C** conflicting · **UV**
unable to verify · **OD** requires owner decision.

| Requirement | Existing implementation | Exact code reference | Status | Required change | Phase | Risk |
|---|---|---|---|---|---|---|
| **P1-01** Admin access, staff permissions, 2FA; no customer or signed-out access | Executive session check on every certificate route | `require-auth.ts:26-28`; `certificates/[id]/route.ts:31`; `preview/route.ts:14`; `pdf/route.ts:13` | AI (2FA chain **UV**: not re-traced) | None | 1 (regression test only) | Low |
| **P1-02** Original PDF kept; drafts; draft and synthetic not public | SHA-checked bytes; drafts save freely; `PUBLISHED_WHERE` + `is_test` | `store.ts:202-212, 495-520`; `admin.ts:372-374`; `certificate/[id]/route.ts:16-17` | AI | None | 1 (tests) | Low |
| **P1-03** Server requires PDF + URL + explicit confirmation; drafts unaffected | Publish re-checks; errors block approve and publish only | `admin.ts:524-532`; `validate.ts:71-83, 167-178` | AI | Add PDF-change reconfirmation | 1 | Low |
| **P1-04** No scraping veto after manual confirmation | Link check is a diagnostic/warning | `admin.ts:468-475`; `validate.ts:179-186`; `url-check.ts:32` | AI | Optional removal of CHECK LINK (OD-12); fix the stale comment | 1 | Low |
| **P1-05** Correct candidates; survive reload and re-extraction; preserve identifiers, quantity, units, statuses | `manual_fields`; grounding gate; as-printed results | `admin.ts:299, 321-324, 385`; `extract.ts:8-23` | PI | Re-extract action; optional limit/unit keys | 1 | Low |
| **P1-06** Acknowledged advisories permit publication; findings unchanged; no inventory requirement | Advisory model exists; **inventory advisories present** | `validate.ts:8-14, 49-53, 111-113, 135-137`; `admin.ts:492-504` | PI / **C** (Conflict E) | Remove the inventory advisories | 1 | Low |
| **P1-07** Protected preview; drafts don't displace; explicit publish and withdraw; audit; cache | Preview, publish, unpublish and audit all exist; no cache layer | `public.ts:212-230`; `admin.ts:524-549`; `store.ts:605-618` | PI (preview lacks the PDP layout, cap/crimp and warnings) | Extend the preview | 1 / 3 | Low |
| **P1-08** Ordinary chronology; previous primary becomes historical; strengths independent; edits don't reset | `coa_lots` immutable first-entry; `groupLots` | `chronology.ts:46-61`; `store.ts:300-306` | AI for public surfaces; **C** on the PDP (B) | Shared contract keyed by `strength_id` | 1 | Medium (PDP) |
| **P1-09** Corrected report replaces only on publish; chronology unchanged; PDF, findings and URL coherent | Revision + atomic apply; **URL and report number excluded** | `admin.ts:281-317, 390-399, 550-565`; `store.ts:393-416` | PI / **C** (Conflict H) | Allow identity-link fields in correction revisions | 1 | Medium |
| **P1-10** Late historical entry at its effective date | None; `historical` flag doesn't affect ordering | `store.ts:300-306`; `CertificatesPanel.tsx:655-656` | M | `effective_ordering_at` + UI | 1 | Medium (migration) |
| **P1-11** Retests grouped; order; failed warnings ≠ pass; no inventory | Grouping and order exist; admin advisories and alert (inventory-worded) | `chronology.ts:31-44`; `admin.ts:592-600` | PI / **C** (Conflict F) | Reword; contract warnings | 1 | Low |
| **P1-12** Cap and crimp per lot | None | — | M | `coa_lots` columns + UI | 1 | Low |
| **P1-13** Shared service: window, older lookup, grouping, correction, withdrawal; nothing stale | Grouping and lookup exist; no window; duplicated selection | `public.ts:94-117, 142-200`; `search.ts:147-177` | PI | Single contract + window | 1 | Medium |
| **P1-14** Identical output whatever the inventory state | Public verify: yes. PDP and indicator: no | `public.ts:142-150, 174-200` | **C** (B, D) | Remove FIFO reads | 1 / 2 / 3 | Medium |
| **P1-15** Tests, TypeScript, lint, build, screenshots; no migration or deploy without authorization | Local harness exists (`scripts/stage3-tests/`, `run-all.sh`) | — | PI (no unit tests for `lib/coa`) | Add unit tests | 1 | Low |
| **P2-01** Header verify inline; branding; desktop/mobile; signed in/out; focus; dismissal | Exists | `VerifyHeader.tsx`; `Header.tsx:115-215`; `VerifySearch.tsx:139-202` | AI (visual **UV** this session) | None | 2 (regression) | Low |
| **P2-02** Every Lot Certified wording, motto, emblem; desktop sizing | Exists; 710px applied | `EveryLotCertified.tsx:46-69` | AI | Don't repeat the resize | 2 | Low |
| **P2-03** Compound, alias, strength, SKU, lot and report search; explicit choices; no misleading candidates | Exists | `search.ts:82-227`; `public.ts:94-109` | AI | Group by strength id | 2 | Low |
| **P2-04** Identical chronology across surfaces (12 lots, 13th, >12, drafts, corrections, late entries, retests, strengths) | Same `groupLots` for public surfaces; PDP differs; no late entry | `chronology.ts`; `public.ts:187-196` | PI / **C** | Contract + B + late entry | 1 / 2 / 3 | Medium |
| **P2-05** Older exact lookup; inventory-independent; failed-retest presentation | Lookup works; public verify inventory-free; no failed warning | `public.ts:112-117`; `CertificateResults.tsx:15-17` | PI | Contract warnings | 2 | Low |
| **P2-06** Correct PDF + URL per report; corrections, withdrawals, cache; cap/crimp | PDF and URL per report; laboratory link can drop on a host edit; no cap/crimp | `public.ts:49-53`; `CertificateActions.tsx` | PI | Section 9 risk fix; cap/crimp | 1 / 2 | Low |
| **P2-07** No grid on public surfaces; shopping search, header, legal, pricing, orders untouched | No analytical values public | `types.ts:201-214` | AI | Keep it so | 2 | Low |
| **P2-08** Desktop/mobile evidence, keyboard, a11y, tests, build | Harness and live scripts exist | `t-live-cc-signed-out.mjs` etc. | PI | Extend | 2 | Low |
| **P3-01** PDP default = public primary; concise; no duplicate widgets | FIFO default; purity shown up to three times | `public.ts:174-200`; `page.tsx:211-251` | **C** (B) | Contract default; de-duplicate | 3 | Medium |
| **P3-02** Strength switch updates the certificate only; no stale data | Client keyed by strength id; separate from purchase controls | `StrengthCertificate.tsx:29-51`; `strengths.ts:16-18` | AI | Keep | 3 | Low |
| **P3-03** Historical selection updates everything; marker; return; no writes | Modal list, no findings, no in-place update | `StrengthCertificate.tsx:112-120` | PI | Local-state viewer | 3 | Low |
| **P3-04** Publication, backfill, correction, retest and withdrawal consistent across all three; window; no stock dependency | Consistent for public verify; PDP FIFO | as above | PI / **C** | Contract | 1 / 3 | Medium |
| **P3-05** Digital findings match the report; measured ≠ nominal; missing and failed shown honestly | Data exists, not rendered | `types.ts:46-52, 70-75`; `criteria.ts` | M | Snapshot component | 3 | Medium (scientific wording) |
| **P3-06** Cap and crimp per selected lot | None | — | M | After P1-12 | 3 | Low |
| **P3-07** Existing PDP and purchasing protected; no server-persisted view state | Panel separate from `AddToCartPanel` | `page.tsx:219, 235` | AI (structure) | Keep the separation | 3 | Low |
| **P3-08** Evidence, accessibility, tests, build | Harness exists | — | PI | Extend | 3 | Low |
| **Conflict A** order-history links | Live | `orders/lots.ts:15-44` | **C / OD** | Decision A | — | Low |
| **Conflict B** PDP FIFO default | Live | `public.ts:174-200` | **C / OD** | Decision B | 3 | Medium |
| **Conflict C** release gate + alerts | Live (prod DB) | `lot-release-certificate.mjs:31-77`; `lot-certificate-alerts.ts` | **C / OD** | Decision C | separate | **High** if reversed (migration on a live inventory function) |
| **Conflict D** indicator FIFO | Live | `public.ts:140-158` | **C / OD** | Decision D | 2 | Low |
| **Conflict E** inventory findings in the editor | Live | `validate.ts:111-137`; `CertificatesPanel.tsx:647-658` | **C / OD** | Decision E | 1 | Low |
| **Conflict F** inventory-worded quality alert | Live | `admin.ts:592-600` | **C / OD** | Decision F | 1 | Low |
| **Conflict G** label-based `unknown_size` | Live | `validate.ts:108-110` | **C** | Validate by id | 1 | Low |
| **Conflict H** correction excludes URL and report number | Live | `admin.ts:298, 330, 403-413` | **C** | Revision path | 1 | Medium |
| Vanguard historical rejection | Diagnostic only now | `url-check.ts:29-32`; `validate.ts:179-186` | AI | — | — | Low |
| Synthetic isolation | `is_test` excluded everywhere public | `store.ts:208`; `public.ts:21-23` | AI | — | — | Low |
| 12-month window | None | — | M | Contract | 1 / 2 | Low |
| Same-lot correction | Revisions | `admin.ts:281-317` | PI | H | 1 | Medium |
| Lot uniqueness | Global `lot_key` | `coa-lifecycle.mjs:92` | AI | Confirm with the owner that lot numbers are global (OD-16) | — | Low |
| Live verification results | Report only | Connectivity report §4 | UV | — | — | — |

---

## 31. Existing test coverage, gaps and future test plan

**Existing** [TEST-EXISTS; **none were run during this assessment**]:

| Suite | Count reported | Covers |
|---|---|---|
| `scripts/stage3-tests/t-certs.mjs` | 52 assertion calls counted by grep; 56/56 reported | Phases 1–4 and "never" checks |
| `t-lot-release-mig.mjs` | 25 reported | Phase 5 migration |
| `t-lot-release-ui.mjs` | 34 reported | Phase 5 UI |
| `t-live-cc-signed-out.mjs` | 16 reported | Live, signed out |
| `scripts/cc-prod-verify.mjs` | 6 reported | Read-only production |

The COA lifecycle work (`7161af7`) and the Vanguard work (`7978ab4`) reported test results in earlier sessions. No
dedicated suite for `lib/coa` admin behavior (upload, extract, confirm, acknowledge, revise) is present in
`scripts/stage3-tests/` [CODE: file list].

**Missing:**

- **No unit tests at all** for `chronology.ts`, `search.ts`, `validate.ts`, `criteria.ts`, `verification-url.ts`,
  `lab-record-rules.ts` or `extract.ts`'s grounding gate. There are no `*.test.ts` files in the repo.
- No test asserting identical output for different inventory states (P1-14).
- No test of corrections with a new URL, late entry, or the window.

**Recommended future test plan:**

- **Pure unit tests (no database):**
  - `groupLots`: 12 lots, a 13th, more than 12, ties, missing dates, late effective dates;
  - `orderReports`: retests;
  - `validateRecord`: every gate's level;
  - `checkVerificationUrl`;
  - the grounding gate with a synthetic text layer (not historical identifiers).
- **Contract tests (PGlite shim):** the same output for the 5 inventory fixtures; publish, unpublish, revise, delete and
  restore transitions; an exact lookup beyond the window.
- **Browser tests (existing Edge harness):**
  - header and Every Lot Certified parity (same lot ids and order);
  - PDP default = header current;
  - PDP history switch and return;
  - strength switch resetting the history selection;
  - cap and crimp rendering, and the "not recorded" state.
- **Regression:** the full `run-all.sh`, TypeScript, ESLint and the build.
  - The 20 stale Package 1 expectations should be fixed first so failures are meaningful.
  - The working tree has uncommitted edits to the three Package 1 test files. Those may be that fix in progress; they
    were not inspected or altered.

---

## 32. Security and data-integrity risks

1. **The published predicate is duplicated in three places** (TS + two SQL copies). Drift would make release and alerts
   disagree with public display. Mitigation: cross-reference comments and one shared test.
2. **A laboratory-host edit silently drops public laboratory links** (Section 9).
3. **Search groups by label text,** not strength id (Section 12).
4. **A corrected PDF keeps the old link confirmation** (Section 9).
5. **The PDF is base64 in Postgres:** size and memory; a 4 MB limit caps it. Note it for a future move to private Blob.
   Not required now.
6. **`coa_audit` has no FK and no lot column;** lot-level edits need a convention.
7. **Phase 5 rollback also removes the reconciliation-lot rule** (Section 3.3).
8. **The JSON-LD Purity uses the FIFO figure** (Conflict B). A structured-data claim can differ from the shared
   current lot.
9. **The `date_order` hard error** could block a genuine report (Section 10).
10. **AI extraction is untested live** (memory: no local key). The grounding gate limits the damage, but provenance
    quality is [UNVERIFIED].

---

## 33. Potential regressions

- **Changing the PDP selection:**
  - the purity badge and spec row may appear where they didn't (zero-stock strengths) or change figure;
  - the t-certs B/C FIFO assertions will fail by design.
- **Grouping search by `strength_id`:** results for records with a NULL `strength_id` change (they need a fallback
  group).
- **Removing the `lot_not_in_catalog` advisory changes acknowledgment fingerprints.** Records acknowledged under the old
  set keep their stored acknowledgments. Unaffected, because `unacknowledged()` only looks for missing ones.
- **Rewording the quality alert:** existing alert rows keep the old reason text. Display only.
- **The `coa_lots` migration:** none expected (NULL columns). Widening the CHECK must keep existing values valid.
- **Reversing Phase 5:** every Stage 2/3 suite that now publishes a certificate before releasing (the `f38a521` edits to
  `t-api`, `t-engine`, `t-stage2`, `t-ui` and `t-regress`) would need reverting.

---

## 34. Known open items carried in from the live build

| Item | Confirmed in code? | Location | Phase / decision |
|---|---|---|---|
| Order confirmation emails name lots as plain text with no certificate link | Consistent with code: `describeLots` (`orders/lots.ts:56-61`) returns text. Email templates not opened. | `orders/lots.ts` | Out of scope (§32 excludes orders); owner decision OD-17 |
| The "Certificate of analysis postings" preference is stored but nothing sends | [CODE]: `notifyCoa` is saved through `src/app/api/account/notifications/route.ts` and shown in `src/app/account/NotificationPreferences.tsx:63-65`; **no sender** found in `lib/coa/admin.ts` publish | `admin.ts:524-541` (no email call) | OD-18 (not in this assignment's scope) |
| `unknown_size` after a strength rename blocks approve and publish until re-selected | [CODE] | `validate.ts:108-110` | Phase 1 (Conflict G) |
| Changing the strength on a published certificate unpublishes it (pending + hidden) | [CODE] | `admin.ts:330, 403-413` | Intended safeguard (owner D4); keep it, document it |
| The VeriCert lot number stays editable on a released lot; the gate runs only at release; the alert compensates | Consistent with the gate SQL (release transition only, `lot-release-certificate.mjs:41`). Inventory edit path not re-traced. | — | Tied to decision C |

---

## 35. Outstanding owner decisions (register)

These are **not** reopened: inventory independence, owner publication authority, shared chronological selection,
same-lot correction behavior, historical access across all three surfaces, and temporary historical PDP viewing. The
first six items exist only because live code conflicts with those established requirements.

| ID | Decision (one question) | Affects |
|---|---|---|
| **A** | Keep the live order-detail and account-history certificate links as an approved read-only cross-reference, or remove them? | Section 3.1 |
| **B** | Make the PDP default certificate follow the shared chronology (removing the live FIFO "You'll receive lot X"): yes or no? | Phase 3 |
| **C** | Keep the Phase 5 release gate and released-lot alerts as an inventory-side control (amending §§6.1 and 17), or remove them under a separate inventory authorization and migration? If removed, keep the reconciliation-lot rule? | Separate |
| **D** | The live "Published certificate" list indicator: make it stock-independent, remove it, or keep it as an exception? | Phase 2 |
| **E** | Remove the inventory-based findings and controls from the Certificates editor? | Phase 1 |
| **F** | Reword the publication-time quality alert from an inventory instruction to a certificate-only failed-finding warning? | Phase 1 |
| F2 | After B: the PDP purity badge and spec row show the current chronological lot's printed purity, or are removed in favour of the digital snapshot? | Phase 3 |
| OD-01 | Administrative operation labels: "New Lot / Replace Existing COA / Add Historical Lot / Add Genuine Retest"? | Phase 1 |
| OD-02 | Legacy ordering: accept the existing `coa_lots` backfill dates as final? | Phase 1 |
| OD-03 | Delayed drafts and a lot number typed after upload: order by first entry of the lot number (current behavior)? | Phase 1 |
| OD-04 | Effective historical-date control: lot-level date with preview, replacing the "Historical lot (sold out / disposed)" checkbox? | Phase 1 |
| OD-05 | Which date the 12-month window measures (lot ordering date, newest test date or issue date)? | Phase 1 / 2 |
| OD-06 | Window: rolling 365 days or calendar months, and in which time zone? | Phase 1 / 2 |
| OD-07 | Withdrawn primary: the next published lot becomes primary automatically (current behavior)? | Phase 1 |
| OD-08 | The primary report within a multi-report lot: newest test, or newest passing with the failure warning shown? | Phase 1 / 3 |
| OD-09 | Correction lineage: should customers see a "corrected report" marker, or only the replacement? | Phase 2 / 3 |
| OD-10 | Failed-retest public warning wording? | Phase 2 / 3 |
| OD-11 | Cap and crimp input: the controlled color list, "Other" text, swatches, and "Not recorded" vs omitted? | Phase 1 / 2 / 3 |
| OD-12 | Keep CHECK LINK as an optional diagnostic, or remove the remaining server-side Vanguard fetch? | Phase 1 |
| OD-13 | When a laboratory's host list changes: warn and keep published links, or hide them (current)? | Phase 1 |
| OD-14 | Final action wording: "VIEW VERICERT COA" / "VERIFY AT VANGUARD" (proposed) vs the live "Verify VeriCert COA" / "Verify with {lab}"? | Phase 2 |
| OD-15 | PDP history: refresh and back behavior, a shareable URL or not, re-validation on selection? | Phase 3 |
| OD-16 | Confirm VeriCert lot numbers are globally unique across products and strengths (the current schema assumes so)? | Phase 1 |
| OD-17 | Certificate links in order emails: leave them out (consistent with §32)? | — |
| OD-18 | The unsent "COA postings" email preference: hide it, or schedule a separate project? | — |
| OD-19 | Final digital laboratory-result headline fields and labels; optional expandable details? | Phase 3 |
| OD-20 | `date_order` and `future_*` dates: keep as hard errors or make them advisory? `not_reviewed` and the separate approve step: keep? | Phase 1 |
| OD-21 | Desktop and mobile presentation of the PDP section (placement under the vial image vs the current position after the purchase panel)? | Phase 3 |

---

## 36. Historical evidence limitations and areas not verifiable

**Not found in the repository** (searched for "STEP 21.3", "STEP 17.9" and `image(20261109`):

- the STEP 21.3 and 17.9 specifications;
- the scientific-references proposal;
- the November 10 assignment;
- all E01–E19 screenshots;
- the Southern Aminos screenshots.

None of these were reconstructed. Their absence doesn't affect the code findings.

**Not verified in this assessment** (read-only, no application run, no production access):

- any visual rendering;
- the live production schema and data (the counts in Section 0 are [REPORTED]);
- the 2FA chain;
- the AI extraction quality;
- email templates;
- whether the three uncommitted Package 1 test edits are complete.

**No test, script, server or browser was executed.**

---

## 37. Final working-tree status and confirmation of no unauthorized actions

Working tree after writing this report:

```
 M scripts/stage3-tests/t-refinements-app.mjs
 M scripts/stage3-tests/t-refinements-mig.mjs
 M scripts/stage3-tests/t-refinements-ui.mjs
?? VeriCert_Group_2_Audit_Report.txt
?? VERICERT_CERTIFICATE_ARCHITECTURE_READ_ONLY_ASSESSMENT.md
```

**Confirmed:**

- The only change is this new report file.
- The four pre-existing changes are untouched.
- No application code, test, configuration, schema or migration was modified, created or executed.
- No database (local or production) was accessed.
- No certificate was uploaded, approved or published.
- No inventory or order data was touched.
- No external website was contacted.
- Nothing was committed, pushed or deployed.
- Phase 1 has not been started.

**STOP.**
