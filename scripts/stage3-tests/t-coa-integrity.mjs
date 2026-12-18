// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 8: laboratory-findings integrity gaps not covered by the
// other suites, through the real routes on the local production build (fresh snap_rem). Representative fixture only.
//   I1  a 125-analyte residual-solvents panel over three pages (above the OLD silent 80-analyte cut) is extracted whole
//   I2  …survives an editor save unchanged (the old save cut analytes to 80 silently) and re-extraction (no duplicates)
//   I3  ND stays ND (no number, never a pass); a detected value with an LOQ never gets the LOQ as its limit
//   I4  review status is VeriCert's: marking reviewed changes no laboratory status / result
//   I5  an unknown finding stays visible (reported as unrecognised) — never dropped, never invented
//   I6  the private preview keeps ND as "ND" and the LOQ as a detection limit
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const one = async (t, p) => (await pool.query(t, p)).rows[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [INTEGRITY] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(p) { const s = `${p}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COMMAND }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { action, ...extra } });
const edit = (id, fields) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { fields } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`)).data.record;

await pool.query("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const N = 125;
const name = (i) => `Solvent ${String(i).padStart(3, "0")}`;
const value = (i) => (i === 7 ? "<LOQ" : i === 8 ? "12.1" : "ND");
const row = (i) => [[60, name(i)], [200, "3.7"], [330, value(i)]];
const header = () => [[[40, `Integrity Lab ${tag}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]], [[40, "Report #:"], [120, `IN-${tag}`]], { gap: 6 }];
const idx = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const pages = [
  [...header(),
    [[40, "Date Released:"], [120, "December 1, 2026"]], [[40, "Sample:"], [120, "KPV"]], [[40, "Lot #:"], [120, `IN-${tag}-LOT`]], [[40, "Amount:"], [120, "10 mg"]],
    { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]],
    [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
    [[40, "Zeta Potential"], [200, "DLS"], [330, "-32 mV"]],
    [[40, "Residual Solvents Analysis"], [200, "GC-MS"]],
    [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]],
    ...idx(1, 35).map(row)],
  [...header(), [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]], ...idx(36, 80).map(row)],
  [...header(), [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]], ...idx(81, N).map(row)],
];
const f = new FormData();
f.set("file", new Blob([positionedPdf(pages, `IN-${tag}`)], { type: "application/pdf" }), "fixture.pdf"); f.set("mode", "new_lot");
const up = await api("/api/executive/certificates", { method: "POST", form: f });
check("SETUP: three-page fixture uploads", up.status === 201, up.text.slice(0, 200));
const id = up.data.record.id;
let r = up.data.record;
const rs = (rec) => rec.testResults.find((t) => t.key === "residual_solvents");

// I1
const a1 = rs(r)?.analytes ?? [];
check(`I1: all ${N} analytes extracted across three pages (old cap: 80, silently)`, a1.length === N, String(a1.length));
check("I1: in printed order, none duplicated", a1.map((a) => a.name).join("|") === idx(1, N).map(name).join("|"), a1.slice(0, 3).map((a) => a.name).join(","));
check("I1: each analyte keeps its page", a1.find((a) => a.name === name(1))?.page === 1 && a1.find((a) => a.name === name(50))?.page === 2 && a1.find((a) => a.name === name(N))?.page === 3, `${a1.find((a) => a.name === name(50))?.page}`);

// I3
const nd = a1.filter((a) => a.result === "ND");
check(`I3: ${N - 2} ND analytes stay 'ND' with no number`, nd.length === N - 2 && nd.every((a) => a.numeric === null || a.numeric === undefined), String(nd.length));
const det = a1.find((a) => a.name === name(8));
check("I3: a detected 12.1 with LOQ 3.7 keeps LOQ as the LOQ and NO limit", det?.result === "12.1" && det?.loq === "3.7" && !det?.limit, JSON.stringify(det));
const lq = a1.find((a) => a.name === name(7));
check("I3: '<LOQ' is kept as printed (never a number, never zero)", lq?.result === "<LOQ" && lq?.numeric == null, JSON.stringify(lq));
check("I3: the panel is not marked passed from NDs alone (no printed status)", rs(r)?.status !== "passed", rs(r)?.status);

// I5
const unknownVisible = r.testResults.some((t) => /zeta/i.test(t.name)) || (r.extraction.unrecognized ?? []).some((u) => /zeta/i.test(u.name));
check("I5: the unknown finding 'Zeta Potential' is visible (finding or unrecognised for review), not dropped", unknownVisible, JSON.stringify(r.extraction.unrecognized ?? []));
check("I5: …and never given an invented status", !r.testResults.some((t) => /zeta/i.test(t.name) && t.status === "passed"));

// I2 — editor save round trip, then re-extraction
const saved = await edit(id, { testResults: r.testResults });
check("I2: saving the record's own findings back through the editor succeeds", saved.status === 200, saved.text.slice(0, 200));
r = await get(id);
check(`I2: after the save all ${N} analytes remain (old save: cut to 80 silently)`, rs(r)?.analytes?.length === N, String(rs(r)?.analytes?.length));
await act(id, "reextract");
r = await get(id);
check(`I2: after re-extraction: one residual-solvents finding with ${N} analytes`, r.testResults.filter((t) => t.key === "residual_solvents").length === 1 && rs(r)?.analytes?.length === N, String(rs(r)?.analytes?.length));

// I4 — review status is VeriCert's, laboratory statuses untouched
const before = JSON.stringify(r.testResults.map((t) => [t.key, t.status, t.reportedStatus ?? null, t.result]));
const mr = await act(id, "mark_reviewed");
r = await get(id);
const after = JSON.stringify(r.testResults.map((t) => [t.key, t.status, t.reportedStatus ?? null, t.result]));
check("I4: marking reviewed sets VeriCert's review status", mr.status === 200 && r.reviewStatus === "reviewed", `${mr.status} ${r.reviewStatus}`);
check("I4: …and changes no laboratory status, printed status or result", before === after);

// I6 — preview
const pv = await api(`/api/executive/certificates/${id}/preview`);
const rep = pv.data?.pdp ? [pv.data.pdp.current, ...(pv.data.pdp.historical ?? [])].filter(Boolean).flatMap((l) => l.reports).find((x) => x.id === id) : null;
const pvJson = JSON.stringify(rep ?? pv.data ?? {});
check("I6: preview available (private)", pv.status === 200, String(pv.status));
const pvRs = JSON.stringify(rep?.findings ?? {});
check("I6: the preview carries the panel's ND results as 'ND' (never 0)", /"ND"/.test(pvRs) && !/"result":"0"/.test(pvRs), pvRs.slice(0, 200));
check("I6: the preview never presents the LOQ as a limit", !/"limit":"3\.7"/.test(pvJson));
check("PRIVACY: nothing was published", Number((await one("SELECT count(*)::int AS n FROM coa_records WHERE lab_report_id LIKE $1 AND published_at IS NOT NULL", [`IN-${tag}%`])).n) === 0);

console.log(`\n[INTEGRITY] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
