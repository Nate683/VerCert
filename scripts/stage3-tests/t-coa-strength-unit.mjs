// LOCAL ONLY — pure tests of src/lib/coa/strength.ts and the validator's strength rule (Remediation final corrections,
// Section 3). Run: node --import ./ts-hooks.mjs t-coa-strength-unit.mjs
const s = await import("file:///C:/Users/NateR/OneDrive/Desktop/VeriCert/src/lib/coa/strength.ts");
const v = await import("file:///C:/Users/NateR/OneDrive/Desktop/VeriCert/src/lib/coa/validate.ts");
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [STRENGTH-UNIT] ${n}${d ? `  — ${d}` : ""}`); };

// compareStrength — by value, units, blends
const cases = [
  ["10 mg", "10mg", "same"], ["10.0 mg", "10mg", "same"], ["10000 mcg", "10mg", "same"], ["10,000 mcg", "10mg", "same"], ["0.01 g", "10mg", "same"],
  ["10 µg", "10mg", "conflict"], ["20 mg", "10mg", "conflict"], ["9.9 mg", "10mg", "conflict"],
  ["20 mg", "5mg / 5mg", "conflict"], ["10 mg", "5mg / 5mg", "blend_total"], ["5 mg / 5 mg", "5mg / 5mg", "same"], ["5mg + 5mg", "5mg / 5mg", "same"],
  ["CJC-1295 5 mg / Ipamorelin 5 mg", "5mg / 5mg", "same"], ["10 mg / 10 mg", "5mg / 5mg", "conflict"], ["15 mg / 5 mg", "10mg / 10mg", "conflict"],
  ["50mg / 10mg / 10mg / 10mg", "50mg / 10mg / 10mg / 10mg", "same"], ["10mg / 50mg / 10mg / 10mg", "50mg / 10mg / 10mg / 10mg", "same"], ["80 mg", "50mg / 10mg / 10mg / 10mg", "blend_total"],
  ["Lot 7", "10mg", "unreadable"], ["", "10mg", "unreadable"], ["10 IU", "10mg", "unreadable"],
];
for (const [p, c, want] of cases) check(`compareStrength("${p}", "${c}") = ${want}`, s.compareStrength(p, c) === want, s.compareStrength(p, c));
check("parseStrength never divides a total: '20 mg' is one part of 20", JSON.stringify(s.parseStrength("20 mg")) === JSON.stringify({ parts: [20], total: 20 }));

// printedInDocument — grounding of a correction
const text = "Amount: 25 mg\nLabel Claim:10 mg\nBatch 110 mg reference\nCJC-1295 5 mg / Ipamorelin 5 mg";
check("printed value found (spacing ignored)", s.printedInDocument("10 mg", text) && s.printedInDocument("10mg", text));
check("a number is never matched inside a longer number ('10 mg' vs '110 mg' only)", !s.printedInDocument("10 mg", "Batch 110 mg reference"));
check("an unprinted value is not found", !s.printedInDocument("12 mg", text));
check("a value with a prefix digit isn't matched ('5 mg' in '25 mg' only)", !s.printedInDocument("5 mg", "Amount: 25 mg"));

// Validator — conflicts are hard, never cleared by association; a verified extraction correction is compared by value
const product = { slug: "kpv", name: "KPV", alternateNames: [], active: true, strengths: [{ id: "s10", label: "10mg", active: true }] };
const ctx = { product, criteria: [], labs: [], others: [], lots: [], today: "2026-12-17" };
const base = (over = {}) => ({
  id: "r1", lotNumber: "L1", productSlug: "kpv", sizeLabel: "10mg", strengthId: "s10", laboratoryId: null, labReportId: "R1", fileId: "f", verificationUrl: null,
  testedOn: null, issuedOn: null, purityResult: null, purityPercent: null, quantityResult: null, quantityMg: null, appearance: null, testResults: [],
  isTest: false, deletedAt: null, approvalStatus: "pending", publicVisibility: "hidden", identityResolutions: [], createdAt: "2026-12-17T00:00:00Z",
  extraction: { method: "rules", model: null, at: "", pageCount: 1, hasTextLayer: true, found: { strength: { value: "25 mg", source: "Amount: 25 mg" } }, missing: [], rejected: [], notes: [] },
  ...over,
});
const issues = (r) => v.validateRecord(r, ctx).issues;
const errs = (r) => issues(r).filter((i) => i.level === "error").map((i) => i.code);
check("validator: printed 25 mg vs 10mg is a hard error", errs(base()).includes("identity_strength"));
const assoc = { code: "identity_strength", message: issues(base()).find((i) => i.code === "identity_strength").message, resolution: "documented_association", note: "fine", by: "a", at: "" };
check("validator: a stored documented association does NOT clear a strength conflict (e.g. one recorded before this rule)", errs(base({ identityResolutions: [assoc] })).includes("identity_strength"));
const corr = (value) => ({ code: "identity_strength", message: "any", resolution: "extraction_incorrect", note: "wrong line", by: "a", at: "", correctedValue: value });
check("validator: an extraction correction to a compatible value clears it, with a resolved warning", !errs(base({ identityResolutions: [corr("10 mg")] })).includes("identity_strength") && issues(base({ identityResolutions: [corr("10 mg")] })).some((i) => i.code === "resolved_identity_strength"));
check("validator: a correction to an incompatible value is still a conflict", errs(base({ identityResolutions: [corr("20 mg")] })).includes("identity_strength"));
check("validator: an extraction_incorrect without a corrected value clears nothing", errs(base({ identityResolutions: [{ ...corr(""), correctedValue: undefined }] })).includes("identity_strength"));
check("validator: changing the strength after a correction re-checks it against the new strength", errs(base({ identityResolutions: [corr("10 mg")], strengthId: "s20", sizeLabel: "20mg" })).includes("identity_strength") || errs(base({ identityResolutions: [corr("10 mg")], strengthId: "s20", sizeLabel: "20mg" })).includes("strength_product_mismatch"));
check("validator: '10.0 mg' printed vs 10mg is not a conflict", !errs(base({ extraction: { ...base().extraction, found: { strength: { value: "10.0 mg", source: "x" } } } })).includes("identity_strength"));
const blendP = { slug: "b", name: "B", alternateNames: [], active: true, strengths: [{ id: "bs", label: "5mg / 5mg", active: true }] };
const bctx = { ...ctx, product: blendP };
const bIss = v.validateRecord(base({ productSlug: "b", strengthId: "bs", sizeLabel: "5mg / 5mg", extraction: { ...base().extraction, found: { strength: { value: "10 mg", source: "Amount: 10 mg" } } } }), bctx).issues;
check("validator: a blend printed as its total (10 mg for 5mg / 5mg) is compatible but flagged — never split", !bIss.some((i) => i.code === "identity_strength") && bIss.some((i) => i.code === "strength_printed_total" && i.level === "warning"));
const b20 = v.validateRecord(base({ productSlug: "b", strengthId: "bs", sizeLabel: "5mg / 5mg", extraction: { ...base().extraction, found: { strength: { value: "20 mg", source: "Amount: 20 mg" } } } }), bctx).issues;
check("validator: 20 mg printed vs 5mg / 5mg is a hard conflict", b20.some((i) => i.code === "identity_strength" && i.level === "error"));

console.log(`\n[STRENGTH-UNIT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
