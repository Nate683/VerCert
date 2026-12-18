# Phase 1 — Owner acceptance checklists, Test Certificates A and B

Status: **NOT PERFORMED.** These checks are for the owner to carry out in the Executive Office, AFTER separately
authorized deployment, with the two original laboratory PDFs the owner already holds. They were prepared from the values
given in the owner's assignment. Locally they were exercised only against **representative fixtures**, which were built
from those values and are not the laboratory's PDFs. Matching the original PDFs is **deferred exact-PDF verification**.

Rules for both certificates:

- Upload each one as a **private test record**: in Upload, tick "Synthetic test record — flagged as test data, can be
  previewed, never published". The record then carries the **TEST DATA** chip, and the server refuses to publish it.
  Neither record may ever be approved, published, or linked to inventory. Do not use "Publish" on either at any point.
- Prerequisite: the Vanguard laboratory's **date order is MDY** (`rem3/proc-vanguard-date-order.md`). Without it,
  "4/11/2026" and "9/25/2026" are refused as ambiguous, which is safe but leaves the dates empty.
- Record what you **see**, not what you expect. A row passes only when the screen matches the value in the "Expected" column exactly.
- If AI extraction is enabled, the panel heading reads "Extraction (ai, model)". Otherwise it reads "Extraction (rules)".
  Either is acceptable, and the expected values are the same.
- Nothing on this list needs a document, attachment or information you do not already have.

Columns: **#**, **Where** (what to look at), **Expected**, **Observed**, **✓/✗**.

---

## Certificate A — Vanguard, KPV 10 mg (report V260211-4 016)

| # | Where | Expected | Observed | ✓/✗ |
|---|---|---|---|---|
| A1 | Upload result | Record created with the **TEST DATA** chip, **Needs review**, **Pending**, **Hidden** | | |
| A2 | Lot number | `LS-KPV102.V.2026`, complete, nothing cut off | | |
| A3 | Laboratory report number | `V260211-4 016` (the space is kept) | | |
| A4 | Date Issued | **April 11, 2026** | | |
| A5 | Date Tested | Empty, and listed as not printed. Nothing is filled in. | | |
| A6 | Appearance | Empty. No appearance result is invented. | | |
| A7 | Purity measurements | **Three** measurements, each `>99.80%`, with page and source passage | | |
| A8 | Quantity measurements | **Three**: `11.05 mg`, `11.32 mg`, `11.17 mg`, not averaged into one | | |
| A9 | Quantity criterion | Each vial **meets** the minimum (≥ 100% of 10 mg). No maximum is applied, and nothing fails for being above 100%. | | |
| A10 | Heavy metals | Arsenic, Cadmium, Lead: **ND**, LOQ **0.01 ppm**. Mercury: **ND**, LOQ **0.005 ppm**. ND is shown as ND, never as 0. | | |
| A11 | Bacterial endotoxins | Result `Pass – <5.00 EU/mg` **with its footnote kept** (the footnote text as printed on the PDF) | | |
| A12 | Bioburden | Labeled as **Bioburden (USP <61>)**, result `Pass – No Growth Detected`. It must **not** be called sterility. | | |
| A13 | Findings list | Only findings the PDF prints. No sterility, TFA, residual solvents, fentanyl or identity finding is invented. | | |
| A14 | Verification link | The printed link is recorded and shown as **not confirmed**. Do not confirm it as part of this check. | | |
| A15 | April PDF vs February portal | The difference between the PDF's April date and the portal's February entry is **not** resolved or confirmed automatically. Both stay as they are, for a human decision. | | |
| A16 | Lab results vs internal criteria | The laboratory's printed results and statuses are shown separately from VeriCert's internal criteria, and no lab status is rewritten. | | |
| A17 | Safeguards | Approve and Publish are not used. The record stays **Hidden**, and the public Verify page does not find it. | | |

Fixture limitation (disclosed): the local fixture's heavy-metal LOQs and the endotoxin footnote wording are
**assumptions**, because the assignment did not give them for A. A10 and A11 must be read against the original PDF.

## Certificate B — Vanguard, CJC-1295 no DAC / Ipamorelin 20 mg (report V260902-51 002)

| # | Where | Expected | Observed | ✓/✗ |
|---|---|---|---|---|
| B1 | Upload result | Record created with the **TEST DATA** chip, **Needs review**, **Pending**, **Hidden** | | |
| B2 | Lot number | `Blue Cap`, exactly as printed. **No cap color is inferred** from it (Lot colors stay empty unless you set them). | | |
| B3 | Laboratory report number | `V260902-51 002` | | |
| B4 | Date Issued | **September 25, 2026** | | |
| B5 | Date Tested / Appearance | Both empty. Nothing is invented. | | |
| B6 | Identity | `Pass – Matches Ref. Standard` | | |
| B7 | Purity | `>99.50%`, shown as the **combined** blend purity, **with the printed footnote** kept | | |
| B8 | Quantity measurements | CJC-1295 no DAC **11.98 mg**, Ipamorelin **18.79 mg**, each tied to its component | | |
| B9 | Calculated total | **30.77 mg**, labeled as calculated, not as printed | | |
| B10 | Ratio | **No documented ratio** is shown or derived | | |
| B11 | Strength conflict | With the catalog strength **5mg / 5mg**, the printed **20 mg** is shown as a conflict. There is **no bypass**. Extraction and review stay available, and **Approve and Publish stay blocked.** | | |
| B12 | Conflict handling | Do not "correct" the strength to make the conflict go away. The PDF really prints 20 mg, so the server refuses any correction that the PDF does not print. | | |
| B13 | Heavy metals | As for A10 | | |
| B14 | Bacterial endotoxins | `<5.00 EU/mg` | | |
| B15 | Sterility | Labeled as **Sterility (USP <71>)**, result `No Growth Detected` | | |
| B16 | TFA | `ND – <0.10%` | | |
| B17 | Residual solvents | **16** analytes, all **ND**, LOQ in ppm: Acetone 3.7 · Benzene 0.02 · Butanes 3.7 · Chloroform 0.02 · Cyclohexane 2.9 · Dichloromethane 0.45 · Ethanol 3.7 · Ethyl Acetate 3.7 · Heptane 3.7 · Hexanes 0.21 · Isopropanol 3.7 · Methanol 2.2 · Pentanes 3.7 · Propane 3.7 · Toluene 0.66 · Total Xylenes 1.6. Long names are shown in full, and LOQ is labeled as a detection limit, not an acceptance limit. | | |
| B18 | No invented statuses | No "Pass" is added where the PDF prints only "ND" or a value. **No fentanyl and no bioburden finding.** | | |
| B19 | Multi-page | Findings from pages 2 and 3 carry their page numbers. The residual-solvent table is complete. | | |
| B20 | Safeguards | As for A17 | | |

Fixture limitations (disclosed):

- The local B fixture has **no purity footnote**, so B7's footnote is unverified locally.
- The fixture prints "USP 71". The original prints "USP <71>".
- The layout, address and run identifiers are assumptions, not Vanguard's layout.

## After the checks

- Leave both records **hidden** and **unpublished**. Either delete them (Delete → reason "acceptance test record") or keep
  them as test records. Never approve them.
- Report each ✗ with its row number and what was observed. Phase 1 is not closed until both checklists have passed.
