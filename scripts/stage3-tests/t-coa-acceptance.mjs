// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 4: acceptance coverage for measured quantity / purity.
// Pure (no database, network or server):   node --import ./ts-hooks.mjs t-coa-acceptance.mjs
// Two levels: (1) EXTRACTION from a representative PDF (positionedPdf) — every component measurement read with its
// component; (2) ASSESSMENT (measurements.ts) with labeled component quantities as the catalog supplies them. The local
// catalog's largest blend has 4 components, so 5- and 7-component blends are exercised with synthetic compositions here;
// the API-level 2/3/4-component runs are in REM-API (Certificate B), STRENGTH and REM-UI (KLOW).
import { positionedPdf } from "./rem-fixtures.mjs";
const ex = await import("@/lib/coa/extract");
const ms = await import("@/lib/coa/measurements");
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [ACCEPT] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const NAMES = ["GHK-Cu", "BPC-157", "TB-500", "KPV", "Ipamorelin", "CJC-1295", "Sermorelin"];
const LABELED = [50, 10, 10, 10, 5, 5, 2];

// ------------------------------------------------------------------------------------------ 1. extraction, n components
async function extractBlend(n) {
  const rows = [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, `${NAMES[0]}: ${(LABELED[0] * 1.04).toFixed(2)} mg`]], ...NAMES.slice(1, n).map((c, i) => [[330, `${c}: ${(LABELED[i + 1] * 1.03).toFixed(2)} mg`]])];
  const pdf = positionedPdf([[
    [[40, "Accept Lab", 12]], [[40, "Report #:"], [120, `AC-${n}`]], [[40, "Sample:"], [120, `Blend ${n}`]], [[40, "Lot #:"], [120, `AC-LOT-${n}`]],
    { gap: 10 }, [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.40%"]], ...rows,
  ]], `AC-${n}`);
  const insp = await ex.inspectPdf(new Uint8Array(pdf));
  return ex.extractCertificate(insp.text, insp.pageCount, insp.hasTextLayer, { lines: insp.lines });
}
for (const n of [1, 2, 3, 4, 5, 7]) {
  const out = await extractBlend(n);
  const q = out.quantityData.measurements;
  const want = NAMES.slice(0, n).map((c) => ms.componentKey(c));
  check(`EXTRACT ${n}-component: ${n} quantity measurement(s), one per component, each as printed`, q.length === n && (n === 1 || want.every((k) => q.filter((m) => m.componentKey === k).length === 1)), q.map((m) => `${m.componentKey}=${m.printed}`).join(", "));
  check(`EXTRACT ${n}-component: no measurement invented or merged (sum of printed figures preserved)`, Math.abs(q.reduce((a, m) => a + (ms.readPrinted(m.printed).value ?? 0), 0) - (LABELED[0] * 1.04 + LABELED.slice(1, n).reduce((a, x) => a + x * 1.03, 0))) < 0.05);
}

// ------------------------------------------------------------------------------------------ 2. assessment
let id = 0;
const M = (printed, componentKey = null, sample = null) => ({ id: `m${++id}`, componentKey, sample, position: id, printed, method: null, page: 1, source: printed, origin: "extracted" });
const C = (name, labeledMg) => ({ key: ms.componentKey(name), name, productSlug: null, labeledMg, labeledSource: labeledMg === null ? null : "catalog" });
const Q = (components, measurements) => ({ components, measurements, reportedTotal: null, notPerformed: null, located: "extracted" });
const blend = (n, factor = 1.03) => Q(NAMES.slice(0, n).map((c, i) => C(c, LABELED[i])), NAMES.slice(0, n).map((c, i) => M(`${(LABELED[i] * factor).toFixed(2)} mg`, ms.componentKey(c))));
const A = (q, single = null, isBlend = q.components.length > 1) => ms.assessQuantity(q, { single, isBlend }, 100);

// single compound
let a = A(Q([], [M("10.62 mg")]), 10, false);
check("SINGLE: 10.62 mg of 10 mg → passed (106.2%), no total", a.status === "passed" && a.totals.length === 0 && Math.abs(a.items[0].percent - 106.2) < 0.01, a.detail);
// blends 2..7
for (const n of [2, 3, 4, 5, 7]) {
  a = A(blend(n));
  const sum = Math.round(NAMES.slice(0, n).reduce((acc, _, i) => acc + Number((LABELED[i] * 1.03).toFixed(2)), 0) * 1000) / 1000;
  check(`BLEND ${n}: every component ≥ its labeled quantity → passed`, a.status === "passed" && a.items.length === n && a.items.every((i) => i.outcome === "met"), a.detail);
  check(`BLEND ${n}: one calculated same-sample total = ${sum} mg (sum of the printed components), labelled calculated`, a.totals.length === 1 && a.totals[0].mg === sum && a.totals[0].calculated === true && a.totals[0].parts.length === n, JSON.stringify(a.totals));
}
// missing component measurement
const q4 = blend(4); q4.measurements = q4.measurements.filter((m) => m.componentKey !== ms.componentKey("TB-500"));
a = A(q4);
check("MISSING MEASUREMENT: 4-component blend with TB-500 not measured → incomplete, requires review (never passed)", a.state === "incomplete" && a.status === "requires_review" && /TB-500/.test(a.detail), a.detail);
check("MISSING MEASUREMENT: no total calculated, and the reason is given", a.totals.length === 0 && /no tb500 result/i.test(a.totalWithheld ?? ""), a.totalWithheld);
// unknown labeled quantity
const qU = blend(3); qU.components[2] = C(NAMES[2], null);
a = A(qU);
check("UNKNOWN LABELED QUANTITY: one component's labeled quantity unknown → missing_component_quantity, review", a.state === "missing_component_quantity" && a.status === "requires_review", `${a.state} ${a.detail}`);
check("UNKNOWN LABELED QUANTITY: no ratio assumed (no percentage for that component)", a.items.find((i) => i.componentKey === ms.componentKey(NAMES[2]))?.percent === null);
a = A(Q([], [M("10.62 mg")]), null, false);
check("UNKNOWN LABELED STRENGTH (single): missing_labeled_strength, review", a.state === "missing_labeled_strength" && a.status === "requires_review", a.state);
// multiple vials
a = A(Q([], [M("11.05 mg", null, "Vial 1"), M("11.32 mg", null, "Vial 2"), M("11.17 mg", null, "Vial 3")]), 10, false);
check("MULTIPLE VIALS: three vials each ≥ 10 mg → passed; each vial assessed; no cross-vial total", a.status === "passed" && a.items.length === 3 && a.totals.length === 0, a.detail);
// incompatible units
a = A(Q([], [M("10500 mcg")]), 10, false);
check("UNITS: '10500 mcg' is never compared as mg → review ('not in mg')", a.status === "requires_review" && /not in mg/.test(a.detail), a.detail);
a = A(Q([], [M("106%")]), 10, false);
check("UNITS: '106%' as a quantity → review", a.status === "requires_review", a.detail);
a = A(Q([], [M("10.62")]), 10, false);
check("UNITS: a figure printed with NO unit ('10.62') is not assumed to be mg → review", a.status === "requires_review", `${a.status}: ${a.detail}`);
// qualified quantity results
const qual = (printed) => A(Q([], [M(printed)]), 10, false);
check("QUALIFIED: '>10 mg' vs 10 mg → met (strictly above the labeled amount)", qual(">10 mg").status === "passed", qual(">10 mg").detail);
check("QUALIFIED: 'NLT 10 mg' → met", qual("NLT 10 mg").status === "passed");
check("QUALIFIED: '≥9.5 mg' → review (the bounds don't establish ≥ 100%)", qual("≥9.5 mg").status === "requires_review", qual("≥9.5 mg").detail);
check("QUALIFIED: '<9.5 mg' → failed (every value below the minimum)", qual("<9.5 mg").status === "failed", qual("<9.5 mg").detail);
check("QUALIFIED: '<12 mg' → review (could be either side)", qual("<12 mg").status === "requires_review");
check("QUALIFIED: '9.8-10.4 mg' (range straddling) → review", qual("9.8-10.4 mg").status === "requires_review");
check("QUALIFIED: 'ND' as a quantity → review, never 0 / never a failure figure", qual("ND").status === "requires_review" && qual("ND").items.every((i) => i.percent === null));
// component underfill
const qCU = blend(2); qCU.measurements[1].printed = "4.80 mg";
a = A(qCU);
check("COMPONENT UNDERFILL: Ipamorelin… 4.80 of 5 mg → failed, the other component's pass doesn't conceal it", a.status === "failed" && a.items.filter((i) => i.outcome === "not_met").length === 1 && /4\.80 mg/.test(a.detail), a.detail);
// sample underfill
a = A(Q([], [M("11.40 mg", null, "Vial 1"), M("9.80 mg", null, "Vial 2"), M("11.17 mg", null, "Vial 3")]), 10, false);
check("SAMPLE UNDERFILL: vial 2 at 9.80 of 10 mg → failed; never averaged away (mean 10.79 would pass)", a.status === "failed" && /Vial 2/.test(a.detail), a.detail);
// same-sample totals, 2 components × 3 vials, one vial incomplete
const k1 = ms.componentKey("CJC-1295"), k2 = ms.componentKey("Ipamorelin");
const qT = Q([C("CJC-1295", 5), C("Ipamorelin", 5)], [M("5.20 mg", k1, "Vial 1"), M("5.40 mg", k2, "Vial 1"), M("5.10 mg", k1, "Vial 2"), M("5.30 mg", k2, "Vial 2"), M("5.60 mg", k1, "Vial 3")]);
const t = ms.totals(qT);
check("TOTALS: per sample — Vial 1 = 10.6 mg, Vial 2 = 10.4 mg; never across vials", t.totals.length === 2 && t.totals.find((x) => x.sample === "Vial 1")?.mg === 10.6 && t.totals.find((x) => x.sample === "Vial 2")?.mg === 10.4, JSON.stringify(t.totals));
check("TOTALS: Vial 3 (Ipamorelin not measured) gets no total", !t.totals.some((x) => x.sample === "Vial 3"));
const qQ = Q([C("CJC-1295", 5), C("Ipamorelin", 5)], [M(">5.0 mg", k1), M("5.40 mg", k2)]);
check("TOTALS: a qualified component result ('>5.0 mg') withholds the total (not an exact figure)", ms.totals(qQ).totals.length === 0 && /not an exact figure/.test(ms.totals(qQ).withheld ?? ""), ms.totals(qQ).withheld);
const qX = Q([C("CJC-1295", 5), C("Ipamorelin", 5)], [M("5200 mcg", k1), M("5.40 mg", k2)]);
check("TOTALS: a component in µg withholds the total (units never mixed)", ms.totals(qX).totals.length === 0);
// purity: blend single result is combined
const pA = ms.assessPurity({ measurements: [M("99.40%")], notPerformed: null, located: "extracted" }, 99, true);
check("PURITY: a blend's single purity is the combined chromatographic purity (never per component)", pA.status === "passed" && pA.combinedBlend === true, pA.detail);
const pV = ms.assessPurity({ measurements: [M(">99.80%", null, "Vial 1"), M("98.70%", null, "Vial 2")], notPerformed: null, located: "extracted" }, 99, false);
check("PURITY: each vial on its own — vial 2 at 98.70% → failed", pV.status === "failed", pV.detail);

console.log(`\n[ACCEPT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
