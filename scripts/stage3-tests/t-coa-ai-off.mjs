// LOCAL ONLY — Phase 1 production deployment, AI safeguard. The REAL server (local production build, fresh snap_rem) runs
// exactly as production will: the shared credential IS present (a NON-secret dummy key, pointed at a MOCK provider on
// 127.0.0.1:5499 by env.sh's TEST_AI_MOCK_URL opt-in) and COA_AI_EXTRACTION_ENABLED is NOT set. Proves:
//   - certificate upload and re-extraction use the deterministic label rules and send NOTHING to the provider;
//   - the separate Executive Assistant still uses the same credential (it reaches the mock) — not disrupted.
// guard.cjs blocks every non-local host; no real provider is reachable; no real key exists here.
//   TEST_AI_MOCK_URL=http://127.0.0.1:5499 SNAP=rem bash p1-app-one.sh rem3/ai-off-run1.txt t-coa-ai-off.mjs
import http from "node:http";
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf, CERT_B_PAGES, EXPECT_B } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [AI-OFF] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(p) { const s = `${p}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COOKIE = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COOKIE }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}

const seen = [];
const mock = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen.push({ url: req.url, key: req.headers["x-api-key"], raw: body });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: "mock-model", stop_reason: "end_turn", content: [{ type: "text", text: "Mock assistant answer." }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});
await new Promise((r) => mock.listen(5499, "127.0.0.1", r));
await q("DELETE FROM rate_limits");

const tag = randomUUID().slice(0, 4).toUpperCase();
const fd = new FormData(); fd.set("file", new Blob([positionedPdf(CERT_B_PAGES, `AIOFF-${tag}`)], { type: "application/pdf" }), "b.pdf"); fd.set("mode", "new_lot"); fd.set("isTest", "1");
const up = await api("/api/executive/certificates", { method: "POST", form: fd });
check("SETUP: Certificate B fixture uploads as a synthetic test record (201)", up.status === 201, up.text.slice(0, 160));
const r = up.data?.record;
check("CERTIFICATE AI OFF: key present, switch unset → extraction method 'rules', no model", r?.extraction?.method === "rules" && !r?.extraction?.model, `${r?.extraction?.method} ${r?.extraction?.model}`);
check("CERTIFICATE AI OFF: NO request reached the provider during upload", seen.length === 0, seen.length);
check("CERTIFICATE AI OFF: deterministic extraction is complete (lot, report, issue date, both components)", r?.lotNumber === EXPECT_B.lotNumber && r?.labReportId === EXPECT_B.labReportId && r?.issuedOn === EXPECT_B.issuedOn && (r?.quantityData?.measurements ?? []).map((m) => m.printed).join("|") === "11.98 mg|18.79 mg", JSON.stringify([r?.lotNumber, r?.labReportId, r?.issuedOn, r?.quantityData?.measurements?.map((m) => m.printed)]));
check("CERTIFICATE AI OFF: no 'AI extraction was unavailable' note (AI is disabled, not failing)", !(r?.extraction?.notes ?? []).some((n) => /AI extraction was unavailable/.test(n)));
const rx = await api(`/api/executive/certificates/${r.id}`, { method: "PATCH", body: { action: "reextract" } });
const after = (await api(`/api/executive/certificates/${r.id}`)).data?.record;
check("CERTIFICATE AI OFF: re-extraction also uses the rules and sends nothing", rx.status < 400 && after?.extraction?.method === "rules" && seen.length === 0, `${rx.status} ${after?.extraction?.method} requests=${seen.length}`);

const asst = await api("/api/executive/assistant", { method: "POST", body: { question: "How many orders are there?" } });
check("ASSISTANT NOT DISRUPTED: the Executive Assistant still uses the shared credential (one request, dummy key, local mock)", asst.status === 200 && seen.length === 1 && seen[0].key === "mock-key-not-a-secret" && /Mock assistant answer/.test(asst.text), `${asst.status} requests=${seen.length} ${asst.text.slice(0, 120)}`);
check("ASSISTANT: what it sent contains no certificate data (no lot, report number or PDF text)", seen[0] && !seen[0].raw.includes(EXPECT_B.labReportId) && !seen[0].raw.includes("Blue Cap") && !/%PDF/.test(seen[0].raw));
const pub = await q("SELECT count(*)::int AS n FROM coa_records WHERE published_at IS NOT NULL AND id = $1", [r.id]);
check("PRIVACY: the test record is not published", pub[0].n === 0);

mock.close();
console.log(`\n[AI-OFF] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
