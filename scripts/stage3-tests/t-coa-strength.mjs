// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 3 / 0.1: strength-association integrity, SERVER-SIDE.
// Drives the real routes on the local production build (localhost:3300, fresh snap_rem). Representative fixtures only;
// nothing is ever published (every publish attempt must be refused). Each case first makes EVERY OTHER gate pass
// (laboratory, confirmed link, review, acknowledgments), so a successful approval could only come from the strength path.
//   S1  blend printed "20 mg" + catalog strength "5mg / 5mg" (sum 10 mg) — genuine conflict
//   S2  single compound printed "20 mg" + catalog "10mg" — genuine conflict; never auto-associated
//   S3  extraction candidate genuinely wrong (the PDF's strength line says 10 mg) — legitimate correction allowed
//   S4  equivalent notation ("10.0 mg" vs "10mg", "10000 mcg") — not a conflict
//   S5  no compatible catalog strength — findings still extracted and reviewable
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 4 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [STRENGTH] ${n}${d ? `  — ${String(d).slice(0, 400)}` : ""}`); };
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
const upload = async (pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); f.set("mode", "new_lot"); return api("/api/executive/certificates", { method: "POST", form: f }); };
const codes = (r, level = "error") => r.issues.filter((i) => i.level === level).map((i) => i.code);

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const HOST = `verify.strength-${tag.toLowerCase()}.test`;
const LAB = (await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "lab", name: `Strength Lab ${tag}`, verificationHosts: [HOST], accreditationNote: "" } })).data.lab;
const BLEND = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const CJC = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'cjc-1295-no-dac' AND active ORDER BY position LIMIT 1");
const KPV = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'kpv' AND active ORDER BY position LIMIT 1");
const doc = ({ n, sample, amount, extra = [], rows = [] }) => positionedPdf([[
  [[40, `Strength Lab ${tag}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  { gap: 6 },
  [[40, "Report #:"], [120, `SL-${tag}-${n}`]],
  [[40, "Date Released:"], [120, "December 1, 2026"]],
  [[40, "Date Tested:"], [120, "November 28, 2026"]],
  [[40, "Sample:"], [120, sample]],
  [[40, "Lot #:"], [120, `SL-${tag}-LOT${n}`]],
  ...(amount ? [[[40, "Amount:"], [120, amount]]] : []),
  ...extra,
  { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
  ...rows,
  [[40, "Appearance"], [200, "Visual"], [330, "White lyophilized powder"]],
]], `${tag}-${n}`);
// Everything except the strength: laboratory, link (confirmed), review, warnings acknowledged.
async function readyAllButStrength(id) {
  const url = `https://${HOST}/verify/${randomUUID()}`;
  await edit(id, { laboratoryId: LAB.id, verificationUrl: url });
  await act(id, "mark_reviewed");
  const c = await act(id, "confirm_link", { url });
  return c.status;
}
async function ack(id) { const r = await get(id); if (r.unacknowledged?.length) await act(id, "acknowledge_warnings", { reason: "reviewed against the PDF" }); }

// ---------------------------------------------------------------- S1 blend 20 mg vs 5mg / 5mg
{
  const up = await upload(doc({ n: 1, sample: "CJC-1295 no DAC/Ipamorelin", amount: "20 mg", rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "CJC-1295 no DAC: 11.98 mg"]], [[330, "Ipamorelin: 18.79 mg"]]] }));
  const id = up.data.record.id; let r = up.data.record;
  check("S1: printed 20 mg is NOT auto-associated with the 5mg / 5mg blend strength", r.productSlug === "cjc-1295-ipamorelin-blend" && r.strengthId === null, `${r.productSlug} ${r.strengthId}`);
  check("S1: approval refused while no strength is chosen (server)", (await act(id, "approve")).status === 422);
  const e = await edit(id, { strengthId: BLEND.id });
  check("S1: an administrator CAN select the 5mg / 5mg strength through the API (draft edit)", e.status === 200, e.text.slice(0, 200));
  console.log(`  link confirm status: ${await readyAllButStrength(id)}`);
  r = await get(id);
  check("S1: the documented conflict is a hard error (identity_strength)", codes(r).includes("identity_strength"), JSON.stringify(codes(r)));
  check("S1: it is the ONLY remaining hard error (so the test isolates the strength gate)", codes(r).length === 1 || codes(r).every((c) => c === "identity_strength" || c.startsWith("strength_")), JSON.stringify(codes(r)));
  await ack(id);
  const a1 = await act(id, "approve");
  check("S1: approval refused with the conflict open (server)", a1.status === 422 && JSON.stringify(a1.data).includes("identity_strength"), a1.text.slice(0, 200));
  const rd = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "documented_association", note: "Owner says it is fine" } });
  check("S1: a 'documented association' can't clear a genuine strength conflict (server)", rd.status >= 400, `${rd.status} ${rd.text.slice(0, 200)}`);
  const ri = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "extraction_incorrect", note: "extraction wrong" } });
  check("S1: 'extraction incorrect' without the PDF's actual strength can't clear it (server)", ri.status >= 400, `${ri.status} ${ri.text.slice(0, 200)}`);
  const rw = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "extraction_incorrect", note: "the PDF says 10 mg", correctedValue: "5mg / 5mg" } });
  check("S1: a 'corrected' strength the PDF doesn't print is refused (server)", rw.status >= 400, `${rw.status} ${rw.text.slice(0, 200)}`);
  await ack(id);
  const a2 = await act(id, "approve");
  check("S1: approval still refused after every resolution attempt (server)", a2.status === 422, `${a2.status} ${a2.text.slice(0, 200)}`);
  const p = await act(id, "publish");
  check("S1: publication refused (server)", p.status >= 400 && !(await get(id)).isPublished, `${p.status}`);
  r = await get(id);
  check("S1: no ratio from the printed 20 mg — components come only from the catalog (5 + 5) and are not 10/10", r.quantityData?.components.every((c) => c.labeledMg === 5 && c.labeledSource === "catalog"), JSON.stringify(r.quantityData?.components));
  // An attempt to sneak a different labeled quantity through the client as "catalog".
  const forged = { ...r.quantityData, components: r.quantityData.components.map((c) => ({ ...c, labeledMg: 10 })) };
  await edit(id, { quantityData: forged });
  r = await get(id);
  check("S1: a client-sent labeled quantity marked 'catalog' is ignored (re-derived from the catalog)", r.quantityData.components.every((c) => c.labeledMg === 5), JSON.stringify(r.quantityData.components));
  globalThis.S1 = id;
}

// ---------------------------------------------------------------- S2 single compound 20 mg vs 10mg
{
  const up = await upload(doc({ n: 2, sample: "CJC-1295 (No DAC)", amount: "20 mg", rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "20.41 mg"]]] }));
  const id = up.data.record.id; let r = up.data.record;
  check("S2: printed 20 mg is NOT auto-associated with the 10mg strength", r.productSlug === "cjc-1295-no-dac" && r.strengthId === null, `${r.productSlug} ${r.strengthId}`);
  await edit(id, { strengthId: CJC.id });
  await readyAllButStrength(id); await ack(id);
  r = await get(id);
  check("S2: manual 10mg selection leaves the conflict as a hard error", codes(r).includes("identity_strength"), JSON.stringify(codes(r)));
  const rd = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "documented_association", note: "supplier relabelled" } });
  check("S2: documented association refused for a strength conflict (server)", rd.status >= 400, `${rd.status}`);
  await ack(id);
  check("S2: approval refused (server)", (await act(id, "approve")).status === 422);
  check("S2: publication refused (server)", (await act(id, "publish")).status >= 400);
}

// ---------------------------------------------------------------- S3 extraction candidate wrong — legitimate correction
{
  // The PDF prints the real label claim ("Label Claim: 10 mg") and, earlier, a sample-mass line the extraction may take.
  const up = await upload(doc({ n: 3, sample: "KPV", amount: "25 mg", extra: [[[40, "Label Claim:"], [120, "10 mg"]]], rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.44 mg"]]] }));
  const id = up.data.record.id; let r = up.data.record;
  console.log(`  S3 extracted strength: ${JSON.stringify(r.extraction.found.strength)}`);
  await edit(id, { strengthId: KPV.id });
  await readyAllButStrength(id); await ack(id);
  r = await get(id);
  const hadConflict = codes(r).includes("identity_strength");
  console.log(`  S3 conflict raised: ${hadConflict}`);
  if (hadConflict) {
    const bad = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "extraction_incorrect", note: "wrong line", correctedValue: "12 mg" } });
    check("S3: a corrected value not printed in the PDF is refused", bad.status >= 400, `${bad.status}`);
    const good = await act(id, "resolve_identity", { payload: { code: "identity_strength", resolution: "extraction_incorrect", note: "Amount is the sample mass; the label claim reads 10 mg", correctedValue: "10 mg" } });
    check("S3: the PDF's own compatible strength ('Label Claim: 10 mg') resolves it as an extraction correction", good.status === 200, `${good.status} ${good.text.slice(0, 200)}`);
    await ack(id);
    r = await get(id);
    check("S3: after the correction no strength error remains; the resolution is recorded with the corrected value", !codes(r).includes("identity_strength") && r.identityResolutions.some((x) => x.code === "identity_strength" && x.correctedValue === "10 mg"), JSON.stringify(r.identityResolutions));
    const ap = await act(id, "approve");
    check("S3: approval now succeeds (strength legitimately resolved; nothing else open)", ap.status === 200, `${ap.status} ${ap.text.slice(0, 300)}`);
    const au = await one("SELECT count(*)::int AS n FROM coa_audit WHERE record_id = $1 AND action = 'identity_resolved'", [id]);
    check("S3: the correction is audited", au.n >= 1);
  } else check("S3: fixture must reproduce a wrong extraction candidate", false, JSON.stringify(r.extraction.found.strength));
}

// ---------------------------------------------------------------- S4 equivalent notation is not a conflict
for (const [n, printed] of [[4, "10.0 mg"], [5, "10000 mcg"], [6, "10mg"]]) {
  const up = await upload(doc({ n, sample: "KPV", amount: printed, rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.44 mg"]]] }));
  const id = up.data.record.id;
  if (!up.data.record.strengthId) await edit(id, { strengthId: KPV.id });
  const r = await get(id);
  check(`S4: printed "${printed}" vs catalog "${KPV.label}" is not a strength conflict`, !codes(r).includes("identity_strength"), JSON.stringify(codes(r)));
}

// ---------------------------------------------------------------- S5 no compatible catalog strength — findings still available
{
  const up = await upload(doc({ n: 7, sample: "CJC-1295 no DAC/Ipamorelin", amount: "20 mg", rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "CJC-1295 no DAC: 11.98 mg"]], [[330, "Ipamorelin: 18.79 mg"]], [[40, "Sterility"], [200, "USP 71"], [330, "No Growth Detected"]]] }));
  const r = up.data.record;
  check("S5: with no compatible strength, the laboratory findings and measurements are still extracted for review", r.strengthId === null && r.testResults.some((t) => t.key === "sterility") && r.quantityData?.measurements.length === 2 && r.purityData?.measurements.length === 1, JSON.stringify({ s: r.strengthId, t: r.testResults.map((t) => t.key) }));
  check("S5: …and its quantity is not judged against an invented label", !["passed", "failed"].includes(r.checks.find((c) => c.key === "quantity")?.status), JSON.stringify(r.checks.find((c) => c.key === "quantity")));
}

const pub = await one("SELECT count(*)::int AS n FROM coa_records WHERE lab_report_id LIKE $1 AND published_at IS NOT NULL", [`SL-${tag}-%`]);
check("PRIVACY: no strength-test record was published", pub.n === 0);
console.log(`\n[STRENGTH] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
