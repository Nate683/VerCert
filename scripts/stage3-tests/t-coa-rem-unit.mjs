// LOCAL ONLY — Certificates Phase 1 Remediation: unit tests of the extraction engine (Checkpoint 4) and the acceptance
// logic (Checkpoint 5) on the REPRESENTATIVE fixtures (rem-fixtures.mjs — the audit PDFs are not available locally;
// these imitate their documented structure, and NOTHING here is an exact-PDF verification). Pure: no database, no
// network, no app server.   node --import ./ts-hooks.mjs t-coa-rem-unit.mjs
import { positionedPdf, certAPages, certBPages, setSameRowHeader, EXPECT_A, EXPECT_B } from "./rem-fixtures.mjs";
import { FULL, LINES, FAILED } from "./coa-fixtures.mjs";

const ex = await import("@/lib/coa/extract");
const lay = await import("@/lib/coa/layout");
const ms = await import("@/lib/coa/measurements");
const crit = await import("@/lib/coa/criteria");
const v = await import("@/lib/coa/validate");
const lib = await import("@/lib/coa/library");

let pass = 0, fail = 0;
const failed = [];
const J = (x) => JSON.stringify(x);
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failed.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [REM-UNIT] ${n}${d ? `  — ${d}` : ""}`); };
const table = [];
const field = (cert, name, expected, actual) => { const ok = J(expected) === J(actual); table.push({ cert, name, expected, actual, ok }); check(`${cert}: ${name} = ${J(expected)}`, ok, `got ${J(actual)}`); };

async function extractPdf(pages, marker, opts = {}) {
  const insp = await ex.inspectPdf(new Uint8Array(positionedPdf(pages, marker)));
  if (!insp.ok) throw new Error(insp.reason);
  return { insp, out: await ex.extractCertificate(insp.text, insp.pageCount, insp.hasTextLayer, { lines: insp.lines, ...opts }) };
}
const textOut = (text, opts = {}) => ex.extractCertificate(text, 1, true, opts);
const findT = (out, key) => out.tests.find((t) => t.key === key);

// ================================================================ 1. Certificate B (blend, 3 pages) — field level
{
  const { insp, out } = await extractPdf(certBPages(), "B");
  check("B: three pages, text layer, positional lines on every page", insp.pageCount === 3 && insp.hasTextLayer && [1, 2, 3].every((p) => insp.lines.some((l) => l.page === p)));
  field("B", "issuedOn (Date Released)", EXPECT_B.issuedOn, out.values.issuedOn ?? null);
  field("B", "testedOn (not printed → empty, never copied from the issue date)", EXPECT_B.testedOn, out.values.testedOn ?? null);
  field("B", "labReportId", EXPECT_B.labReportId, out.values.labReportId ?? null);
  field("B", "lotNumber", EXPECT_B.lotNumber, out.values.lotNumber ?? null);
  field("B", "compoundName", EXPECT_B.compound, out.values.compoundName ?? null);
  field("B", "strength (Amount)", EXPECT_B.nominal, out.values.strength ?? null);
  field("B", "purity (as printed)", [EXPECT_B.purity], out.purityData.measurements.map((m) => m.printed));
  field("B", "quantity components (name, printed, page)", EXPECT_B.components.map((c) => [c.name, c.printed, c.page]), out.quantityData.measurements.map((m) => [out.quantityData.components.find((c) => c.key === m.componentKey)?.name ?? null, m.printed, m.page]));
  field("B", "appearance", EXPECT_B.appearance, out.values.appearance ?? null);
  for (const [key, want] of Object.entries(EXPECT_B.findings)) {
    const t = findT(out, key);
    const got = t && { method: t.method, ...(want.result ? { result: t.result } : {}), page: t.page, ...(want.analytes ? { analytes: (t.analytes ?? []).map((a) => [a.name, a.loq]) } : {}), ...(want.count ? { count: t.analytes?.length ?? 0 } : {}) };
    field("B", `finding ${key}`, want, got ?? null);
  }
  for (const key of EXPECT_B.absent) check(`B: ${key} is not on the certificate → not recorded (never invented, never 'not performed')`, !findT(out, key) && !out.tests.some((t) => t.analytes?.some((a) => lib.normName(a.name) === key)));
  check("B: every finding / analyte keeps its source passage and page", out.tests.every((t) => t.source && t.page && (t.analytes ?? []).every((a) => a.source)));
  check("B: ND analytes stay 'ND' (never zero, never a pass)", findT(out, "heavy_metals").analytes.every((a) => a.result === "ND" && a.numeric === null && a.qualifier === "ND") && findT(out, "heavy_metals").status === "requires_review");
  check("B: the LOQ is a detection limit, never the acceptance limit", findT(out, "heavy_metals").analytes.every((a) => a.limit === null && a.loq));
  check("B: the HPLC run identifier and the accreditation number are never results", !J(out.tests).includes("250923-0457") && !J(out.values).includes("6377.01"));
  check("B: TFA by ion chromatography is a TFA finding, not counterion analysis", findT(out, "tfa")?.method === "Ion Chromatography" && !findT(out, "counterion_analysis"));
  check("B: Date Released recorded as a date candidate with its label and page", out.report.dateCandidates.some((d) => d.field === "issuedOn" && d.label === "Date Released" && d.page === 1));
  check("B: no rejected value, nothing unrecognised", out.report.rejected.length === 0 && (out.report.unrecognized ?? []).length === 0, J(out.report.rejected));
  check("B: engine version recorded", out.report.engine === ex.ENGINE);
  // Robustness variant: report number and release date on ONE row.
  setSameRowHeader(true);
  const same = (await extractPdf(certBPages(), "B-same")).out;
  setSameRowHeader(false);
  check("B (same-row header variant): report number and release date both read", same.values.labReportId === EXPECT_B.labReportId && same.values.issuedOn === EXPECT_B.issuedOn, J({ r: same.values.labReportId, d: same.values.issuedOn }));
}

// ================================================================ 2. Certificate A (single compound, 3 vials)
{
  const { out } = await extractPdf(certAPages(), "A");
  field("A", "issuedOn without the laboratory's date order (4/11/2026 is ambiguous → empty)", null, out.values.issuedOn ?? null);
  check("A: the ambiguous date is reported with its reason", out.report.rejected.some((r) => r.field === "issue date" && /ambiguous/.test(r.reason)));
  const mdy = (await extractPdf(certAPages(), "A", { dateOrder: "MDY" })).out;
  field("A", "issuedOn with the laboratory's date order MDY", EXPECT_A.issuedOn, mdy.values.issuedOn ?? null);
  check("A: the date-order source is shown on the candidate", mdy.report.dateCandidates.some((d) => /laboratory's setting/.test(d.note ?? "")));
  field("A", "labReportId", EXPECT_A.labReportId, out.values.labReportId ?? null);
  field("A", "lotNumber", EXPECT_A.lotNumber, out.values.lotNumber ?? null);
  field("A", "strength (Amount)", EXPECT_A.nominal, out.values.strength ?? null);
  field("A", "purity per vial", EXPECT_A.purities.map((p, i) => [`Vial ${i + 1}`, p]), out.purityData.measurements.map((m) => [m.sample, m.printed]));
  field("A", "quantity per vial", EXPECT_A.quantities.map((q, i) => [`Vial ${i + 1}`, `${q.toFixed(2)} mg`]), out.quantityData.measurements.map((m) => [m.sample, m.printed]));
  field("A", "heavy metal analytes", EXPECT_A.findings.heavy_metals, findT(out, "heavy_metals")?.analytes?.length ?? 0);
  field("A", "endotoxins result (with its footnote marker)", EXPECT_A.findings.endotoxins, findT(out, "endotoxins")?.result ?? null);
  check("A: the endotoxin footnote is attached to that finding", /lowest standard/.test(findT(out, "endotoxins")?.footnote ?? ""));
  field("A", "bioburden (USP 61) — its own finding", EXPECT_A.findings.bioburden, findT(out, "bioburden")?.result ?? null);
  check("A: bioburden is never recorded as sterility", !findT(out, "sterility"));
  check("A: the printed laboratory 'Pass' is the laboratory status", findT(out, "endotoxins")?.status === "passed" && findT(out, "bioburden")?.status === "passed");
}

// ================================================================ 3. Dates
{
  const run = async (lines, opts) => (await textOut(`[Page 1]\nLab X\n${lines}`, opts));
  for (const label of ["Date Released", "Release Date", "Date Issued", "Issue Date", "Date of Issue", "Report Date"]) {
    const o = await run(`${label}: 2026-09-25\nDate Tested: 2026-09-20`);
    check(`dates: "${label}" → Date Issued; Date Tested read independently`, o.values.issuedOn === "2026-09-25" && o.values.testedOn === "2026-09-20", J(o.values));
  }
  const conflict = await run("Date Released: 2026-09-25\nIssue Date: 2026-09-26");
  check("dates: two different issue dates → conflict for review (field empty, never chosen)", !conflict.values.issuedOn && conflict.report.rejected.some((r) => /conflicting/.test(r.reason)), J(conflict.report.rejected));
  const agree = await run("Date Released: 2026-09-25\n[Page 2]\nDate Released: 9/25/2026");
  check("dates: the same date printed twice (two formats) agrees", agree.values.issuedOn === "2026-09-25");
  const evidence = await run("Date Released: 4/11/2026\nDate Tested: 3/25/2026");
  check("dates: an unambiguous date in the same document establishes the order (labelled)", evidence.values.issuedOn === "2026-04-11" && evidence.report.dateCandidates.some((d) => /same document/.test(d.note ?? "")), J(evidence.report.dateCandidates));
  const dmyEvidence = await run("Date Released: 4/11/2026\nDate Tested: 25/3/2026\nDate Received: 3/26/2026");
  check("dates: evidence comes only from labelled dates (an unlabelled 'Date Received' 3/26 is ignored; 25/3 → day first)", dmyEvidence.values.issuedOn === "2026-11-04", J(dmyEvidence.values));
  const contra = await run("Date Released: 4/11/2026\nDate Tested: 25/3/2026\n[Page 2]\nDate Tested: 3/25/2026");
  check("dates: two labelled dates establishing different orders establish nothing (ambiguous stays empty)", contra.values.issuedOn === undefined && contra.values.testedOn === "2026-03-25", J(contra.values));
  const mixed = await run("Date Released: 4/11/2026\nIssue Date: 2026-09-25");
  check("dates: an ambiguous date that can't be the other printed issue date in either order → conflict", mixed.values.issuedOn === undefined && mixed.report.rejected.some((r) => /conflicting/.test(r.reason)), J(mixed.report.rejected));
  const compatible = await run("Date Released: 4/11/2026\nIssue Date: 2026-04-11");
  check("dates: an ambiguous date compatible with the unambiguous one → that date", compatible.values.issuedOn === "2026-04-11", J(compatible.values));
  check("dates: no labelled numeric evidence → ambiguous stays empty", (await run("Date Released: 4/11/2026")).values.issuedOn === undefined);
  check("dates: a lab's DMY order reads 4/11/2026 as 4 November", (await run("Date Released: 4/11/2026", { dateOrder: "DMY" })).values.issuedOn === "2026-11-04");
  check("dates: an unambiguous date is never reinterpreted by the lab's order", (await run("Date Released: 9/25/2026", { dateOrder: "DMY" })).values.issuedOn === "2026-09-25");
  const none = await run("Report #: X-1");
  check("dates: nothing invented when no date is printed", none.values.issuedOn === undefined && none.values.testedOn === undefined);
}

// ================================================================ 4. Phase 1 text fixtures still read through the structured reader
{
  for (const fx of [FULL, LINES, FAILED]) {
    const o = await textOut(fx.text);
    const okFields = Object.entries(fx.expected).every(([f, want]) => (o.values[f] ?? null) === want);
    const okTests = Object.entries(fx.expectedTests).every(([k, want]) => { const t = findT(o, k); return t && Object.entries(want).every(([kk, vv]) => t[kk] === vv); });
    check(`Phase 1 fixture ${fx.name.split(" ")[0]} through extractCertificate: every expected field and finding`, okFields && okTests);
  }
  const full = await textOut(FULL.text);
  check("FULL: single purity / quantity become one measurement each (with their source line)", full.purityData.measurements.length === 1 && full.purityData.measurements[0].printed === "99.62%" && full.quantityData.measurements[0].printed === "10.84 mg" && full.quantityData.measurements[0].source === "Peptide Content: 10.84 mg");
  check("FULL: the purity specification is not a measurement", !full.purityData.measurements.some((m) => /98\.0/.test(m.printed)));
  check("LINES: the stated quantity is not a measurement (not located)", (await textOut(LINES.text)).quantityData.located === "not_located");
}

// ================================================================ 5. Library
{
  const L = lib.DEFAULT_LIBRARY;
  for (const name of ["Report #", "HPLC Run ID", "Sample", "Lot #", "Amount", "Issued For", "Page 1 of 3", "Analyte", "Date Released"]) check(`library: "${name}" is not a test`, lib.matchTestName(L, name) === null, J(lib.matchTestName(L, name)));
  const hits = [["Bacterial Endotoxins", "endotoxins"], ["Endotoxin (LAL)", "endotoxins"], ["Bioburden, USP 61", "bioburden"], ["Sterility", "sterility"], ["Counterion Profile", "counterion_analysis"], ["Trifluoroacetic Acid", "tfa"], ["Residual Solvents Analysis", "residual_solvents"], ["Heavy Metals", "heavy_metals"], ["Elemental Impurities", "elemental_impurities"], ["Peptide Mapping", "peptide_mapping"], ["Container Closure Integrity", "container_closure_integrity"], ["Water Content (Karl Fischer)", "water_content"]];
  for (const [name, id] of hits) check(`library: "${name}" → ${id}`, lib.matchTestName(L, name)?.id === id, J(lib.matchTestName(L, name)));
  check("library: 'Purity' and 'Quantity' route to the dedicated structures", lib.matchTestName(L, "Purity")?.dedicated === "purity" && lib.matchTestName(L, "Quantity")?.dedicated === "quantity");
  check("library: every Section 16 item resolves to a definition or a dedicated structure", lib.SECTION_16.every((s) => s.definition.startsWith("dedicated:") || lib.definitionById(L, s.definition)), lib.SECTION_16.filter((s) => !s.definition.startsWith("dedicated:") && !lib.definitionById(L, s.definition)).map((s) => s.item).join(", "));
  check("library: built-in ids are unique", new Set(lib.BUILTIN_TESTS.map((d) => d.id)).size === lib.BUILTIN_TESTS.length);
  const custom = { id: lib.customId("Osmolality"), name: "Osmolality", category: "physical", methods: ["Freezing point"], resultFormat: "numeric", units: ["mOsm/kg"], limits: null, analyteMode: false, aliases: [], builtin: false, active: true };
  const L2 = lib.buildLibrary([custom], [{ alias: "Peptide ID by MS", definitionId: "identity" }, { alias: "Osmo", definitionId: custom.id }]);
  check("library: a custom definition is recognised (no code change)", lib.matchTestName(L2, "Osmolality")?.id === "custom_osmolality");
  check("library: an administrator alias maps a new printed name to a built-in", lib.matchTestName(L2, "Peptide ID by MS")?.id === "identity");
  check("library: an alias can't take over an existing built-in alias", lib.matchTestName(lib.buildLibrary([], [{ alias: "Sterility", definitionId: "bioburden" }]), "Sterility")?.id === "sterility");
  const o = await textOut("[Page 1]\nTest | Method | Result\nOsmo | Freezing point | 290 mOsm/kg\nWidget Index | X | 7", { library: L2 });
  check("library: a custom definition is extracted from a results table", findT(o, "custom_osmolality")?.result === "290 mOsm/kg");
  check("library: an unrecognised results-table row is shown for review, never dropped silently", (o.report.unrecognized ?? []).some((u) => u.name === "Widget Index"));
}

// ================================================================ 6. Purity — qualified results
{
  const P = (...printed) => ({ measurements: printed.map((p, i) => ({ id: `p${i}`, componentKey: null, sample: printed.length > 1 ? `Vial ${i + 1}` : null, position: i + 1, printed: p, method: null, page: 1, source: "x", origin: "extracted" })), notPerformed: null, located: "extracted" });
  const st = (p, min = 99) => ms.assessPurity(P(p), min, false).status;
  check("purity: >99.50% meets ≥ 99", st(">99.50%") === "passed");
  check("purity: 99.00% meets ≥ 99", st("99.00%") === "passed");
  check("purity: 98.90% fails ≥ 99", st("98.90%") === "failed");
  check("purity: <99.00% fails ≥ 99", st("<99.00%") === "failed");
  check("purity: ≥ 98.5% does not establish ≥ 99 → review", st("≥ 98.5%") === "requires_review");
  check("purity: > 98.9% does not establish ≥ 99 → review", st("> 98.9%") === "requires_review");
  check("purity: > 99% establishes ≥ 99 (strictly greater)", st("> 99%") === "passed");
  check("purity: a range 98.9–99.4% straddling the minimum → review", st("98.9–99.4%") === "requires_review");
  check("purity: a range 99.1–99.4% above the minimum → meets", st("99.1–99.4%") === "passed");
  check("purity: textual 'greater than 99.5%' → meets", st("greater than 99.5%") === "passed");
  check("purity: 'NLT 99.0%' → meets", st("NLT 99.0%") === "passed");
  check("purity: 'see attached' → review (never a figure)", st("see attached") === "requires_review");
  check("purity: a qualified result is never turned into the figure", ms.assessPurity(P(">99.50%"), 99, false).items[0].percent === null && /qualified result/.test(ms.assessPurity(P(">99.50%"), 99, false).detail));
  check("purity: every vial is judged — one vial below fails the record", ms.assessPurity(P(">99.80%", "98.70%", ">99.80%"), 99, false).status === "failed");
  check("purity: a blend's single purity is labelled combined (not each component's)", /Combined chromatographic purity/.test(ms.assessPurity(P(">99.50%"), 99, true).detail));
  check("purity: nothing located → review with 'not located' wording, never 'not performed'", (() => { const a = ms.assessPurity({ measurements: [], notPerformed: null, located: "not_located" }, 99, false); return a.status === "requires_review" && /not located/.test(a.detail); })());
  check("purity: the laboratory's printed 'Not tested' → not performed", ms.assessPurity({ measurements: [], notPerformed: { printed: "Not Tested", page: 1, source: "Purity | Not Tested" }, located: "extracted" }, 99, false).status === "not_performed");
}

// ================================================================ 7. Quantity — minimum only, per component, per sample
{
  const M = (rows) => rows.map(([comp, sample, printed], i) => ({ id: `q${i}`, componentKey: comp, sample, position: i + 1, printed, method: null, page: 1, source: "x", origin: "extracted" }));
  const Q = (rows, components = []) => ({ components, measurements: M(rows), reportedTotal: null, notPerformed: null, located: "extracted" });
  const single = (rows, max = null) => ms.assessQuantity(Q(rows), { single: 10, isBlend: false }, 100, max);
  check("quantity: 10.84 mg of 10 mg (108.4%) meets the 100% minimum", single([[null, null, "10.84 mg"]]).status === "passed");
  check("quantity: 13.00 mg of 10 mg (130%) — no maximum → passes", single([[null, null, "13.00 mg"]]).status === "passed");
  const legacyMax = single([[null, null, "13.00 mg"]], 120);
  check("quantity: above a legacy product maximum (120%) → owner review, NEVER failed", legacyMax.status === "requires_review" && /not a failure/.test(legacyMax.detail), legacyMax.detail);
  check("quantity: 9.50 mg of 10 mg (95%) → failed", single([[null, null, "9.50 mg"]]).status === "failed");
  check("quantity: exactly 10.00 mg (100%) → meets", single([[null, null, "10.00 mg"]]).status === "passed");
  const vials = single([[null, "Vial 1", "11.05 mg"], [null, "Vial 2", "9.10 mg"], [null, "Vial 3", "11.17 mg"]]);
  check("quantity: an underfilled vial fails although the average (10.44 mg) is above 100%", vials.status === "failed" && /Vial 2/.test(vials.detail) && !/average/i.test(vials.detail), vials.detail);
  check("quantity: the three representative vials (11.05 / 11.32 / 11.17 of 10 mg) each meet", single([[null, "Vial 1", "11.05 mg"], [null, "Vial 2", "11.32 mg"], [null, "Vial 3", "11.17 mg"]]).items.every((i) => i.outcome === "met"));
  const comps = [{ key: "a", name: "A", productSlug: "a", labeledMg: 10, labeledSource: "catalog" }, { key: "b", name: "B", productSlug: "b", labeledMg: 10, labeledSource: "catalog" }];
  const over = ms.assessQuantity(Q([["a", null, "15.00 mg"], ["b", null, "8.00 mg"]], comps), { single: null, isBlend: true }, 100);
  check("quantity: blend — overfill of one component never offsets underfill of the other", over.status === "failed" && /B/.test(over.detail), over.detail);
  const missingComp = ms.assessQuantity(Q([["a", null, "11.00 mg"]], comps), { single: null, isBlend: true }, 100);
  check("quantity: blend — a component with no result → incomplete, review", missingComp.status === "requires_review" && missingComp.state === "incomplete");
  // CJC 20 mg: no catalog composition for that strength → no component determination, and no 10/10 assumption.
  const cjc = Q([["cjc1295nodac", null, "11.98 mg"], ["ipamorelin", null, "18.79 mg"]], [{ key: "cjc1295nodac", name: "CJC-1295 no DAC", productSlug: null, labeledMg: null, labeledSource: null }, { key: "ipamorelin", name: "Ipamorelin", productSlug: null, labeledMg: null, labeledSource: null }]);
  const cjcA = ms.assessQuantity(cjc, { single: 20, isBlend: true }, 100);
  check("quantity: CJC 20 mg without a catalog composition → missing component quantity, review (no ratio assumed)", cjcA.status === "requires_review" && cjcA.state === "missing_component_quantity" && /no ratio is assumed/.test(cjcA.detail) && !/10 mg/.test(cjcA.detail), cjcA.detail);
  check("quantity: the 20 mg label is never compared with one component", !cjcA.items.some((i) => i.percent !== null));
  field("calc", "combined measured quantity (calculated, same sample)", EXPECT_B.combinedMg, cjcA.totals[0]?.mg ?? null);
  check("quantity: the combined total is labelled calculated", cjcA.totals[0]?.calculated === true);
  const cross = ms.totals(Q([["a", "Vial 1", "11.00 mg"], ["b", "Vial 2", "10.00 mg"]], comps));
  check("quantity: no total across different samples", cross.totals.length === 0 && cross.withheld);
  const perVial = ms.totals(Q([["a", "Vial 1", "11.00 mg"], ["b", "Vial 1", "10.00 mg"], ["a", "Vial 2", "10.50 mg"], ["b", "Vial 2", "9.90 mg"]], comps));
  check("quantity: one calculated total per sample", J(perVial.totals.map((t) => [t.sample, t.mg])) === J([["Vial 1", 21], ["Vial 2", 20.4]]));
  check("quantity: no total from a qualified result", ms.totals(Q([["a", null, ">11 mg"], ["b", null, "10.00 mg"]], comps)).totals.length === 0);
  const withCatalog = ms.assessQuantity(Q([["a", null, "11.98 mg"], ["b", null, "18.79 mg"]], [{ ...comps[0], labeledMg: 5 }, { ...comps[1], labeledMg: 5 }]), { single: null, isBlend: true }, 100);
  check("quantity: with the catalog's composition (5 / 5 mg) each component is judged on its own label", withCatalog.status === "passed" && withCatalog.items.length === 2);
  const legacyBlend = ms.assessQuantity(ms.quantityOf({ quantityData: null, quantityResult: "11.98 mg", quantityMg: 11.98 }), { single: null, isBlend: true }, 100);
  check("quantity: a legacy single value on a blend → incomplete, review (never a complete component measurement)", legacyBlend.status === "requires_review" && legacyBlend.state === "incomplete" && legacyBlend.legacy);
  const notLocated = ms.assessQuantity({ components: [], measurements: [], reportedTotal: null, notPerformed: null, located: "not_located" }, { single: 10, isBlend: false }, 100);
  check("quantity: nothing located → 'not located', review — never 'not performed'", notLocated.state === "not_located" && notLocated.status === "requires_review");
  check("quantity: the laboratory's printed 'Not performed' → not performed", ms.assessQuantity({ components: [], measurements: [], reportedTotal: null, notPerformed: { printed: "Not performed", page: 1, source: "x" }, located: "extracted" }, { single: 10, isBlend: false }, 100).status === "not_performed");
  check("quantity: 'ND' is not a figure → requires interpretation", single([[null, null, "ND"]]).state === "requires_interpretation");
}

// ================================================================ 8. One message: criteria, advisories, extraction summary
{
  const CRIT = [{ productSlug: "*", applies: true, minPurityPercent: 99, quantityMinPercent: 100, quantityMaxPercent: null, requiredTests: ["quantity", "purity", "sterility"] }];
  const PRODUCT = { slug: "kpv", name: "KPV", alternateNames: [], strengths: [{ id: "S10", label: "10mg", active: true }], active: true };
  const rec = (over) => ({
    id: "r1", lotNumber: "VC-1", productSlug: "kpv", compoundName: "KPV", sizeLabel: "10mg", strengthId: "S10", sku: null, inventoryLot: null, laboratoryId: null, laboratoryName: null,
    labReportId: "R-1", testedOn: null, issuedOn: "2026-09-25", purityResult: null, purityPercent: null, quantityResult: null, quantityMg: null, appearance: null, testResults: [],
    fileId: "f", verificationUrl: null, verificationStatus: "none", verificationNote: null, verificationCheckedAt: null, extraction: null, reviewStatus: "needs_review", approvalStatus: "pending",
    rejectionReason: null, publicVisibility: "hidden", inventoryStatus: "auto", historical: false, dispositionOn: null, isTest: true, createdAt: "2026-12-16T00:00:00Z", createdBy: "t",
    updatedAt: "2026-12-16T00:00:00Z", updatedBy: "t", approvedAt: null, approvedBy: null, publishedAt: null, publishedBy: null, linkConfirmedUrl: null, linkConfirmedBy: null,
    linkConfirmedAt: null, linkConfirmedReportId: null, warningsAcknowledged: [], warningsAcknowledgedBy: null, warningsAcknowledgedAt: null, deletedAt: null, deletedBy: null,
    manualFields: [], linkConfirmedFileSha: null, linkConfirmedLaboratoryId: null, fileSha: "x", verificationDisabledAt: null, verificationDisabledBy: null, verificationDisabledReason: null,
    entryKind: "new_lot", identityResolutions: [], purityData: null, quantityData: null, removedItems: [], ...over,
  });
  const ctx = { product: PRODUCT, criteria: CRIT, labs: [], others: [], lots: [], today: "2026-12-16" };
  const qd = { components: [], measurements: [{ id: "q1", componentKey: null, sample: null, position: 1, printed: "10.84 mg", method: null, page: 1, source: "x", origin: "extracted" }], reportedTotal: null, notPerformed: null, located: "extracted" };
  const ext = { method: "rules", model: null, at: "", pageCount: 1, hasTextLayer: true, found: {}, missing: ["quantity result"], rejected: [], notes: [] };
  const r = v.validateRecord(rec({ quantityData: qd, quantityResult: "10.84 mg", quantityMg: 10.84, extraction: ext }), ctx);
  const qChecks = r.checks.filter((c) => c.key === "quantity");
  check("one quantity check even when 'quantity' is also a required test (the contradiction is gone)", qChecks.length === 1 && qChecks[0].status === "passed", J(qChecks));
  check("no 'Missing — quantity' advisory beside a passed quantity", !r.issues.some((i) => /missing_test_quantity|review_quantity/.test(i.code)));
  check("no stale 'not located' warning for a quantity entered since extraction", !r.issues.some((i) => i.code === "extraction_missing" && /quantity/.test(i.message)));
  const st = r.checks.find((c) => c.key === "sterility");
  check("a required test not on the record → review, 'not located' (never 'not performed')", st?.status === "requires_review" && /not located/.test(st.detail));
  check("check keys are unique (no duplicate list keys)", new Set(r.checks.map((c) => c.key)).size === r.checks.length);
  const legacy120 = crit.evaluateCriteria(rec({ quantityResult: "13.00 mg", quantityMg: 13 }), { ...CRIT[0], quantityMaxPercent: 120, requiredTests: [] }, "10mg").find((c) => c.key === "quantity");
  check("criteria: a legacy maximum gives review with the owner-review wording, never 'failed'", legacy120.status === "requires_review" && /owner review/.test(legacy120.detail));
  const noMax = crit.evaluateCriteria(rec({ quantityResult: "13.00 mg", quantityMg: 13 }), { ...CRIT[0], requiredTests: [] }, "10mg").find((c) => c.key === "quantity");
  check("criteria: the revised default (no maximum) passes 130%", noMax.status === "passed" && /no maximum/.test(noMax.detail));
  const blendRec = rec({ sizeLabel: "5mg / 5mg", quantityResult: "11.98 mg", quantityMg: 11.98 });
  check("criteria: a legacy single quantity on a blend strength is review, never pass/fail", crit.evaluateCriteria(blendRec, { ...CRIT[0], requiredTests: [] }, "5mg / 5mg").find((c) => c.key === "quantity").status === "requires_review");
  check("criteria: isBlendLabel", crit.isBlendLabel("5mg / 5mg") && crit.isBlendLabel("50mg / 10mg / 10mg") && !crit.isBlendLabel("10mg") && !crit.isBlendLabel("10 mg (renamed)"));
}

// ================================================================ 9. Layout
{
  const lines = lay.linesFromItems([[
    { str: "Test", x: 40, y: 700, width: 20, fontSize: 9 }, { str: "Method", x: 200, y: 700, width: 30, fontSize: 9 }, { str: "Result", x: 330, y: 700.5, width: 28, fontSize: 9 },
    { str: "Heavy", x: 40, y: 686, width: 25, fontSize: 9 }, { str: "Metals", x: 67, y: 686, width: 28, fontSize: 9 }, { str: "ICP-MS", x: 200, y: 686, width: 30, fontSize: 9 },
  ]]);
  check("layout: items on one baseline (±0.5) form one line; a wide gap starts a cell; a word space joins", J(lines.map((l) => l.cells.map((c) => c.text))) === J([["Test", "Method", "Result"], ["Heavy Metals", "ICP-MS"]]), J(lines.map((l) => l.cells.map((c) => c.text))));
  check("layout: text lines keep empty middle cells (column positions)", J(lay.linesFromText("a | | c")[0].cells.map((c) => [c.x, c.text])) === J([[0, "a"], [1, ""], [2, "c"]]));
}

console.log("\n=== Field-level expected vs actual (REPRESENTATIVE fixtures — not the audit PDFs) ===");
for (const r of table) console.log(`${r.ok ? "OK  " : "DIFF"} ${r.cert.padEnd(4)} ${r.name.padEnd(70)} expected ${J(r.expected)}  actual ${J(r.actual)}`);
console.log(`\n[REM-UNIT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (fail) console.log("FAILED: " + failed.join(" | "));
process.exit(fail ? 1 : 0);
