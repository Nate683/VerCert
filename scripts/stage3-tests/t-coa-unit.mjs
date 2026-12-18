// LOCAL ONLY — Certificates Phase 1: direct unit tests of the pure certificate libraries (no database, no network, no
// app server). Imports the real TypeScript modules through ts-hooks.mjs (Node's built-in type stripping).
//   node --import ./ts-hooks.mjs t-coa-unit.mjs
// Groups: chronology + window · Central Time · colors · validate (gates, identity, dates, inventory independence) ·
// criteria · verification URL · extraction (gate, context, rules, mocked AI, structured findings) · search grouping +
// window + exact lot · report view (warnings, findings, revision).
import { FULL, LINES, FAILED, AI_TRAPS } from "./coa-fixtures.mjs";

const chrono = await import("@/lib/coa/chronology");
const ct = await import("@/lib/coa/central-time");
const colors = await import("@/lib/coa/colors");
const v = await import("@/lib/coa/validate");
const crit = await import("@/lib/coa/criteria");
const vurl = await import("@/lib/coa/verification-url");
const ex = await import("@/lib/coa/extract");
const search = await import("@/lib/coa/search");
const rv = await import("@/lib/coa/report-view");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log(`PASS  [UNIT] ${name}${detail ? `  — ${detail}` : ""}`); }
  else { fail++; console.log(`FAIL  [UNIT] ${name}${detail ? `  — ${detail}` : ""}`); }
};
const J = (x) => JSON.stringify(x);

// ---------------------------------------------------------------- helpers
const lot = (n, first, extra = {}) => ({
  id: `lot-${n}`, lotKey: n.toUpperCase(), lotNumber: n, productSlug: "kpv", sizeLabel: "10mg", firstUploadedAt: first, chronologySource: "upload",
  needsReview: false, reviewNote: null, strengthId: "S10", effectiveOrderingAt: null, effectiveReason: null, effectiveSetBy: null, effectiveSetAt: null,
  capColor: null, capSwatch: null, crimpColor: null, crimpSwatch: null, metadataUpdatedAt: null, metadataUpdatedBy: null, ...extra,
});
const rep = (id, lotNumber, testedOn, extra = {}) => ({ id, lotNumber, testedOn, issuedOn: testedOn, labReportId: `R-${id}`, createdAt: "2026-01-01T00:00:00Z", ...extra });
const baseRecord = (extra = {}) => ({
  id: "rec-1", lotNumber: "VC-1", productSlug: "kpv", compoundName: "KPV", sizeLabel: "10mg", strengthId: "S10", sku: "KPV-10MG", inventoryLot: null,
  laboratoryId: "lab-1", laboratoryName: "Northbrook", labReportId: "NAS-1", testedOn: "2026-10-03", issuedOn: "2026-10-06",
  purityResult: "99.62%", purityPercent: 99.62, quantityResult: "10.84 mg", quantityMg: 10.84, appearance: null, testResults: [],
  fileId: "file-1", fileSha: "a".repeat(64), verificationUrl: "https://verify.northbrook-lab.test/verify/8f14e45f-ceea-467a-9c3c-1a2b3c4d5e6f",
  verificationStatus: "none", verificationNote: null, verificationCheckedAt: null, extraction: null, reviewStatus: "reviewed", approvalStatus: "pending",
  rejectionReason: null, publicVisibility: "hidden", inventoryStatus: "auto", historical: false, dispositionOn: null, isTest: false,
  createdAt: "2026-10-07T00:00:00Z", createdBy: "a", updatedAt: "2026-10-07T00:00:00Z", updatedBy: "a", approvedAt: null, approvedBy: null,
  publishedAt: null, publishedBy: null,
  linkConfirmedUrl: "https://verify.northbrook-lab.test/verify/8f14e45f-ceea-467a-9c3c-1a2b3c4d5e6f", linkConfirmedBy: "a", linkConfirmedAt: "2026-10-07T01:00:00Z",
  linkConfirmedReportId: "NAS-1", linkConfirmedFileSha: "a".repeat(64), linkConfirmedLaboratoryId: "lab-1", warningsAcknowledged: [], warningsAcknowledgedBy: null, warningsAcknowledgedAt: null,
  deletedAt: null, deletedBy: null, manualFields: [], verificationDisabledAt: null, verificationDisabledBy: null, verificationDisabledReason: null,
  entryKind: "new_lot", identityResolutions: [], ...extra,
});
const PRODUCT = { slug: "kpv", name: "KPV", alternateNames: [], strengths: [{ id: "S10", label: "10mg", active: true }, { id: "S20", label: "20mg", active: true }], active: true };
const LABS = [{ id: "lab-1", name: "Northbrook", verificationHosts: ["verify.northbrook-lab.test"], accreditationNote: null }];
const CRITERIA = [{ productSlug: "*", applies: true, minPurityPercent: 99.0, quantityMinPercent: 100, quantityMaxPercent: 120, requiredTests: [] }];
const ctx = (extra = {}) => ({ product: PRODUCT, criteria: CRITERIA, labs: LABS, others: [], lots: [lot("VC-1", "2026-10-07T00:00:00Z")], today: "2026-11-30", ...extra });
const errs = (r, c = ctx()) => v.validateRecord(r, c).issues.filter((i) => i.level === "error").map((i) => i.code);
const advs = (r, c = ctx()) => v.validateRecord(r, c).issues.filter((i) => i.level === "advisory").map((i) => i.code);

// ================================================================ 1. Chronology
{
  const lots = Array.from({ length: 12 }, (_, i) => lot(`LOT-${String(i + 1).padStart(3, "0")}`, `2026-${String(i + 1).padStart(2, "0")}-01T12:00:00Z`));
  const reports = lots.map((l, i) => rep(`r${i + 1}`, l.lotNumber, `2026-${String(i + 1).padStart(2, "0")}-02`));
  let g = chrono.groupLots(reports, lots);
  check("12 lots: LOT-012 is current", g.current?.lotNumber === "LOT-012");
  check("12 lots: historical LOT-011 … LOT-001, newest first", g.historical.map((x) => x.lotNumber).join(",") === lots.slice(0, 11).reverse().map((l) => l.lotNumber).join(","));
  const l13 = lot("LOT-013", "2026-12-15T12:00:00Z");
  g = chrono.groupLots([...reports, rep("r13", "LOT-013", "2026-12-02")], [...lots, l13]);
  check("a published 13th lot becomes current; LOT-012 becomes the first historical", g.current?.lotNumber === "LOT-013" && g.historical[0].lotNumber === "LOT-012" && g.historical.length === 12);
  // Drafts never displace: the caller passes published reports only — a lot with no published report doesn't exist here.
  g = chrono.groupLots(reports, [...lots, l13]);
  check("a lot recorded but with no published report (a draft) never becomes current", g.current?.lotNumber === "LOT-012");
  // Delayed draft: LOT-A first entered before LOT-B, published after it → stays below LOT-B.
  const A = lot("LOT-A", "2026-03-01T00:00:00Z"), B = lot("LOT-B", "2026-04-01T00:00:00Z");
  g = chrono.groupLots([rep("b", "LOT-B", "2026-04-02"), rep("a", "LOT-A", "2026-03-02", { createdAt: "2026-05-01T00:00:00Z" })], [A, B]);
  check("delayed draft: an earlier-entered lot published later stays historical", g.current?.lotNumber === "LOT-B" && g.historical[0].lotNumber === "LOT-A");
  // Retests and corrections never move a lot: a NEW retest date on LOT-001 doesn't promote it.
  g = chrono.groupLots([...reports, rep("r1b", "LOT-001", "2026-11-28")], lots);
  check("a recent retest of a historical lot never promotes it", g.current?.lotNumber === "LOT-012" && g.historical.at(-1).lotNumber === "LOT-001" && g.historical.at(-1).reports.length === 2);
  check("within a lot the newest testing is the default (first) report", g.historical.at(-1).reports[0].id === "r1b" && g.historical.at(-1).reports[0].testing === "retest" && g.historical.at(-1).reports[1].testing === "original");
  // Equal dates: deterministic by lot number.
  const X = lot("LOT-X", "2026-06-01T00:00:00Z"), Y = lot("LOT-Y", "2026-06-01T00:00:00Z");
  const g1 = chrono.groupLots([rep("x", "LOT-X", null), rep("y", "LOT-Y", null)], [X, Y]);
  const g2 = chrono.groupLots([rep("y", "LOT-Y", null), rep("x", "LOT-X", null)], [Y, X]);
  check("equal ordering dates: deterministic (lot number), whatever the input order", g1.current.lotNumber === g2.current.lotNumber && g1.current.lotNumber === "LOT-X");
  // Missing test dates within a lot: deterministic fallback, no invented date.
  const o = chrono.orderReports([rep("b", "L", null, { issuedOn: null, labReportId: "R2" }), rep("a", "L", null, { issuedOn: null, labReportId: "R1" })]);
  check("missing test dates: deterministic report order, no retest label invented", o.map((r) => r.id).join() === "a,b" && o.every((r) => r.testing === null));
  // Late historical entry: effective date places it, first entry stays truthful.
  const H = lot("LOT-H", "2026-11-20T00:00:00Z", { effectiveOrderingAt: "2026-02-15T06:00:00.000Z" });
  g = chrono.groupLots([...reports, rep("h", "LOT-H", "2026-02-10")], [...lots, H]);
  const allH = [g.current, ...g.historical];
  const hIdx = allH.findIndex((x) => x.lotNumber === "LOT-H");
  check("historical entry uploaded today sorts by its effective date (between LOT-003 and LOT-002), not as current", g.current.lotNumber === "LOT-012" && allH[hIdx - 1]?.lotNumber === "LOT-003" && allH[hIdx + 1]?.lotNumber === "LOT-002", allH.map((x) => x.lotNumber).join(","));
  check("historical entry keeps its truthful first-entry time beside the effective ordering date", [g.current, ...g.historical][hIdx].firstUploadedAt === "2026-11-20T00:00:00Z" && [g.current, ...g.historical][hIdx].orderingAt === "2026-02-15T06:00:00.000Z");
  // Strengths are independent: chronology works per call (per strength) — another strength's lots never mix in.
  check("only one published lot: it is current, nothing invented", chrono.groupLots([rep("s", "LOT-001", "2026-01-02")], lots).historical.length === 0);
}

// ================================================================ 2. Window + Central Time
{
  check("Central date of 2026-12-03 03:00Z is 2026-12-02 (CST, UTC-6)", ct.centralDate(new Date("2026-12-03T03:00:00Z")) === "2026-12-02");
  check("Central midnight in winter is 06:00Z", ct.centralMidnightIso("2026-01-15") === "2026-01-15T06:00:00.000Z");
  check("Central midnight in summer is 05:00Z (CDT)", ct.centralMidnightIso("2026-07-15") === "2026-07-15T05:00:00.000Z");
  check("window start: 12 calendar months before today's Central date, at Central midnight", ct.windowStartIso(new Date("2026-12-03T18:00:00Z")) === "2025-12-03T06:00:00.000Z");
  check("window start uses the Central date late in the UTC day (2026-12-04 02:00Z is still Dec 3 Central)", ct.windowStartIso(new Date("2026-12-04T02:00:00Z")) === "2025-12-03T06:00:00.000Z");
  check("window start on 29 Feb 2028 clamps to 28 Feb 2027", ct.windowStartIso(new Date("2028-02-29T18:00:00Z")) === "2027-02-28T06:00:00.000Z");
  const ws = "2025-12-03T06:00:00.000Z";
  const groups = [{ orderingAt: "2025-12-03T06:00:00.000Z" }, { orderingAt: "2025-12-03T05:59:59.999Z" }, { orderingAt: "2026-06-01T00:00:00Z" }];
  const w = chrono.applyWindow(groups, ws);
  check("window boundary: exactly at the cutoff is inside; one ms earlier is outside", w.inWindow.length === 2 && w.older.length === 1 && w.older[0].orderingAt === "2025-12-03T05:59:59.999Z");
  const many = Array.from({ length: 25 }, (_, i) => ({ orderingAt: `2026-0${(i % 9) + 1}-1${i % 10}T00:00:00Z` }));
  check("25 historical lots inside the window: all kept (no count limit)", chrono.applyWindow(many, ws).inWindow.length === 25);
}

// ================================================================ 3. Colors
{
  check("preset color takes its own swatch (client swatch ignored)", J(colors.normalizeColor({ name: "red", swatch: "#000000" })) === J({ ok: true, color: { name: "Red", swatch: "#c62828" } }));
  check("custom color needs a valid #rrggbb swatch", !colors.normalizeColor({ name: "Seafoam", swatch: "green" }).ok && colors.normalizeColor({ name: "Seafoam", swatch: "#8FD9C0" }).color?.swatch === "#8fd9c0");
  check("custom color refuses CSS/HTML injection in the swatch", !colors.normalizeColor({ name: "Evil", swatch: "red;background:url(x)" }).ok && !colors.normalizeColor({ name: "Evil", swatch: "#fff\"><script>" }).ok);
  check("custom color refuses markup in the name", !colors.normalizeColor({ name: "<b>Red</b>", swatch: "#ff0000" }).ok);
  check("empty / null color = not recorded (never a default)", colors.normalizeColor(null).color === null && colors.normalizeColor({ name: "" }).color === null);
  check("stored color with an unusable swatch reads as not recorded", colors.storedColor("Seafoam", "javascript:1") === null && colors.storedColor(null, null) === null);
}

// ================================================================ 4. Validate
{
  const ok = baseRecord();
  check("a complete reviewed record with a confirmed link has no hard requirement open", errs(ok).length === 0, J(errs(ok)));
  for (const [field, code] of [["fileId", "missing_fileId"], ["verificationUrl", "missing_verificationUrl"], ["lotNumber", "missing_lotNumber"], ["labReportId", "missing_labReportId"], ["laboratoryId", "missing_laboratoryId"], ["productSlug", "missing_productSlug"]]) {
    check(`missing ${field} blocks publication (${code})`, errs(baseRecord({ [field]: null })).includes(code));
  }
  check("missing permanent strength blocks publication", errs(baseRecord({ strengthId: null, sizeLabel: null })).includes("missing_strength"));
  check("a label without a permanent strength is unresolved (re-select it)", errs(baseRecord({ strengthId: null })).includes("unresolved_strength"));
  check("STRENGTH RENAME: a record linked by id stays valid when its label changed (no unknown_size)", errs(baseRecord({ sizeLabel: "10 mg (old name)" })).length === 0);
  check("a strength id of another product blocks publication", errs(baseRecord({ strengthId: "OTHER" })).includes("strength_product_mismatch"));
  check("not reviewed blocks publication", errs(baseRecord({ reviewStatus: "needs_review" })).includes("not_reviewed"));
  check("synthetic record can never be published", errs(baseRecord({ isTest: true })).includes("test_record"));
  check("unconfirmed link blocks publication", errs(baseRecord({ linkConfirmedAt: null })).includes("link_not_confirmed"));
  check("A NEW PDF requires a new confirmation even with the same URL and report", errs(baseRecord({ fileSha: "b".repeat(64) })).includes("link_not_confirmed"));
  check("a changed report number requires a new confirmation", errs(baseRecord({ labReportId: "NAS-2" })).includes("link_not_confirmed"));
  check("a changed URL requires a new confirmation", errs(baseRecord({ verificationUrl: "https://verify.northbrook-lab.test/verify/00000000-0000-4000-8000-000000000000" })).includes("link_not_confirmed"));
  check("a confirmation made before PDF binding (no sha) needs re-confirmation for publication", errs(baseRecord({ linkConfirmedFileSha: null })).includes("link_not_confirmed"));
  check("public display tolerates a legacy confirmation without a PDF hash (link + report match)", v.linkConfirmed(baseRecord({ linkConfirmedFileSha: null })) === true);
  // Section 15.4: the confirmation is bound to the laboratory RECORD. Two laboratories sharing an approved host.
  const SHARED = [...LABS, { id: "lab-2", name: "Westbrook", verificationHosts: ["verify.northbrook-lab.test"], accreditationNote: null }];
  const errsShared = (r) => v.validateRecord(r, ctx({ labs: SHARED })).issues.filter((i) => i.level === "error").map((i) => i.code);
  check("lab binding: confirmed under lab-1, record now under lab-2 (shared host) → not confirmed; publication blocked", v.linkConfirmed(baseRecord({ laboratoryId: "lab-2" }), { requireFile: true }) === false && errsShared(baseRecord({ laboratoryId: "lab-2" })).includes("link_not_confirmed"));
  check("lab binding: the shared host itself is valid for lab-2 (only the binding fails, not the address rule)", !errsShared(baseRecord({ laboratoryId: "lab-2" })).includes("verification_link_address"));
  check("lab binding: re-confirmed under lab-2 → confirmed", v.linkConfirmed(baseRecord({ laboratoryId: "lab-2", linkConfirmedLaboratoryId: "lab-2" }), { requireFile: true }) === true && !errsShared(baseRecord({ laboratoryId: "lab-2", linkConfirmedLaboratoryId: "lab-2" })).includes("link_not_confirmed"));
  check("lab binding: a confirmation without a recorded laboratory can't approve or publish", v.linkConfirmed(baseRecord({ linkConfirmedLaboratoryId: null }), { requireFile: true }) === false);
  check("lab binding: public display of a legacy confirmation (no laboratory recorded) is unchanged", v.linkConfirmed(baseRecord({ linkConfirmedLaboratoryId: null, linkConfirmedFileSha: null })) === true);
  check("lab binding: public display drops a link confirmed under a different laboratory", v.linkConfirmed(baseRecord({ laboratoryId: "lab-2" })) === false);
  check("unsafe URL (http) blocks publication", errs(baseRecord({ verificationUrl: "http://verify.northbrook-lab.test/verify/x" })).includes("verification_link_address"));
  check("host not recorded for the laboratory blocks publication", errs(baseRecord({ verificationUrl: "https://evil.test/verify/x", linkConfirmedUrl: "https://evil.test/verify/x" })).includes("verification_link_address"));
  check("a link disabled for security blocks (re)publication", errs(baseRecord({ verificationDisabledAt: "2026-11-01T00:00:00Z", verificationDisabledReason: "domain compromised" })).includes("verification_disabled"));
  // Dates (decision 14).
  check("test date after issue date is ADVISORY, not a veto", advs(baseRecord({ testedOn: "2026-10-09" })).includes("date_order") && !errs(baseRecord({ testedOn: "2026-10-09" })).includes("date_order"));
  check("a future date is ADVISORY (Central today)", advs(baseRecord({ issuedOn: "2026-12-05", testedOn: "2026-12-04" })).includes("future_issuedOn") && errs(baseRecord({ issuedOn: "2026-12-05", testedOn: "2026-12-04" })).length === 0);
  check("an invalid structured date is still rejected", errs(baseRecord({ testedOn: "2026-02-30" })).includes("bad_testedOn"));
  // Scientific findings: advisory.
  const failedTest = baseRecord({ testResults: [{ key: "endotoxins", name: "Bacterial endotoxins", method: null, result: "12 EU/mg", status: "failed" }] });
  check("a laboratory-reported failure is advisory (owner may publish after acknowledgment)", advs(failedTest).includes("test_failed_endotoxins") && errs(failedTest).length === 0);
  const low = baseRecord({ purityResult: "97.1%", purityPercent: 97.1 });
  check("purity outside VeriCert criteria is advisory and labelled as VeriCert's criteria, not a laboratory status", v.validateRecord(low, ctx()).issues.some((i) => i.code === "oos_purity" && /VeriCert acceptance criteria/.test(i.message)));
  const missing = baseRecord({ purityResult: null, purityPercent: null });
  // Phase 1 Remediation (Section 14): a result that is merely not located is "requires review" with "not located" wording —
  // "not performed" is now reserved for the laboratory's own printed statement (asserted in t-coa-rem-unit.mjs).
  // Still never a pass. Was: status === "not_performed".
  { const c = v.validateRecord(missing, ctx()).checks.find((c) => c.key === "purity");
    check("a missing result is never a pass — it is 'requires review', not located (Remediation: never 'not performed' unless printed)", c?.status === "requires_review" && /not located/.test(c?.detail ?? ""), J(c)); }
  const ack = v.validateRecord(failedTest, ctx()).issues.filter((i) => i.level === "advisory");
  check("acknowledgment clears the advisory gate without changing the finding", v.unacknowledged(ack, ack.map((i) => ({ code: i.code, message: i.message }))).length === 0 && failedTest.testResults[0].status === "failed");
  check("a materially changed finding needs a NEW acknowledgment", v.unacknowledged(advs(baseRecord({ testResults: [{ key: "endotoxins", name: "Bacterial endotoxins", method: null, result: "15 EU/mg", status: "failed" }] })).map((c) => ({ level: "advisory", code: c, message: "x" })), ack).length > 0);
  check("failed findings are reported apart: laboratory vs VeriCert criteria", J(v.failedFindings(v.validateRecord(baseRecord({ purityResult: "97.1%", purityPercent: 97.1, testResults: failedTest.testResults }), ctx()).issues).laboratory.length) === "1");
  // Inventory independence: the validator receives no stock and raises no inventory finding.
  const codes = v.validateRecord(baseRecord(), ctx()).issues.map((i) => i.code);
  check("no inventory finding exists any more (lot_not_in_catalog / inventory_lot_mismatch / availability_mismatch)", !codes.some((c) => /lot_not_in_catalog|inventory_lot_mismatch|availability_mismatch/.test(c)));
  // Identity (decision 17).
  const printed = (found) => baseRecord({ extraction: { method: "rules", model: null, at: "", pageCount: 1, hasTextLayer: true, found, missing: [], rejected: [], notes: [] } });
  check("printed compound differing from the product is a hard identity conflict", errs(printed({ compoundName: { value: "TB-500", source: "Sample: TB-500" } })).includes("identity_compound"));
  check("printed strength differing from the strength is a hard identity conflict", errs(printed({ strength: { value: "20 mg", source: "Label Claim: 20 mg" } })).includes("identity_strength"));
  check("printed lot differing from the VeriCert lot is a hard identity conflict", errs(printed({ lotNumber: { value: "MFG-1", source: "Lot: MFG-1" } })).includes("identity_lot"));
  const res = (code, message) => ({ code, message, resolution: "documented_association", note: "supplier lot", by: "a", at: "" });
  const lotConflict = printed({ lotNumber: { value: "MFG-1", source: "Lot: MFG-1" } });
  const msg = v.validateRecord(lotConflict, ctx()).issues.find((i) => i.code === "identity_lot").message;
  check("a documented association resolves exactly that identity finding (recorded, not acknowledged)", !errs({ ...lotConflict, identityResolutions: [res("identity_lot", msg)] }).includes("identity_lot"));
  check("a resolution for different wording does not clear a changed finding", errs({ ...lotConflict, identityResolutions: [res("identity_lot", "other text")] }).includes("identity_lot"));
  check("an acknowledgment can't clear an identity conflict (it isn't advisory)", v.unacknowledged(v.validateRecord(lotConflict, ctx()).issues, [{ code: "identity_lot", message: msg }]).every((i) => i.code !== "identity_lot") && errs(lotConflict).includes("identity_lot"));
  // Global lot uniqueness (decision 10).
  const other = { ...baseRecord({ id: "rec-0", labReportId: "NAS-0", strengthId: "S20", sizeLabel: "20mg", createdAt: "2026-10-01T00:00:00Z" }) };
  check("the same VeriCert lot under another strength is a hard conflict", errs(baseRecord({ entryKind: "retest" }), ctx({ others: [other] })).includes("lot_identity_conflict"));
  const sameStrength = { ...other, strengthId: "S10", sizeLabel: "10mg" };
  check("a genuine retest (same lot, same strength, other report) is allowed", !errs(baseRecord({ entryKind: "retest" }), ctx({ others: [sameStrength] })).some((c) => /lot_identity_conflict|duplicate|retest_without_lot/.test(c)));
  check("same lot + same report number is a duplicate", errs(baseRecord(), ctx({ others: [{ ...sameStrength, labReportId: "NAS-1" }] })).includes("duplicate"));
  check("New Lot on a lot already entered is refused (use Add Retest / Replace)", errs(baseRecord({ entryKind: "new_lot" }), ctx({ others: [sameStrength] })).includes("lot_already_entered"));
  check("a retest without an existing lot is refused", errs(baseRecord({ entryKind: "retest" })).includes("retest_without_lot"));
  check("a lot first entered for another strength can't take this one", errs(baseRecord(), ctx({ lots: [lot("VC-1", "2026-10-07T00:00:00Z", { strengthId: "S20" })] })).includes("lot_identity_conflict"));
  // Historical entry (decision 7 / §19).
  const hist = baseRecord({ entryKind: "historical_lot", lotNumber: "VC-H" });
  check("a historical lot without its effective date is refused", errs(hist, ctx({ lots: [lot("VC-H", "2026-11-29T00:00:00Z")] })).includes("historical_date_missing"));
  const pubNewer = { ...baseRecord({ id: "rec-9", lotNumber: "VC-9", labReportId: "N9", publishedAt: "2026-06-01T00:00:00Z", publicVisibility: "public", approvalStatus: "approved", createdAt: "2026-06-01T00:00:00Z" }) };
  const lotsH = [lot("VC-9", "2026-06-01T00:00:00Z"), lot("VC-H", "2026-11-29T00:00:00Z", { effectiveOrderingAt: "2026-07-01T05:00:00.000Z" })];
  check("a historical date that would make it CURRENT ahead of a newer published lot is refused", errs(hist, ctx({ others: [pubNewer], lots: lotsH })).includes("historical_would_be_current"));
  lotsH[1].effectiveOrderingAt = "2026-03-01T06:00:00.000Z";
  check("a historical date below the newest published lot is accepted", !errs(hist, ctx({ others: [pubNewer], lots: lotsH })).includes("historical_would_be_current"));
  check("only one lot for the strength: a historical entry may legitimately be current (nothing invented)", !errs(hist, ctx({ lots: [lot("VC-H", "2026-11-29T00:00:00Z", { effectiveOrderingAt: "2026-03-01T06:00:00.000Z" })] })).includes("historical_would_be_current"));
}

// ================================================================ 5. Criteria + verification URL
{
  const r = baseRecord({ sizeLabel: "10 mg (renamed)", quantityMg: 10.84 });
  check("quantity criterion uses the strength's CURRENT label through its id", crit.evaluateCriteria(r, CRITERIA[0], "10mg").find((c) => c.key === "quantity")?.status === "passed");
  // Remediation (Section 14): without a measured quantity the label strength is never used in its place; the state is
  // "not located" → requires review (was: "not_performed"). Never a pass.
  { const c = crit.evaluateCriteria(baseRecord({ quantityResult: null, quantityMg: null }), CRITERIA[0], "10mg").find((c) => c.key === "quantity");
    check("measured quantity is judged against label strength — never replaced by it (no measurement: requires review, not located)", c?.status === "requires_review" && /not located/.test(c?.detail ?? "") && !/10 mg =/.test(c?.detail ?? ""), J(c)); }
  check("a range or qualifier is never turned into a figure", crit.parseResultNumber("> 99%", "%") === null && crit.parseResultNumber("99.62 %", "%") === 99.62);
  const lab = LABS[0];
  check("URL rules: https only", !vurl.checkVerificationUrl("http://verify.northbrook-lab.test/verify/x", lab, { labReportId: "R", lotNumber: "L" }).ok);
  check("URL rules: no credentials", !vurl.checkVerificationUrl("https://u:p@verify.northbrook-lab.test/verify/x", lab, { labReportId: "R", lotNumber: "L" }).ok);
  check("URL rules: no homepage", !vurl.checkVerificationUrl("https://verify.northbrook-lab.test/", lab, { labReportId: "R", lotNumber: "L" }).ok);
  check("URL rules: no search page", !vurl.checkVerificationUrl("https://verify.northbrook-lab.test/search", lab, { labReportId: "R", lotNumber: "L" }).ok);
  check("URL rules: no control characters / javascript:", !vurl.checkVerificationUrl("javascript:alert(1)", lab, { labReportId: "R", lotNumber: "L" }).ok && !vurl.checkVerificationUrl("https://verify.northbrook-lab.test/v\u0000x", lab, { labReportId: "R", lotNumber: "L" }).ok);
  check("URL rules: a record URL without the report number (Vanguard-style UUID) is acceptable", vurl.checkVerificationUrl("https://verify.northbrook-lab.test/verify/8f14e45f-ceea-467a-9c3c-1a2b3c4d5e6f", lab, { labReportId: "R", lotNumber: "L" }).ok);
}

// ================================================================ 6. Extraction
{
  const run = (fx) => ex.applyGate(fx.text, ex.proposeByRules(fx.text), "rules", null, 1, true);
  for (const fx of [FULL, LINES, FAILED]) {
    const out = run(fx);
    for (const [field, want] of Object.entries(fx.expected)) {
      const got = out.values[field] ?? null;
      check(`rules ${fx.name.split(" ")[0]}: ${field} = ${J(want)}`, got === want, `got ${J(got)}`);
    }
    for (const [key, want] of Object.entries(fx.expectedTests)) {
      const t = out.tests.find((x) => x.key === key);
      const okAll = t && Object.entries(want).every(([k, val]) => (k === "status" ? t.status : t[k]) === val);
      check(`rules ${fx.name.split(" ")[0]}: test ${key} ${J(want)}`, Boolean(okAll), J(t ?? null));
    }
  }
  const full = run(FULL);
  check("FULL: the accreditation certificate number is never the report number", !Object.values(full.values).includes("4021.07.02"));
  check("FULL: the manufacturer lot is never the VeriCert lot", full.values.lotNumber !== "MFG-88120");
  check("FULL: a specification is never the purity result", full.values.purityResult !== "≥ 98.0%");
  check("FULL: every found value keeps its source passage", Object.values(full.report.found).every((f) => f.source && FULL.text.includes(f.source)));
  const lines = run(LINES);
  check("LINES: an ambiguous date is rejected with a reason (left empty)", lines.report.rejected.some((r) => /ambiguous/.test(r.reason)));
  check("LINES: the stated quantity is NOT recorded as the measured quantity", !lines.values.quantityResult && lines.values.strength === "10 mg");
  // Mocked AI candidates through the same gate.
  const ai = ex.applyGate(AI_TRAPS.text, AI_TRAPS.proposal, "ai", "mock", 1, true);
  for (const f of AI_TRAPS.expectRejected) check(`AI candidate ${f} is refused`, ai.values[f] === undefined, ai.report.rejected.find((r) => r.field.length && r.value === AI_TRAPS.proposal.fields[f].value)?.reason ?? "no reason");
  for (const [f, want] of Object.entries(AI_TRAPS.expectAccepted)) check(`AI candidate ${f} is accepted`, ai.values[f] === want);
  check("AI test with an invented value inside a larger number (\"0 ppm\" in \"10 ppm\") is refused", !ai.tests.some((t) => t.key === "heavy_metals"));
  check("AI test with a genuine passage is accepted with limit and laboratory status", ai.tests.some((t) => t.key === "sterility" && t.limit === "Sterile" && t.reportedStatus === "Pass" && t.status === "passed"));
  // Structured findings.
  check("parseFinding: '< 0.5 EU/mg' → 0.5, EU/mg, <", J(ex.parseFinding("< 0.5 EU/mg")) === J({ numeric: 0.5, unit: "EU/mg", qualifier: "<" }));
  check("parseFinding: 'Not detected' has no number (never zero)", J(ex.parseFinding("Not detected")) === J({ numeric: null, unit: null, qualifier: "ND" }));
  check("parseFinding: a range has no number", ex.parseFinding("98.1–99.4%").numeric === null);
  check("status: 'Not detected' without a printed status requires review (never a pass)", ex.statusFromPrinted("Not detected") === "requires_review");
  check("status: blank result is 'not performed'", ex.statusFromPrinted("") === "not_performed");
  check("status: printed 'Fail' is failed", ex.statusFromPrinted("12 EU/mg", "Fail") === "failed");
  check("scanned PDF (no text layer): nothing extracted", Object.keys(ex.applyGate("", { fields: {}, tests: [] }, "none", null, 1, false).values).length === 0);
  check("boundedIn: whole token required", ex.boundedIn("Heavy Metals | ≤ 10 ppm", "0 ppm") === false && ex.boundedIn("Result: 2.1 ppm", "2.1 ppm") === true && ex.boundedIn("Lot: VC-12.A", "VC-12") === false);
}

// ================================================================ 7. Search grouping, window, exact lot
{
  const item = (id, lotNumber, strengthId, sizeLabel, extra = {}) => ({
    id, lotNumber, laboratoryName: "N", labReportId: `R-${id}`, testedOn: "2026-01-01", issuedOn: "2026-01-01", pdfUrl: `/api/verify/certificate/${id}`, verificationUrl: null,
    compoundName: "KPV", sizeLabel, sku: null, productSlug: "kpv", strengthId, aliases: [], createdAt: "2026-01-01T00:00:00Z", ...extra,
  });
  const lots = [lot("OLD-1", "2025-01-01T00:00:00Z"), lot("MID-1", "2026-06-01T00:00:00Z"), lot("NEW-1", "2026-11-01T00:00:00Z"), lot("T20-1", "2026-10-01T00:00:00Z", { strengthId: "S20" })];
  const items = [item("o", "OLD-1", "S10", "10mg"), item("m", "MID-1", "S10", "10mg"), item("n", "NEW-1", "S10", "10mg"), item("t", "T20-1", "S20", "20mg")];
  const gs = search.buildGroups(items, lots);
  check("groups by permanent strength: 10mg and 20mg stay separate", gs.length === 2 && gs.find((g) => g.sizeLabel === "20mg").current.lotNumber === "T20-1");
  check("a renamed strength (same id, different stored label) stays ONE group", search.buildGroups([item("a", "MID-1", "S10", "10mg"), item("b", "NEW-1", "S10", "10 mg")], lots).length === 1);
  const ws = "2025-12-03T06:00:00.000Z";
  const w = search.buildGroups(items.filter((i) => i.strengthId === "S10"), lots, undefined, { windowStart: ws })[0];
  check("window: the lot older than 12 months leaves ordinary browsing and is counted", w.historical.map((l) => l.lotNumber).join() === "MID-1" && w.olderLotsAvailable === 1);
  check("window: the current lot stays even when older than 12 months", search.buildGroups([item("o", "OLD-1", "S10", "10mg")], lots, undefined, { windowStart: ws })[0].current?.lotNumber === "OLD-1");
  const byName = search.searchCertificates("kpv 10mg", items, lots, [], { windowStart: ws });
  check("windowed name search: no lot older than 12 months", !J(byName.groups).includes("OLD-1"));
  const exact = search.searchCertificates("OLD-1", items, lots, [], { windowStart: ws });
  check("windowed EXACT lot search reaches the older lot, marked as matched", J(exact.groups).includes("OLD-1") && exact.exactLot && exact.groups[0].matchedLots.includes("OLD-1"));
  const byReport = search.searchCertificates("R-o", items, lots, [], { windowStart: ws });
  check("windowed report-number search doesn't bypass the window for an older lot", !J(byReport.groups.flatMap((g) => g.historical)).includes("OLD-1"));
  const none = search.searchCertificates("NOPE-999", items, lots, []);
  check("an unknown exact lot returns nothing (never substitutes a current certificate)", none.groups.length === 0 && !none.exactLot);
  const g = search.buildGroups([item("n", "NEW-1", "S10", "10mg", { warnings: [{ kind: "laboratory_failure", reportId: "n", test: "Sterility" }] }), item("n2", "NEW-1", "S10", "10mg", { testedOn: "2025-12-01" })], [{ ...lots[2], capColor: "Red", capSwatch: "#c62828" }])[0];
  check("lot carries default report = newest testing, cap color, and ALL its published warnings", g.current.defaultReportId === "n" && g.current.cap?.name === "Red" && g.current.crimp === null && g.current.warnings.length === 1);
  check("public projection carries no findings", !J(search.buildGroups([item("f", "NEW-1", "S10", "10mg", { findings: { secret: 1 } })], lots)).includes("secret"));
  check("pdp projection keeps the findings", J(search.buildGroups([item("f", "NEW-1", "S10", "10mg", { findings: { x: 1 } })], lots, undefined, { withFindings: true })).includes("\"findings\""));
}

// ================================================================ 7b. Unchanged-save comparison (regression)
{
  const { sameValue } = await import("@/lib/coa/same-value");
  const stored = [{ key: "sterility", name: "Sterility", method: null, result: "No growth", status: "passed" }];
  const fromForm = [{ status: "passed", result: "No growth", name: "Sterility", key: "sterility", method: null, limit: null, numeric: null, unit: null }];
  check("unchanged save: same test with reordered keys and absent-vs-null optional fields is EQUAL", sameValue(stored, fromForm));
  check("a real change is still a change (result, status, a value to null)", !sameValue(stored, [{ ...stored[0], status: "failed" }]) && !sameValue("x", null) && !sameValue([{ a: 1 }], [{ a: 2 }]));
}

// ================================================================ 8. Report view
{
  const r = baseRecord({ publishedAt: "2026-10-08T00:00:00Z", testResults: [{ key: "sterility", name: "Sterility", method: null, result: "Fail", status: "failed" }], purityResult: "97.1%", purityPercent: 97.1 });
  const w = rv.reportWarnings(r, CRITERIA, "10mg");
  check("warnings: laboratory failure and VeriCert-criteria result are separate kinds", w.some((x) => x.kind === "laboratory_failure" && x.test === "Sterility") && w.some((x) => x.kind === "outside_criteria" && /purity/i.test(x.test)));
  check("warnings carry no analytical value (Section 27.3): only kind, report and test", w.every((x) => Object.keys(x).sort().join() === "kind,reportId,test") && !J(w).includes("97.1") && !J(w).includes("Fail"));
  const f = rv.reportFindings(r, CRITERIA, "10mg");
  check("findings: laboratory status and VeriCert acceptance are separate fields", f.tests[0].laboratoryStatus === "failed" && f.purity.acceptance === "failed");
  check("findings: no provenance passage or internal note leaks into the product-page projection", !J(f).includes("source"));
  const r1 = rv.revisionOf(r), r2 = rv.revisionOf({ ...r, fileSha: "b".repeat(64), publishedAt: "2026-11-01T00:00:00Z" });
  check("revision id changes when a correction publishes (new PDF + new publication time)", r1 !== r2 && rv.revisionOf(r) === r1);
}

console.log(`\n[COA-UNIT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
process.exit(fail ? 1 : 0);
