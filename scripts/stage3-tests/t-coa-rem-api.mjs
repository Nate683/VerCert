// LOCAL ONLY — Certificates Phase 1 REMEDIATION: API / workflow tests against the production build on
// http://localhost:3300 with the local test Postgres (snap_rem = snap_p1 + scripts/coa-remediation.mjs). Never production.
// Every certificate is a REPRESENTATIVE FIXTURE (rem-fixtures.mjs, positioned multi-page PDFs) uploaded through the real
// routes; no laboratory document is used. Records stay drafts (private) — nothing here publishes.
// Groups: AUTH · BLEND (catalog components, no assumed ratio, calculated total, no maximum) · DATES (ambiguous, lab
// order, conflict) · SAMPLES (per-sample judgment, underfill never averaged away) · LEGACY MAX (review, never fail) ·
// PURITY QUALIFIERS · LEDGER (removed findings stay removed; corrected findings kept; accept) · LIBRARY (custom test,
// alias, refusals, extraction picks it up without code changes) · PRIVACY · INVENTORY INDEPENDENCE
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf, CERT_A_PAGES, CERT_B_PAGES } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; failures.push(name); } console.log(`${ok ? "PASS" : "FAIL"}  [REM-API] ${name}${detail ? `  — ${String(detail).slice(0, 400)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const cookieFor = async (id, staff = false) => `vericert_customer_session=${await token(staff ? `${id}~2fa~${Date.now()}` : `${id}~s~${Date.now()}`)}`;
const COMMAND = await cookieFor("demo-command", true);
const BUYER = await cookieFor("demo-customer");
async function api(p, { method = "GET", body, cookie, form } = {}) {
  const res = await fetch(BASE + p, { method, redirect: "manual", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { action, ...extra } });
const edit = (id, fields) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { fields } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`, { cookie: COMMAND })).data.record;
const settings = (body, method = "POST", qs = "") => api(`/api/executive/certificates/settings${qs}`, { method, cookie: COMMAND, body });
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", cookie: COMMAND, form: f }); };
const search = async (s) => (await api(`/api/verify/search?q=${encodeURIComponent(s)}`)).data;
const check0 = (r, key) => r.checks.find((c) => c.key === key);
const inventoryFp = async () => (await one(`SELECT md5(coalesce((SELECT string_agg(to_jsonb(l)::text, '|' ORDER BY id) FROM inventory_lots l), '') || coalesce((SELECT string_agg(to_jsonb(s)::text, '|' ORDER BY strength_id) FROM strength_inventory s), '') || (SELECT count(*)::text FROM inventory_movements)) AS fp`)).fp;
const alertsFp = async () => (await one("SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) AS fp FROM lot_certificate_alerts a")).fp;

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const inv0 = await inventoryFp();
const alerts0 = await alertsFp();
const BLEND = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const KPV = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'kpv' AND active ORDER BY position LIMIT 1");
console.log(`fixtures: blend strength ${BLEND.label} (${BLEND.id}); KPV ${KPV.label} (${KPV.id}); tag ${tag}`);

// A small single-page fixture in the same positioned layout (tagged report / lot so it never collides).
const LABNAME = `Harbor Analytical ${tag}`;
const page = ({ report, released = "December 1, 2026", lot, sample = "KPV", amount = "10 mg", rows, extraHeader = [] }) => [[
  [[40, LABNAME, 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  [[40, "ISO/IEC 17025:2017 Accredited - Certificate #9911.02"]],
  { gap: 6 },
  [[40, "Report #:"], [120, report]],
  [[40, "Date Released:"], [120, released]],
  ...extraHeader,
  [[40, "Sample:"], [120, sample]],
  [[40, "Lot #:"], [120, lot]],
  [[40, "Amount:"], [120, amount]],
  { gap: 10 },
  ...rows,
]];
const vials = (purity, qty) => [
  [[40, "Test"], [150, "Method"], [260, "Vial 1"], [360, "Vial 2"], [460, "Vial 3"]],
  [[40, "Purity"], [150, "HPLC-UV/VIS"], ...purity.map((p, i) => [260 + i * 100, p])],
  [[40, "Quantity"], [150, "HPLC-UV/VIS"], ...qty.map((p, i) => [260 + i * 100, p])],
];

// =============================================================== AUTH (new settings surfaces)
{
  for (const m of ["GET", "DELETE"]) {
    const anon = await api("/api/executive/certificates/settings?alias=x", { method: m });
    const cust = await api("/api/executive/certificates/settings?alias=x", { method: m, cookie: BUYER });
    check(`AUTH: ${m} settings (testing library) refuses signed-out and customers (401)`, anon.status === 401 && cust.status === 401, `${anon.status}/${cust.status}`);
  }
  const cust = await api("/api/executive/certificates/settings", { method: "POST", cookie: BUYER, body: { kind: "test_definition", name: "X test", category: "physical", resultFormat: "text" } });
  check("AUTH: a customer can't add a custom test (401)", cust.status === 401);
}

// =============================================================== POLICY: the migrated default has no maximum
{
  const def = await one("SELECT quantity_min_percent, quantity_max_percent FROM coa_acceptance_criteria WHERE product_slug = '*'");
  check("POLICY: migrated default criteria — minimum 100%, NO maximum", Number(def.quantity_min_percent) === 100 && def.quantity_max_percent === null, JSON.stringify(def));
  const r = await settings({ kind: "criteria", productSlug: "*", applies: true, minPurityPercent: "99", quantityMinPercent: "100", quantityMaxPercent: "120", requiredTests: [] });
  check("POLICY: setting a quantity maximum is refused (400) with the owner-policy reason", r.status === 400 && /minimum only/.test(r.data?.error ?? ""), r.text);
  const ok = await settings({ kind: "criteria", productSlug: "*", applies: true, minPurityPercent: "99", quantityMinPercent: "100", quantityMaxPercent: null, requiredTests: [] });
  check("POLICY: saving the default without a maximum works", ok.status === 200 && ok.data.criteria.quantityMaxPercent === null, ok.text);
}

// =============================================================== BLEND — Certificate B (representative fixture)
let idB;
{
  const up = await upload(positionedPdf(CERT_B_PAGES, `B-${tag}`), { mode: "new_lot" });
  check("BLEND: Certificate B fixture uploads as a draft (201)", up.status === 201, up.text.slice(0, 300));
  idB = up.data.record.id;
  let r = up.data.record;
  check("BLEND: report number, release date → Date Issued, Date Tested left empty (not printed)", r.labReportId === "V260902-51 002" && r.issuedOn === "2026-09-25" && r.testedOn === null, `${r.labReportId} ${r.issuedOn} ${r.testedOn}`);
  check("BLEND: product matched to the blend (printed as two compound names)", r.productSlug === "cjc-1295-ipamorelin-blend", r.productSlug);
  check("BLEND: page references recorded for header fields", r.extraction.pages?.labReportId === 1, JSON.stringify(r.extraction.pages));
  const qd = r.quantityData;
  check("BLEND: both component measurements extracted (11.98 mg, 18.79 mg) as printed", qd && qd.measurements.length === 2 && qd.measurements.some((m) => m.printed.includes("11.98")) && qd.measurements.some((m) => m.printed.includes("18.79")), JSON.stringify(qd?.measurements));
  // The printed 20 mg is not the catalog strength (5mg / 5mg): no strength → no labeled quantities, and NO assumed ratio.
  if (r.strengthId !== BLEND.id) {
    check("BLEND: with the strength unresolved, no labeled quantity is invented (never 10/10 from '20 mg')", qd.components.every((c) => c.labeledMg === null || c.labeledSource !== "catalog") && !qd.components.some((c) => c.labeledMg === 10), JSON.stringify(qd.components));
    const qc = check0(r, "quantity");
    check("BLEND: quantity check is not a pass or a fail without labeled component quantities", qc && qc.status !== "passed" && qc.status !== "failed", JSON.stringify(qc));
    const e = await edit(idB, { strengthId: BLEND.id });
    check("BLEND: the blend strength is set", e.status === 200, e.text.slice(0, 200));
    r = await get(idB);
  }
  const comps = r.quantityData.components;
  check("BLEND: labeled component quantities come from the catalog (5 mg + 5 mg), labelled 'catalog'", comps.length === 2 && comps.every((c) => c.labeledMg === 5 && c.labeledSource === "catalog"), JSON.stringify(comps));
  check("BLEND: each measurement is tied to its catalog component", r.quantityData.measurements.every((m) => comps.some((c) => c.key === m.componentKey)), JSON.stringify(r.quantityData.measurements));
  const qc = check0(r, "quantity");
  check("BLEND: 11.98 mg and 18.79 mg against 5 mg each — passed (overfill is never a failure; no maximum)", qc?.status === "passed" && !/120/.test(qc.detail), JSON.stringify(qc));
  const pc = check0(r, "purity");
  check("BLEND: '>99.50%' meets the 99% minimum", pc?.status === "passed", JSON.stringify(pc));
  const keys = r.testResults.map((t) => t.key);
  check("BLEND: findings found on every page (identity p1, heavy metals/endotoxins/sterility p2, solvents/TFA p3)", ["heavy_metals", "endotoxins", "sterility", "residual_solvents", "tfa"].every((k) => keys.includes(k)), keys.join(","));
  const hm = r.testResults.find((t) => t.key === "heavy_metals");
  check("BLEND: heavy metals carry their 4 analytes with LOQs, page 2", hm?.analytes?.length === 4 && hm.page === 2 && hm.analytes.some((a) => a.name === "Mercury" && a.loq === "0.005"), JSON.stringify(hm));
  check("BLEND: residual solvents carry all 16 analytes", r.testResults.find((t) => t.key === "residual_solvents")?.analytes?.length === 16);
  check("BLEND: tests not on the certificate are absent (no fentanyl, bioburden), never a blank pass", !keys.includes("fentanyl") && !keys.includes("bioburden"));
  check("BLEND: purity and quantity are not duplicated as findings", !keys.includes("purity") && !keys.includes("quantity"));
  // Preview (private): the product-page projection carries the calculated total, labelled calculated.
  const pv = await api(`/api/executive/certificates/${idB}/preview`, { cookie: COMMAND });
  const rep = pv.data?.pdp ? [pv.data.pdp.current, ...pv.data.pdp.historical].filter(Boolean).flatMap((l) => l.reports).find((x) => x.id === idB) : null;
  const f = rep?.findings;
  check("PREVIEW: combined quantity 30.77 mg is present AND labelled calculated (same sample)", f?.quantity?.totals?.length === 1 && Math.abs(f.quantity.totals[0].mg - 30.77) < 0.001 && f.quantity.totals[0].calculated === true, JSON.stringify(f?.quantity));
  check("PREVIEW: components with catalog labeled quantities; measurements as printed", f?.quantity?.components?.every((c) => c.labeledMg === 5) && f.quantity.measurements.length === 2, JSON.stringify(f?.quantity?.components));
  check("PREVIEW: anonymous preview refused (401)", (await api(`/api/executive/certificates/${idB}/preview`)).status === 401);
}

// =============================================================== LEDGER — removed stays removed; corrected kept
{
  let r = await get(idB);
  const tests = r.testResults.filter((t) => t.key !== "tfa").map((t) => (t.key === "sterility" ? { ...t, result: "No growth after 14 days" } : t));
  const e = await edit(idB, { testResults: tests });
  check("LEDGER: removing the TFA finding and correcting sterility saves", e.status === 200, e.text.slice(0, 300));
  r = await get(idB);
  check("LEDGER: the removed extracted finding is in the removed-items ledger", (r.removedItems ?? []).some((x) => /tfa/.test(x.fingerprint ?? JSON.stringify(x))), JSON.stringify(r.removedItems));
  check("LEDGER: the edited extracted finding is marked corrected", r.testResults.find((t) => t.key === "sterility")?.corrected === true);
  const rx = await act(idB, "reextract");
  check("LEDGER: re-extraction runs", rx.status === 200, rx.text.slice(0, 200));
  r = await get(idB);
  check("LEDGER: re-extraction does NOT re-add the removed finding", !r.testResults.some((t) => t.key === "tfa"), r.testResults.map((t) => t.key).join(","));
  check("LEDGER: the skip is reported", (r.extraction.skippedRemoved ?? []).length > 0, JSON.stringify(r.extraction.skippedRemoved));
  check("LEDGER: the corrected finding keeps the administrator's value", r.testResults.find((t) => t.key === "sterility")?.result === "No growth after 14 days");
  const d = (r.extraction.discrepancies ?? []).find((x) => x.field.startsWith("finding:sterility"));
  check("LEDGER: the PDF's differing value is offered as a discrepancy (with its label)", Boolean(d) && /No Growth Detected/.test(d.extracted) && Boolean(d.label), JSON.stringify(r.extraction.discrepancies));
  if (d) {
    const a = await act(idB, "accept_extracted", { payload: { fields: [d.field] } });
    r = await get(idB);
    check("LEDGER: accepting it restores the printed value", a.status === 200 && r.testResults.find((t) => t.key === "sterility")?.result === "No Growth Detected", a.text.slice(0, 200));
  }
  check("LEDGER: the other findings were not duplicated by re-extraction", r.testResults.filter((t) => t.key === "heavy_metals").length === 1 && r.testResults.filter((t) => t.key === "residual_solvents").length === 1);
  const au = await q("SELECT details FROM coa_audit WHERE record_id = $1 AND details::text LIKE '%removedExtractedItems%'", [idB]);
  check("LEDGER: the removal is in the audit trail", au.length >= 1);
}

// =============================================================== DATES — Certificate A (4/11/2026 is ambiguous)
{
  const existing = await one("SELECT id FROM coa_laboratories WHERE name = 'Vanguard Laboratory'");
  const lab = existing
    ? (await settings({ kind: "lab", id: existing.id, name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: null })).data.lab
    : (await settings({ kind: "lab", name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: null })).data.lab;
  check("DATES: laboratory (fixture) present with no date order", Boolean(lab?.id) && !lab.dateOrder, JSON.stringify(lab));
  const up = await upload(positionedPdf(CERT_A_PAGES, `A-${tag}`), { mode: "new_lot" });
  check("DATES: Certificate A fixture uploads (201)", up.status === 201, up.text.slice(0, 300));
  const idA = up.data.record.id;
  let r = up.data.record;
  check("DATES: '4/11/2026' with no laboratory date order is NOT guessed — left empty", r.issuedOn === null, r.issuedOn);
  check("DATES: …and the reason is recorded", r.extraction.rejected.some((x) => /issue/i.test(x.field) && /ambiguous/i.test(x.reason)), JSON.stringify(r.extraction.rejected));
  const bad = await settings({ kind: "lab", id: lab.id, name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: "YMD" });
  check("DATES: an invalid date order is refused (400)", bad.status === 400);
  const set = await settings({ kind: "lab", id: lab.id, name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: "MDY" });
  check("DATES: laboratory date order set to month-first", set.status === 200 && set.data.lab.dateOrder === "MDY", set.text.slice(0, 200));
  await act(idA, "reextract");
  r = await get(idA);
  check("DATES: re-extracted with the laboratory's order → Date Issued 2026-04-11", r.issuedOn === "2026-04-11", r.issuedOn);
  check("SAMPLES: three purity results and three quantity results, one per vial", r.purityData?.measurements.length === 3 && r.quantityData?.measurements.length === 3 && new Set(r.quantityData.measurements.map((m) => m.sample)).size === 3, JSON.stringify(r.quantityData?.measurements));
  check("SAMPLES: KPV (single compound) — 11.05/11.32/11.17 mg each ≥ 10 mg → passed", check0(r, "quantity")?.status === "passed", JSON.stringify(check0(r, "quantity")));
  check("SAMPLES: no combined total is calculated for a single compound across vials", !(r.quantityData.measurements.length && JSON.stringify(r).includes("calculated total")));
  await settings({ kind: "lab", id: lab.id, name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: null });
}

// Conflicting labelled dates: two different "Date Released" values → neither is used.
{
  const up = await upload(positionedPdf(page({ report: `HA-${tag}-CF`, lot: `CF-${tag}`, released: "December 1, 2026", rows: vials([">99.80%", ">99.80%", ">99.80%"], ["11.0 mg", "11.1 mg", "11.2 mg"]), extraHeader: [[[40, "Issue Date:"], [120, "December 3, 2026"]]] }), `CF-${tag}`), { mode: "new_lot" });
  const r = up.data?.record;
  check("DATES: two different issue dates on one certificate → left empty for review (never one picked)", up.status === 201 && r.issuedOn === null && r.extraction.rejected.some((x) => /issue/i.test(x.field) && /conflict/i.test(x.reason)), JSON.stringify(r?.extraction?.rejected));
}

// =============================================================== SAMPLES — underfill is never averaged away
let idU;
{
  const up = await upload(positionedPdf(page({ report: `HA-${tag}-U`, lot: `U-${tag}`, rows: vials([">99.80%", ">99.80%", ">99.80%"], ["11.40 mg", "9.80 mg", "11.17 mg"]) }), `U-${tag}`), { mode: "new_lot" });
  check("SAMPLES: underfill fixture uploads", up.status === 201, up.text.slice(0, 200));
  idU = up.data.record.id;
  const r = up.data.record;
  const qc = check0(r, "quantity");
  check("SAMPLES: one vial at 9.80 mg (98%) fails although the average (10.79 mg) is above 10 mg", r.strengthId === KPV.id && qc?.status === "failed" && /9\.80/.test(qc.detail), JSON.stringify(qc));
  check("SAMPLES: no contradictory message (no 'within' / 'passed' wording beside the failure)", !/within|meets the minimum.*fail/i.test(qc?.detail ?? ""), qc?.detail);
}

// =============================================================== LEGACY MAX — flags for review, never fails
{
  await q("INSERT INTO coa_acceptance_criteria (product_slug, applies, min_purity_percent, quantity_min_percent, quantity_max_percent, required_tests, updated_at, updated_by) VALUES ('kpv', true, 99, 100, 120, '{}'::text[], now(), 'legacy-fixture') ON CONFLICT (product_slug) DO UPDATE SET quantity_max_percent = 120, quantity_min_percent = 100, min_purity_percent = 99, applies = true");
  const up = await upload(positionedPdf(page({ report: `HA-${tag}-O`, lot: `O-${tag}`, rows: vials([">99.80%", ">99.80%", ">99.80%"], ["13.50 mg", "11.20 mg", "11.10 mg"]) }), `O-${tag}`), { mode: "new_lot" });
  const r = up.data?.record;
  const qc = r && check0(r, "quantity");
  check("LEGACY MAX: 13.50 mg (135%) with a stored legacy 120% max → requires review, NOT failed", qc?.status === "requires_review" && /not a failure/i.test(qc.detail), JSON.stringify(qc));
  const keep = await settings({ kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: "99", quantityMinPercent: "100", quantityMaxPercent: "120", requiredTests: [] });
  check("LEGACY MAX: saving the product's criteria with its stored legacy maximum unchanged is allowed", keep.status === 200, keep.text.slice(0, 200));
  const raise = await settings({ kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: "99", quantityMinPercent: "100", quantityMaxPercent: "130", requiredTests: [] });
  check("LEGACY MAX: changing it to another maximum is refused (400)", raise.status === 400);
  const drop = await settings({ kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: "99", quantityMinPercent: "100", quantityMaxPercent: null, requiredTests: [] });
  check("LEGACY MAX: removing it is allowed", drop.status === 200 && drop.data.criteria.quantityMaxPercent === null);
  const r2 = await get(r.id);
  check("LEGACY MAX: after removal the same 135% vial passes", check0(r2, "quantity")?.status === "passed", JSON.stringify(check0(r2, "quantity")));
  await settings({ productSlug: "kpv" }, "DELETE", "?criteria=kpv");
}

// =============================================================== PURITY QUALIFIERS (through the editor)
{
  const cases = [["98.90%", "failed"], ["<99.00%", "failed"], ["99.00%", "passed"], [">99.50%", "passed"], [">98.50%", "requires_review"]];
  for (const [printed, want] of cases) {
    const e = await edit(idU, { purityResult: printed });
    const r = await get(idU);
    const pc = check0(r, "purity");
    check(`PURITY: '${printed}' against 99% → ${want}`, e.status === 200 && pc?.status === want, JSON.stringify(pc));
  }
  const r = await get(idU);
  check("PURITY: editing the single result on a record with structured data replaces it with one manual measurement", r.purityData?.measurements.length === 1 && r.purityData.measurements[0].origin === "manual" && r.purityData.measurements[0].printed === ">98.50%", JSON.stringify(r.purityData));
}

// =============================================================== LIBRARY — custom tests and aliases, no code change
{
  const NAME = `Peptide Aggregates ${tag}`;
  const up = await upload(positionedPdf(page({ report: `HA-${tag}-L`, lot: `L-${tag}`, rows: [...vials(["99.90%", "99.90%", "99.90%"], ["10.5 mg", "10.6 mg", "10.4 mg"]), [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, NAME], [200, "SEC-HPLC"], [330, "0.4%"]]] }), `L-${tag}`), { mode: "new_lot" });
  const idL = up.data.record.id;
  let r = up.data.record;
  check("LIBRARY: an unknown results row is reported as unrecognised — not silently dropped, not invented", (r.extraction.unrecognized ?? []).some((u) => u.name === NAME) && !r.testResults.some((t) => t.name === NAME), JSON.stringify(r.extraction.unrecognized));
  const lib0 = await settings(undefined, "GET");
  check("LIBRARY: GET lists the built-in library (Section 16) with categories and formats", lib0.status === 200 && lib0.data.categories.length === 7 && lib0.data.categories.every((c) => lib0.data.definitions.some((d) => d.category === c.key && d.builtin === true)), `${lib0.data?.definitions?.length} definitions`);
  const dupBuiltin = await settings({ kind: "test_definition", name: "Sterility", category: "microbiological", resultFormat: "qualitative" });
  check("LIBRARY: adding a test whose name is already recognised is refused (409)", dupBuiltin.status === 409, dupBuiltin.text.slice(0, 200));
  const editBuiltin = await settings({ kind: "test_definition", id: "sterility", name: "Sterility X", category: "microbiological", resultFormat: "qualitative" });
  check("LIBRARY: built-in tests can't be edited (400)", editBuiltin.status === 400);
  const badCat = await settings({ kind: "test_definition", name: "Zeta Thing", category: "nope", resultFormat: "text" });
  check("LIBRARY: an unknown category is refused (400)", badCat.status === 400);
  const add = await settings({ kind: "test_definition", name: NAME, category: "advanced", resultFormat: "numeric", methods: ["SEC-HPLC"], units: ["%"] });
  check("LIBRARY: custom test created with a stable custom_ id", add.status === 200 && /^custom_/.test(add.data.definition.id), add.text.slice(0, 300));
  const defId = add.data?.definition?.id;
  const aud = await one("SELECT count(*)::int AS n FROM coa_audit WHERE action LIKE 'test_definition%' AND details::text LIKE $1", [`%${defId}%`]);
  check("LIBRARY: the creation is audited", aud.n >= 1, JSON.stringify(aud));
  await act(idL, "reextract");
  r = await get(idL);
  const found = r.testResults.find((t) => t.definitionId === defId);
  check("LIBRARY: re-extraction now records it as a finding (no code change), category 'advanced', result as printed", Boolean(found) && found.result === "0.4%" && found.category === "advanced" && !(r.extraction.unrecognized ?? []).some((u) => u.name === NAME), JSON.stringify(found));
  const ALIAS = `Aggregate Content ${tag}`;
  const al = await settings({ kind: "test_alias", alias: ALIAS, definitionId: defId });
  check("LIBRARY: alias added to the custom test", al.status === 200, al.text.slice(0, 200));
  const al2 = await settings({ kind: "test_alias", alias: ALIAS, definitionId: "sterility" });
  check("LIBRARY: the same alias can't point to a second test (409)", al2.status === 409);
  const al3 = await settings({ kind: "test_alias", alias: "Bacterial Endotoxins", definitionId: defId });
  check("LIBRARY: a built-in test's name can't be taken as an alias (409)", al3.status === 409);
  const al4 = await settings({ kind: "test_alias", alias: `Weird ${tag}`, definitionId: "no_such_test" });
  check("LIBRARY: an alias to an unknown test is refused (400)", al4.status === 400);
  const lib1 = await settings(undefined, "GET");
  check("LIBRARY: GET shows the custom test and its alias", lib1.data.definitions.some((d) => d.id === defId) && lib1.data.customAliases.some((a) => a.alias === ALIAS));
  const up2 = await upload(positionedPdf(page({ report: `HA-${tag}-L2`, lot: `L2-${tag}`, rows: [...vials(["99.90%", "99.90%", "99.90%"], ["10.5 mg", "10.6 mg", "10.4 mg"]), [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, ALIAS], [200, "SEC-HPLC"], [330, "0.6%"]]] }), `L2-${tag}`), { mode: "new_lot" });
  check("LIBRARY: a certificate printing the alias maps to the custom test", up2.data?.record?.testResults?.some((t) => t.definitionId === defId && t.result === "0.6%"), JSON.stringify(up2.data?.record?.testResults));
  const del = await settings(undefined, "DELETE", `?alias=${encodeURIComponent(ALIAS)}`);
  const del2 = await settings(undefined, "DELETE", `?alias=${encodeURIComponent(ALIAS)}`);
  const delBuiltin = await settings(undefined, "DELETE", `?alias=${encodeURIComponent("Bacterial Endotoxins")}`);
  check("LIBRARY: an added alias can be removed; removing it again → 404; a built-in name can't be removed (404)", del.status === 200 && del2.status === 404 && delBuiltin.status === 404, `${del.status}/${del2.status}/${delBuiltin.status}`);
}

// =============================================================== PRIVACY + INDEPENDENCE
{
  const recs = await q("SELECT id, approval_status, public_visibility, published_at FROM coa_records WHERE lab_report_id LIKE $1 OR lab_report_id IN ('V260902-51 002', 'V260211-4 016')", [`HA-${tag}-%`]);
  check("PRIVACY: every fixture record is an unpublished, hidden draft", recs.length >= 6 && recs.every((x) => x.published_at === null && x.public_visibility === "hidden"), JSON.stringify(recs.map((x) => [x.approval_status, x.public_visibility, x.published_at])));
  const s = await search(`U-${tag}`);
  check("PRIVACY: public search finds none of them", !(s?.groups ?? []).length);
  check("INDEPENDENCE: inventory (lots, per-strength stock, movements) unchanged by every certificate action", (await inventoryFp()) === inv0);
  check("INDEPENDENCE: lot_certificate_alerts untouched by draft certificate work", (await alertsFp()) === alerts0);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) console.log("FAILURES:\n  " + failures.join("\n  "));
await pool.end();
process.exit(fail ? 1 : 0);
