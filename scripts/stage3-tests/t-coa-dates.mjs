// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 5: Vanguard month-first (MDY) date order, through the
// real routes on the local production build (fresh snap_rem). The owner authorized MDY for Vanguard; it is set here on
// the LOCAL fixture laboratory only — production laboratory settings are never touched. Representative fixtures.
//   D1  Vanguard MDY: "9/25/2026" → 2026-09-25 (unambiguous; the setting can't reinterpret it)
//   D2  Vanguard MDY: "4/11/2026" → 2026-04-11
//   D3  Date Tested stays independent of Date Issued (resolved separately, never copied)
//   D4  conflicting issue dates under MDY → left empty for review, the conflict listed
//   D5  an UNCONFIGURED laboratory never inherits Vanguard's order ("4/11/2026" stays empty)
//   D6  a document naming two registered laboratories gets no laboratory order
//   D7  the other laboratory's setting is unchanged by Vanguard's
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const one = async (t, p) => (await pool.query(t, p)).rows[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [DATES] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(p) { const s = `${p}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COMMAND }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const settings = (body) => api("/api/executive/certificates/settings", { method: "POST", body });
const upload = async (pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); f.set("mode", "new_lot"); return api("/api/executive/certificates", { method: "POST", form: f }); };

await pool.query("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const lab = async (name, dateOrder) => {
  const existing = await one("SELECT id FROM coa_laboratories WHERE name = $1", [name]);
  return (await settings({ kind: "lab", ...(existing ? { id: existing.id } : {}), name, verificationHosts: [], accreditationNote: "", dateOrder })).data.lab;
};
const VG = await lab("Vanguard Laboratory", "MDY");
const OTHER = await lab(`Unconfigured Lab ${tag}`, null);
check("SETUP: Vanguard (local fixture laboratory) set to MDY", VG?.dateOrder === "MDY", JSON.stringify(VG));
check("D7: the other laboratory has no date order after Vanguard's was set", OTHER && !OTHER.dateOrder && !(await one("SELECT date_order FROM coa_laboratories WHERE id = $1", [OTHER.id])).date_order);

let n = 0;
const doc = (labName, lines, extraLab = null) => positionedPdf([[
  [[40, labName, 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  ...(extraLab ? [[[40, `Reference method from ${extraLab}`]]] : []),
  { gap: 6 },
  [[40, "Report #:"], [120, `DT-${tag}-${++n}`]],
  ...lines,
  [[40, "Sample:"], [120, "KPV"]],
  [[40, "Lot #:"], [120, `DT-${tag}-L${n}`]],
  [[40, "Amount:"], [120, "10 mg"]],
  { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
]], `${tag}-${n}`);
const rec = async (pdf) => { const u = await upload(pdf); if (u.status !== 201) throw new Error(u.text); return u.data.record; };

// D1 / D2
let r = await rec(doc("Vanguard Laboratory", [[[40, "Date Released:"], [120, "9/25/2026"]]]));
check("D1: Vanguard MDY — '9/25/2026' → 2026-09-25", r.issuedOn === "2026-09-25", r.issuedOn);
r = await rec(doc("Vanguard Laboratory", [[[40, "Date Released:"], [120, "4/11/2026"]]]));
check("D2: Vanguard MDY — '4/11/2026' → 2026-04-11 (not 4 November)", r.issuedOn === "2026-04-11", r.issuedOn);
check("D2: the extraction says the order came from the laboratory's setting", JSON.stringify(r.extraction.dateCandidates ?? []).includes("laboratory's setting (MDY)"), JSON.stringify(r.extraction.dateCandidates));
check("D3: no Date Tested printed → Date Tested stays empty (never copied from Date Issued)", r.testedOn === null, r.testedOn);

// D3 — both printed, different, each resolved independently
r = await rec(doc("Vanguard Laboratory", [[[40, "Date Tested:"], [120, "4/8/2026"]], [[40, "Date Released:"], [120, "4/11/2026"]]]));
check("D3: Date Tested '4/8/2026' → 2026-04-08 and Date Issued '4/11/2026' → 2026-04-11, independently", r.testedOn === "2026-04-08" && r.issuedOn === "2026-04-11", `${r.testedOn} ${r.issuedOn}`);

// D4 — conflicting issue dates
r = await rec(doc("Vanguard Laboratory", [[[40, "Date Released:"], [120, "4/11/2026"]], [[40, "Issue Date:"], [120, "2026-11-04"]]]));
check("D4: '4/11/2026' (MDY → 11 April) vs '2026-11-04' printed → Date Issued left empty", r.issuedOn === null, r.issuedOn);
check("D4: …and the conflict is listed for the administrator's review", r.extraction.rejected.some((x) => /issue/i.test(x.field) && /conflict/i.test(x.reason)), JSON.stringify(r.extraction.rejected));
r = await rec(doc("Vanguard Laboratory", [[[40, "Date Released:"], [120, "4/11/2026"]], [[40, "Issue Date:"], [120, "2026-04-11"]]]));
check("D4: agreeing dates (MDY 4/11 and 2026-04-11) are not a conflict", r.issuedOn === "2026-04-11", r.issuedOn);

// D5 — an unconfigured laboratory
r = await rec(doc(`Unconfigured Lab ${tag}`, [[[40, "Date Released:"], [120, "4/11/2026"]]]));
check("D5: an unconfigured laboratory's '4/11/2026' is NOT read month-first — left empty", r.issuedOn === null, r.issuedOn);
check("D5: …with the reason recorded (ambiguous day/month order)", r.extraction.rejected.some((x) => /issue/i.test(x.field) && /ambiguous/i.test(x.reason)), JSON.stringify(r.extraction.rejected));
r = await rec(doc(`Unregistered Lab ${tag}`, [[[40, "Date Released:"], [120, "4/11/2026"]]]));
check("D5: a laboratory that isn't registered at all doesn't inherit it either", r.issuedOn === null, r.issuedOn);
r = await rec(doc(`Unconfigured Lab ${tag}`, [[[40, "Date Released:"], [120, "9/25/2026"]]]));
check("D5: an unconfigured laboratory's unambiguous '9/25/2026' still reads as 2026-09-25 (no order needed)", r.issuedOn === "2026-09-25", r.issuedOn);

// D6 — two registered laboratories named
r = await rec(doc(`Unconfigured Lab ${tag}`, [[[40, "Date Released:"], [120, "4/11/2026"]]], "Vanguard Laboratory"));
check("D6: a document naming both laboratories gets no laboratory order (left empty)", r.issuedOn === null, r.issuedOn);

// D8 (added 2026-12-18, owner Decision 2: "missing dates are never fabricated") — a Vanguard (MDY) document that prints
// NO date at all, and one whose Date Released is not a date: both dates stay empty, nothing is taken from the upload
// time, the file or the other date, and the administrator is told the date wasn't found / wasn't readable.
r = await rec(doc("Vanguard Laboratory", []));
check("D8: no date printed (Vanguard, MDY) → Date Issued and Date Tested both stay empty", r.issuedOn === null && r.testedOn === null, `${r.issuedOn} / ${r.testedOn}`);
const listed = (x) => JSON.stringify([...(x.extraction?.missing ?? []), ...(x.extraction?.rejected ?? []), ...(x.extraction?.notes ?? [])]);
check("D8: …and the missing issue date is reported to the administrator (not silently blank)", /issuedOn|issue date|date issued|date released/i.test(listed(r)), listed(r).slice(0, 300));
r = await rec(doc("Vanguard Laboratory", [[[40, "Date Released:"], [120, "Pending QA"]]]));
check("D8: a Date Released that isn't a date ('Pending QA') → Date Issued stays empty (nothing invented)", r.issuedOn === null && r.testedOn === null, `${r.issuedOn} / ${r.testedOn}`);

// Leave the local fixture laboratory as found by the other suites (REM-API sets / clears it itself).
await lab("Vanguard Laboratory", null);
check("PRIVACY: nothing was published", Number((await one("SELECT count(*)::int AS n FROM coa_records WHERE lab_report_id LIKE $1 AND published_at IS NOT NULL", [`DT-${tag}-%`])).n) === 0);
console.log(`\n[DATES] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
