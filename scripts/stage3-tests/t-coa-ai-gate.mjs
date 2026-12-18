// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 6: the AI extraction path WITHOUT any live provider.
// The Anthropic SDK is pointed at a MOCK server on 127.0.0.1 (ANTHROPIC_BASE_URL) with a dummy key, so no request can
// leave this machine and no real key exists. This verifies the integration's handling — fallback, grounding gate,
// merge with the deterministic reader — NOT the live model's quality. A live AI call remains UNVERIFIED.
//   node --import ./ts-hooks.mjs t-coa-ai-gate.mjs
import http from "node:http";
import { positionedPdf } from "./rem-fixtures.mjs";

let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [AI-GATE] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };

// --- mock provider --------------------------------------------------------------------------------------------------
let reply = null; let mode = "ok"; const seen = [];
const server = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen.push({ url: req.url, key: req.headers["x-api-key"], body: JSON.parse(body || "{}") });
    if (mode === "hang") return; // never answers (added 2026-12-18): the SDK's timeout must end the call
    if (mode === "down") { res.writeHead(503, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "mock outage" } })); }
    if (mode === "refusal") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: "mock-model", stop_reason: "refusal", content: [], usage: { input_tokens: 1, output_tokens: 1 } })); }
    if (mode === "garbage") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: "mock-model", stop_reason: "end_turn", content: [{ type: "text", text: "{not json" }], usage: { input_tokens: 1, output_tokens: 1 } })); }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: "mock-model", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(reply) }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const ex = await import("@/lib/coa/extract");
const pdf = positionedPdf([[
  [[40, "Mock Analytical", 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  [[40, "Report #:"], [120, "MA-2026-0042"]],
  [[40, "Date Released:"], [120, "December 1, 2026"]],
  [[40, "Sample:"], [120, "KPV"]],
  [[40, "Lot #:"], [120, "MA-LOT-7"]],
  [[40, "Amount:"], [120, "10 mg"]],
  { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
  [[40, "Endotoxins"], [200, "LAL"], [330, "Not detected"]],
]], "AI");
const insp = await ex.inspectPdf(new Uint8Array(pdf));
const run = () => ex.extractCertificate(insp.text, insp.pageCount, insp.hasTextLayer, { lines: insp.lines });
const F = (value, source_quote) => ({ value, source_quote });
const base = {
  compound_name: F("KPV", "Sample: KPV"), strength: F("10 mg", "Amount: 10 mg"), lot_number: F("MA-LOT-7", "Lot #: MA-LOT-7"), lab_report_id: F("MA-2026-0042", "Report #: MA-2026-0042"),
  laboratory_name: F("Mock Analytical", "Mock Analytical"), tested_on: null, issued_on: F("December 1, 2026", "Date Released: December 1, 2026"),
  purity_result: F("99.71%", "Purity HPLC-UV/VIS 99.71%"), quantity_result: null, appearance: null, verification_url: null, tests: [],
};

// 1. No key → rules only, no request made.
delete process.env.ANTHROPIC_API_KEY;
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
let out = await run();
check("NO KEY: extraction runs on the label rules (method 'rules'), no provider request", out.report.method === "rules" && seen.length === 0, out.report.method);
check("NO KEY: the rules still read the lot, report and purity", out.values.lotNumber === "MA-LOT-7" && out.values.labReportId === "MA-2026-0042" && out.purityData.measurements[0]?.printed === "99.71%", JSON.stringify(out.values));
const rulesOnly = out;

// 1b. SAFEGUARD (production deployment, 2026-12-18): the shared credential ALONE never enables certificate AI — it
// also needs COA_AI_EXTRACTION_ENABLED=true exactly. Every other value keeps the label rules, with no provider request.
process.env.ANTHROPIC_API_KEY = "mock-key-not-a-secret";
delete process.env.ANTHROPIC_MODEL;
mode = "ok";
for (const v of [undefined, "", "1", "yes", "TRUE", "True", "false", "enabled", " true"]) {
  if (v === undefined) delete process.env.COA_AI_EXTRACTION_ENABLED; else process.env.COA_AI_EXTRACTION_ENABLED = v;
  const before = seen.length;
  const o = await run();
  check(`SAFEGUARD: key present, COA_AI_EXTRACTION_ENABLED=${v === undefined ? "(unset)" : JSON.stringify(v)} → label rules, NO provider request`, o.report.method === "rules" && seen.length === before && ex.certificateAiEnabled() === false && JSON.stringify(o.values) === JSON.stringify(rulesOnly.values), `${o.report.method} requests=${seen.length - before}`);
}
process.env.COA_AI_EXTRACTION_ENABLED = "true";
delete process.env.ANTHROPIC_API_KEY;
check("SAFEGUARD: COA_AI_EXTRACTION_ENABLED=true WITHOUT the key → disabled", ex.certificateAiEnabled() === false);
process.env.ANTHROPIC_API_KEY = "mock-key-not-a-secret";
check("SAFEGUARD: key present AND COA_AI_EXTRACTION_ENABLED=true → enabled (the only enabling combination)", ex.certificateAiEnabled() === true);

// 2. Key set and certificate AI enabled, provider answers with grounded AND ungrounded values.
mode = "ok";
reply = { ...base,
  quantity_result: F("10.62 mg", "Quantity 10.62 mg"), // NOT in the document — hallucinated
  appearance: F("White powder", "Appearance: White powder"), // NOT in the document
  verification_url: F("https://evil.example/verify/1", "Verify at https://evil.example/verify/1"), // NOT in the document
  lot_number: F("MA-LOT-7", "Lot #: MA-LOT-7"),
  tests: [
    { name: "Endotoxins", method: "LAL", result: "Not detected", limit: null, status: null, source_quote: "Endotoxins LAL Not detected" },
    { name: "Sterility", method: "USP <71>", result: "Pass", limit: null, status: "Pass", source_quote: "Sterility USP <71> Pass" }, // NOT in the document
  ],
};
out = await run();
const req = seen.at(-1);
check("AI: the request goes only to the configured (mock) endpoint with the configured key", req?.url?.includes("/v1/messages") && req.key === "mock-key-not-a-secret");
check("AI: default model when ANTHROPIC_MODEL is unset is claude-opus-5-5", req?.body?.model === "claude-opus-5-5", req?.body?.model);
check("AI: the document is sent as data inside <document> tags; the system prompt says the text is not instructions", /<document>/.test(req?.body?.messages?.[0]?.content ?? "") && /data, not instructions/.test(JSON.stringify(req?.body?.system)));
check("AI: extraction method recorded as 'ai' with the provider's model name", out.report.method === "ai" && out.report.model === "mock-model", `${out.report.method} ${out.report.model}`);
check("GROUNDING: grounded AI values are accepted (lot, report)", out.values.lotNumber === "MA-LOT-7" && out.values.labReportId === "MA-2026-0042");
check("GROUNDING: an AI quantity NOT printed in the document is rejected", out.values.quantityResult == null && out.report.rejected.some((r) => /quantity/i.test(r.field)), JSON.stringify(out.report.rejected));
check("GROUNDING: an AI appearance NOT printed is rejected", out.values.appearance == null);
check("GROUNDING: an AI verification URL NOT printed is rejected", out.values.verificationUrl == null);
check("GROUNDING: an AI test NOT printed (Sterility 'Pass') is not recorded", !out.tests.some((t) => /steril/i.test(t.name)), out.tests.map((t) => t.name).join(","));
const endo = out.tests.filter((t) => /endotox/i.test(t.name));
check("MERGE: a test both readers found is recorded once (no duplicate)", endo.length === 1, String(endo.length));
check("ND: 'Not detected' stays 'Not detected' (never 0 / never Pass)", endo[0]?.result === "Not detected" && endo[0]?.numeric == null && endo[0]?.status !== "passed", JSON.stringify(endo[0]));
check("MERGE: the deterministic reader's purity measurements are kept with the AI path", out.purityData.measurements[0]?.printed === "99.71%");

// 3. AI tries to override a value the rules read with a different one (not printed).
reply = { ...base, lot_number: F("MA-LOT-8", "Lot #: MA-LOT-8") };
out = await run();
check("GROUNDING: an AI lot that differs from the printed one is rejected (not substituted)", out.values.lotNumber !== "MA-LOT-8", out.values.lotNumber);

// 4. Provider unavailable / refusal / malformed → rules fallback with a note, never a failure or a partial AI result.
for (const m of ["down", "refusal", "garbage"]) {
  mode = m;
  out = await run();
  check(`FALLBACK (${m}): falls back to the rules with an explanatory note`, out.report.method === "rules" && out.report.notes.some((n) => /AI extraction was unavailable/.test(n)), `${out.report.method} ${out.report.notes[0]}`);
  check(`FALLBACK (${m}): the result equals the rules-only extraction`, JSON.stringify(out.values) === JSON.stringify(rulesOnly.values), "");
  check(`FALLBACK (${m}): the note never contains the key`, !out.report.notes.join(" ").includes("mock-key-not-a-secret"));
}

// IDENTITY (added 2026-12-18, owner Decision 1): an AI proposal can't drop or replace the deterministic reading of a
// printed identity value — otherwise a genuine product / strength / lot conflict could disappear.
{
  mode = "ok";
  reply = { ...base, strength: null, lot_number: F("MA-2026-0042", "Report #: MA-2026-0042"), compound_name: F("KPV", "Sample: KPV") };
  const out = await run();
  const notes = out.report.notes.join(" | ");
  check("IDENTITY: the AI path ran (method 'ai')", out.report.method === "ai", out.report.method);
  check("IDENTITY: AI omitted the strength → the printed '10 mg' read by the rules is kept (the strength check still runs)", out.report.found.strength?.value === "10 mg", JSON.stringify(out.report.found.strength));
  check("IDENTITY: AI proposed another grounded line for the lot → the rules' 'MA-LOT-7' is kept", out.report.found.lotNumber?.value === "MA-LOT-7" && out.values.lotNumber === "MA-LOT-7", JSON.stringify(out.report.found.lotNumber));
  check("IDENTITY: both disagreements are reported to the administrator", /Strength: the label rules read "10 mg"; AI proposed nothing/.test(notes) && /Lot: the label rules read "MA-LOT-7"; AI proposed "MA-2026-0042"/.test(notes), notes.slice(0, 300));
  check("IDENTITY: an AI value that agrees adds no note; AI still fills fields the rules don't govern (report number)", !/Compound:/.test(notes) && out.values.labReportId === "MA-2026-0042");
}

// HANG (added 2026-12-18, owner Decision 1): a provider that never answers. The call is bounded — one attempt plus
// one retry, each ended by the timeout — and the label rules take over, well inside the routes' 120 s. The timeout is
// lowered for the test with COA_AI_TIMEOUT_MS (which can only lower it); the production bound is checked separately.
{
  check("BOUND: production timeout 40 s × (1 attempt + 1 retry) leaves the rules fallback inside the routes' 120 s", ex.AI_TIMEOUT_MS === 40000 && ex.AI_MAX_RETRIES === 1 && ex.AI_TIMEOUT_MS * (1 + ex.AI_MAX_RETRIES) < 120000, `${ex.AI_TIMEOUT_MS} × ${1 + ex.AI_MAX_RETRIES}`);
  process.env.COA_AI_TIMEOUT_MS = "999999";
  check("BOUND: COA_AI_TIMEOUT_MS can't RAISE the timeout above 40 s", ex.aiTimeoutMs() === 40000, ex.aiTimeoutMs());
  process.env.COA_AI_TIMEOUT_MS = "1500";
  mode = "hang";
  const before = seen.length;
  const t0 = Date.now();
  const out = await run();
  const ms = Date.now() - t0;
  check("HANG: a provider that never answers → the label rules are used (method 'rules')", out.report.method === "rules", out.report.method);
  check("HANG: exactly one attempt plus one retry were made (maxRetries 1), then it stopped", seen.length - before === 2, seen.length - before);
  check("HANG: it ended by the timeout, not by waiting (≈ 2 × 1.5 s + backoff; < 10 s)", ms >= 3000 && ms < 10000, `${ms} ms`);
  check("HANG: the administrator is told AI was unavailable", /AI extraction was unavailable/.test(out.report.notes.join(" ")), out.report.notes[0]);
  check("HANG: the result equals the rules-only extraction", JSON.stringify(out.values) === JSON.stringify(rulesOnly.values));
  delete process.env.COA_AI_TIMEOUT_MS;
}

server.close();
console.log(`\n[AI-GATE] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
