// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 8: no silent loss of analytes across pages. Pure: no
// database, no network.   node --import ./ts-hooks.mjs t-coa-continuation-unit.mjs
// Found by t-coa-integrity.mjs run 1 (2026-12-17): a panel continued on the next page lost every later row silently.
import { positionedPdf } from "./rem-fixtures.mjs";
const ex = await import("@/lib/coa/extract");
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [CONT-UNIT] ${n}${d ? `  — ${d}` : ""}`); };
const name = (i) => `Solvent ${String(i).padStart(3, "0")}`;
const row = (i, v = "ND") => [[60, name(i)], [200, "3.7"], [330, v]];
const idx = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const header = () => [[[40, "Probe Lab", 12], [400, "CERTIFICATE OF ANALYSIS", 10]], [[40, "Report #:"], [120, "PR-1"]], { gap: 6 }];
const AH = [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]];
const p1 = (title, n = 5) => [...header(), [[40, "Sample:"], [120, "KPV"]], { gap: 10 }, [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, title], [200, "GC-MS"]], AH, ...idx(1, n).map((i) => row(i))];
const run = async (pages) => { const insp = await ex.inspectPdf(new Uint8Array(positionedPdf(pages, "cont"))); return ex.extractCertificate(insp.text, insp.pageCount, insp.hasTextLayer, { lines: insp.lines }); };
const analytes = (out, key) => out.tests.find((t) => t.key === key)?.analytes ?? [];
const unrec = (out) => (out.report.unrecognized ?? []).map((u) => u.name);

// 1. Repeated analyte header → the rows continue the same finding.
let out = await run([p1("Residual Solvents Analysis"), [...header(), AH, ...idx(6, 10).map((i) => row(i, i === 8 ? "12.1" : "ND"))]]);
let a = analytes(out, "residual_solvents");
check("repeated header: one residual-solvents finding with all 10 analytes in order", out.tests.filter((t) => t.key === "residual_solvents").length === 1 && a.map((x) => x.name).join() === idx(1, 10).map(name).join(), a.map((x) => x.name).join());
check("repeated header: page-2 analytes keep page 2 and their values", a.find((x) => x.name === name(8))?.page === 2 && a.find((x) => x.name === name(8))?.result === "12.1");
check("repeated header: the page header lines are not analytes", !a.some((x) => /Probe Lab|Report/.test(x.name)));

// 2. Three pages, 125 analytes.
out = await run([p1("Residual Solvents Analysis", 35), [...header(), AH, ...idx(36, 80).map((i) => row(i))], [...header(), AH, ...idx(81, 125).map((i) => row(i))]]);
check("125 analytes over three pages: all kept", analytes(out, "residual_solvents").length === 125, String(analytes(out, "residual_solvents").length));

// 3. No header on the continuation page → visible for review (unrecognised), never attached by guess, never dropped.
out = await run([p1("Residual Solvents Analysis"), [...header(), ...idx(6, 10).map((i) => row(i))]]);
check("headerless continuation: the first page's 5 analytes stay on the finding", analytes(out, "residual_solvents").length === 5);
check("headerless continuation: the 5 later rows are listed as unrecognised (visible), with their page", idx(6, 10).every((i) => unrec(out).includes(name(i))) && (out.report.unrecognized ?? []).every((u) => u.page === 2), unrec(out).join(","));
check("headerless continuation: page header lines are not listed", !unrec(out).some((n) => /Probe Lab|Report/.test(n)));

// 4. A new results table on the next page ends the panel (no carry into it).
out = await run([p1("Residual Solvents Analysis"), [...header(), [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, "Bacterial Endotoxins"], [200, "LAL"], [330, "<5.00 EU/mg"]], AH, ...idx(6, 7).map((i) => row(i))]]);
check("new table on page 2: the panel isn't continued into it", analytes(out, "residual_solvents").length === 5, String(analytes(out, "residual_solvents").length));
// Run 1 expected "unrecognised" here; the probe showed the rows were in fact LOST (a duplicate Endotoxins finding that
// held them was skipped by the gate). Fixed in extract.ts (duplicate's analytes merged). The rows now sit under the
// finding row they are printed beneath — the existing look-back rule — so the requirement checked is "visible".
const everywhere = (o) => [...o.tests.flatMap((t) => (t.analytes ?? []).map((x) => `${t.key}:${x.name}`)), ...unrec(o).map((n) => `unrecognised:${n}`)];
check("new table on page 2: the later analyte rows are visible (under the finding above them, or unrecognised) — never lost", idx(6, 7).every((i) => everywhere(out).some((e) => e.endsWith(`:${name(i)}`)) && !everywhere(out).includes(`residual_solvents:${name(i)}`)), everywhere(out).join(","));
check("new table on page 2: each later row appears exactly once", idx(6, 7).every((i) => everywhere(out).filter((e) => e.endsWith(`:${name(i)}`)).length === 1));

// 5. Analytes under a test the library doesn't know → unrecognised, visible.
out = await run([p1("Volatile Organics Screen")]);
check("unknown test: its 5 analyte rows are listed as unrecognised", idx(1, 5).every((i) => unrec(out).includes(name(i))), unrec(out).join(","));
check("unknown test: no finding invented for it", !out.tests.some((t) => /volatile/i.test(t.name)));

console.log(`\n[CONT-UNIT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
