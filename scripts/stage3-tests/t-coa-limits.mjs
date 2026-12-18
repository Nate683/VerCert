// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 2 / 0.2: data-limit boundaries through the real editor
// route (PATCH /api/executive/certificates/<id>) on the local production build. For each protective limit: one below,
// exactly at, and one above. Above the limit the save must be REFUSED with a message naming the limit and the count
// submitted, and the stored record must be byte-for-byte unchanged (nothing cut, nothing partially saved).
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const one = async (t, p) => (await pool.query(t, p)).rows[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [LIMITS] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(p) { const s = `${p}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COMMAND }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const edit = (id, fields) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { fields } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`)).data.record;
const stored = async (id) => (await one("SELECT md5(to_jsonb(r)::text) AS h, jsonb_array_length(coalesce(test_results::jsonb, '[]'::jsonb)) AS n FROM coa_records r WHERE id = $1", [id]));

await pool.query("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const f = new FormData();
f.set("file", new Blob([positionedPdf([[[[40, "Limits Lab", 12]], [[40, "Report #:"], [120, `LIM-${tag}`]], [[40, "Sample:"], [120, "KPV"]], [[40, "Lot #:"], [120, `LIM-${tag}`]], [[40, "Amount:"], [120, "10 mg"]]]], tag)], { type: "application/pdf" }), "f.pdf");
f.set("mode", "new_lot");
const id = (await api("/api/executive/certificates", { method: "POST", form: f })).data.record.id;
const LIM = { components: 100, measurements: 1000, findings: 1000, analytes: 1000 };

const finding = (i, analytes = 0) => ({ key: `custom_${i}`, name: `Finding ${i}`, method: null, result: analytes ? null : `${i}`, limit: null, status: "requires_review", ...(analytes ? { analytes: Array.from({ length: analytes }, (_, a) => ({ name: `Analyte ${a + 1}`, result: "ND", unit: "ppm", loq: "0.01" })) } : {}) });
const measures = (n) => Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}`, componentKey: null, sample: `Vial ${i + 1}`, printed: `${(10 + (i % 50) / 100).toFixed(2)} mg`, method: null, origin: "manual" }));
const comps = (n) => Array.from({ length: n }, (_, i) => ({ name: `Component ${i + 1}`, labeledMg: 5, labeledSource: "manual" }));

async function boundary(label, limit, payloadFor, countOf, nameRe) {
  for (const n of [limit - 1, limit]) {
    const r = await edit(id, payloadFor(n));
    const got = r.status === 200 ? countOf(await get(id)) : null;
    check(`${label}: ${n} (${n === limit ? "at" : "one below"} the limit ${limit}) saves in full`, r.status === 200 && got === n, `${r.status} stored ${got} ${r.text.slice(0, 160)}`);
  }
  const before = await stored(id);
  const over = await edit(id, payloadFor(limit + 1));
  const after = await stored(id);
  const msg = over.data?.error ?? "";
  check(`${label}: ${limit + 1} (one above) is REFUSED`, over.status >= 400 && over.status < 500, `${over.status}`);
  check(`${label}: the message names the limit and what was submitted`, nameRe.test(msg) && msg.includes(String(limit + 1).replace(/\B(?=(\d{3})+(?!\d))/g, ",")) && msg.includes(limit.toLocaleString("en-US")) && /Nothing was saved/.test(msg), msg);
  check(`${label}: the stored record is unchanged (nothing cut, nothing partially saved)`, before.h === after.h, `${before.h} → ${after.h}`);
}

await boundary("FINDINGS", LIM.findings, (n) => ({ testResults: Array.from({ length: n }, (_, i) => finding(i + 1)) }), (r) => r.testResults.length, /Laboratory findings/);
await boundary("ANALYTES PER FINDING", LIM.analytes, (n) => ({ testResults: [finding(1, n)] }), (r) => r.testResults[0]?.analytes?.length ?? 0, /Analytes under/);
await boundary("QUANTITY MEASUREMENTS", LIM.measurements, (n) => ({ quantityData: { components: [], measurements: measures(n), reportedTotal: null, notPerformed: null, located: "manual" } }), (r) => r.quantityData?.measurements.length ?? 0, /Measured quantity results/);
await boundary("PURITY MEASUREMENTS", LIM.measurements, (n) => ({ purityData: { measurements: measures(n).map((m) => ({ ...m, printed: "99.71%" })), notPerformed: null, located: "manual" } }), (r) => r.purityData?.measurements.length ?? 0, /Purity results/);
await boundary("BLEND COMPONENTS", LIM.components, (n) => ({ quantityData: { components: comps(n), measurements: [], reportedTotal: null, notPerformed: null, located: "manual" } }), (r) => r.quantityData?.components.length ?? 0, /Blend components/);

// Text: a printed result is refused, not cut, past 1000 characters (it used to be cut to 200 / 80 silently).
{
  const ok = "x".repeat(1000), long = "x".repeat(1001);
  const a = await edit(id, { appearance: ok });
  check("TEXT: a 1,000-character appearance (at the limit) is stored whole", a.status === 200 && (await get(id)).appearance.length === 1000);
  const before = await stored(id);
  const b = await edit(id, { appearance: long });
  check("TEXT: 1,001 characters is refused with the field and both lengths named; record unchanged", b.status === 400 && /Appearance is 1,001 characters; the limit is 1,000/.test(b.data?.error ?? "") && (await stored(id)).h === before.h, b.data?.error);
  const before2 = await stored(id);
  const c = await edit(id, { testResults: [{ ...finding(1, 2), analytes: [{ name: "Lead", result: "y".repeat(1001) }, { name: "Arsenic", result: "ND" }] }] });
  check("TEXT: an over-long analyte result is refused naming the analyte and finding; record unchanged", c.status === 400 && /Analyte 1 under Laboratory finding 1 \(Finding 1\) result is 1,001 characters/.test(c.data?.error ?? "") && (await stored(id)).h === before2.h, c.data?.error);
}

// Request size: a save over 4 MiB is refused as a whole (platform bodies are capped at 4.5 MB).
{
  const before = await stored(id);
  const big = await edit(id, { testResults: Array.from({ length: 900 }, (_, i) => ({ ...finding(i + 1), source: "s".repeat(3990), limit: "l".repeat(490), method: "m".repeat(290) })) });
  check("SIZE: a save over 4 MiB is refused with the size and the limit named; record unchanged", big.status >= 400 && big.status < 500 && (/Size of this save/.test(big.data?.error ?? "") || big.status === 413) && (await stored(id)).h === before.h, `${big.status} ${big.text.slice(0, 160)}`);
}

// ---- Added 2026-12-18 (owner Decision 6): exact-byte boundaries for the 4 MiB save, and extraction at / over a limit.
// Save size = UTF-8 bytes of JSON.stringify(fields) (admin.ts clean()). A payload of EXACTLY T bytes is built
// arithmetically (no repeated stringify of a growing array), then measured once to prove it.
{
  const MIB4 = 4 * 1024 * 1024;
  const big = (i, srcLen) => ({ key: `custom_${i}`, name: `Finding ${i}`, method: "m".repeat(290), result: `${i}`, limit: "l".repeat(490), status: "requires_review", source: "s".repeat(srcLen) });
  const len = (o) => Buffer.byteLength(JSON.stringify(o));
  const sized = (T) => {
    const open = len({ testResults: [] }); // '{"testResults":[]}'
    const arr = []; let total = open;
    for (;;) {
      const i = arr.length + 1;
      const withMin = total + (arr.length ? 1 : 0) + len(big(i, 1)); // add the last finding with a 1-char source
      const L = T - withMin + 1;
      if (L >= 1 && L <= 4000) { arr.push(big(i, L)); break; }
      const full = big(i, 4000); total += (arr.length ? 1 : 0) + len(full); arr.push(full);
    }
    const fields = { testResults: arr };
    if (len(fields) !== T) throw new Error(`size builder: ${len(fields)} ≠ ${T}`);
    return fields;
  };
  for (const [T, label] of [[MIB4 - 1, "one byte below"], [MIB4, "exactly at"]]) {
    const fields = sized(T);
    const r = await edit(id, fields);
    const rec = r.status === 200 ? await get(id) : null;
    const last = rec?.testResults?.[rec.testResults.length - 1];
    check(`SIZE: a save of ${T.toLocaleString("en-US")} bytes (${label} the 4 MiB limit) saves in full`, r.status === 200 && rec.testResults.length === fields.testResults.length && last?.source?.length === fields.testResults.at(-1).source.length, `${r.status} findings ${rec?.testResults?.length}/${fields.testResults.length} ${r.text.slice(0, 160)}`);
  }
  const before = await stored(id);
  const over = await edit(id, sized(MIB4 + 1));
  const msg = over.data?.error ?? "";
  check("SIZE: a save of 4,194,305 bytes (one byte above) is REFUSED", over.status === 400, `${over.status}`);
  check("SIZE: the message names the size submitted and the limit", /Size of this save \(bytes\): 4,194,305 submitted; the limit is 4,194,304\. Nothing was saved/.test(msg), msg);
  check("SIZE: the stored record is unchanged (nothing cut, nothing partially saved)", (await stored(id)).h === before.h);
}

// Extraction: a PDF whose analyte panel is at / over the 1,000-analyte limit. At the limit every analyte is recorded;
// over it NONE of the structure is recorded (never a part), the refusal names the limit, and the original PDF is kept
// byte-for-byte. Representative fixture (constructed), 45 analyte rows per page, header repeated on each page.
async function panelPdf(n, mark) {
  const nm = (i) => `Solvent ${String(i).padStart(4, "0")}`;
  const row = (i) => [[60, nm(i)], [200, "3.7"], [330, "ND"]];
  const hdr = () => [[[40, `Limits Panel Lab ${mark}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]], [[40, "Report #:"], [120, mark]], { gap: 6 }];
  const pages = []; let i = 1;
  pages.push([...hdr(), [[40, "Sample:"], [120, "KPV"]], [[40, "Lot #:"], [120, `${mark}-LOT`]], [[40, "Amount:"], [120, "10 mg"]], { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]], [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
    [[40, "Residual Solvents Analysis"], [200, "GC-MS"]], [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]],
    ...Array.from({ length: Math.min(35, n) }, () => row(i++))]);
  while (i <= n) pages.push([...hdr(), [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]], ...Array.from({ length: Math.min(45, n - i + 1) }, () => row(i++))]);
  return { pdf: positionedPdf(pages, mark), pages: pages.length };
}
for (const n of [1000, 1001]) {
  const mark = `LP${n}-${tag}`;
  const { pdf, pages } = await panelPdf(n, mark);
  const fd = new FormData(); fd.set("file", new Blob([pdf], { type: "application/pdf" }), "panel.pdf"); fd.set("mode", "new_lot");
  const up = await api("/api/executive/certificates", { method: "POST", form: fd });
  const rec = up.data?.record;
  const rs = rec?.testResults?.find((t) => t.key === "residual_solvents");
  if (n === 1000) {
    check(`EXTRACT: a ${pages}-page PDF with 1,000 analytes (at the limit) records all 1,000`, up.status === 201 && rs?.analytes?.length === 1000, `${up.status} ${rs?.analytes?.length} ${up.text.slice(0, 160)}`);
  } else {
    const rej = (rec?.extraction?.rejected ?? []).map((x) => x.reason).join(" | ");
    check(`EXTRACT: a ${pages}-page PDF with 1,001 analytes still uploads (the record is created for manual entry)`, up.status === 201 && !!rec?.id, `${up.status} ${up.text.slice(0, 160)}`);
    check("EXTRACT: over the limit NONE of the structure is recorded (no findings, no purity/quantity structure — never a part)", (rec?.testResults ?? []).length === 0 && !(rec?.purityData?.measurements?.length) && !(rec?.quantityData?.measurements?.length), JSON.stringify({ t: rec?.testResults?.length, p: rec?.purityData?.measurements?.length, q: rec?.quantityData?.measurements?.length }));
    check("EXTRACT: the administrator is told which limit and how many (1,001 vs 1,000)", /none recorded \(never a part\)/.test(rej) && /1,001 submitted; the limit is 1,000/.test(rej), rej.slice(0, 300));
    const dl = rec?.id ? await fetch(`${BASE}/api/executive/certificates/${rec.id}/pdf`, { headers: { Cookie: COMMAND } }) : null;
    const bytes = dl && dl.ok ? Buffer.from(await dl.arrayBuffer()) : Buffer.alloc(0);
    check("EXTRACT: the original PDF is preserved byte-for-byte", bytes.length === pdf.length && bytes.equals(pdf), `${dl?.status} ${bytes.length}/${pdf.length}`);
  }
}

console.log(`\n[LIMITS] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
