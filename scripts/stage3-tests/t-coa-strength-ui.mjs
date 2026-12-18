// LOCAL ONLY — Phase 1 Remediation, final corrections, Section 3: strength-conflict integrity at the INTERFACE level.
// Headless Edge (1440 px, then 390 px) against the production build on localhost:3300 with the local test Postgres
// (fresh snap_rem). Representative fixtures only (positionedPdf); nothing is ever published.
//   U1  blend printed "20 mg", administrator selects 5mg / 5mg in the Strength dropdown (the real editor) →
//       the identity finding shows NO "documented association" option, Approve and Publish are disabled.
//   U2  the same record: typing a strength the PDF does not print and pressing "Correct the extracted strength" →
//       refused; the server's reason is shown; the finding stays.
//   U3  KPV whose extraction took "Amount: 25 mg" while the PDF's "Label Claim: 10 mg" is the strength → correcting to
//       "10 mg" in the interface clears the finding and enables Approve (approval itself is not clicked).
// Screenshots → $SHOTS_DIR (default <repo>/docs/certificates-phase1-remediation/), names s01–s04.
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { positionedPdf } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SHOTS = process.env.SHOTS_DIR || "C:/Users/NateR/OneDrive/Desktop/VeriCert/docs/certificates-phase1-remediation";
fs.mkdirSync(SHOTS, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 4 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [STRENGTH-UI] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const codes = (r) => r.issues.filter((i) => i.level === "error").map((i) => i.code);

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const HOST = `verify.sui-${tag.toLowerCase()}.test`;
const LAB = (await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "lab", name: `Strength UI Lab ${tag}`, verificationHosts: [HOST], accreditationNote: "" } })).data.lab;
const BLEND = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const KPV = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'kpv' AND active ORDER BY position LIMIT 1");
const doc = ({ n, sample, amount, extra = [], rows = [] }) => positionedPdf([[
  [[40, `Strength UI Lab ${tag}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  { gap: 6 },
  [[40, "Report #:"], [120, `SU-${tag}-${n}`]],
  [[40, "Date Released:"], [120, "December 1, 2026"]],
  [[40, "Date Tested:"], [120, "November 28, 2026"]],
  [[40, "Sample:"], [120, sample]],
  [[40, "Lot #:"], [120, `SU-${tag}-LOT${n}`]],
  [[40, "Amount:"], [120, amount]],
  ...extra,
  { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.71%"]],
  ...rows,
  [[40, "Appearance"], [200, "Visual"], [330, "White lyophilized powder"]],
]], `${tag}-${n}`);
async function ready(id) {
  const url = `https://${HOST}/verify/${randomUUID()}`;
  await edit(id, { laboratoryId: LAB.id, verificationUrl: url });
  await act(id, "mark_reviewed"); await act(id, "confirm_link", { url });
  const r = await get(id); if (r.unacknowledged?.length) await act(id, "acknowledge_warnings", { reason: "reviewed against the PDF" });
}
const U1 = (await upload(doc({ n: 1, sample: "CJC-1295 no DAC/Ipamorelin", amount: "20 mg", rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "CJC-1295 no DAC: 11.98 mg"]], [[330, "Ipamorelin: 18.79 mg"]]] }))).data.record;
await ready(U1.id); // strength deliberately NOT set by API — the administrator chooses it in the browser below
const U3 = (await upload(doc({ n: 3, sample: "KPV", amount: "25 mg", extra: [[[40, "Label Claim:"], [120, "10 mg"]]], rows: [[[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.44 mg"]]] }))).data.record;
await edit(U3.id, { strengthId: KPV.id }); await ready(U3.id);

// --- Browser ---------------------------------------------------------------------------------------------------------
const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-p1-sui-${Date.now()}`)}`, "--remote-debugging-port=9356", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9356" }); } catch { await sleep(250); } }
const ctx = await browser.createBrowserContext();
await ctx.setCookie({ name: "vericert_customer_session", value: COMMAND.split("=")[1], domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
const page = await ctx.newPage(); await page.setViewport({ width: 1440, height: 1000 });
await page.setRequestInterception(true);
page.on("request", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) || r.url().startsWith("data:") ? r.continue() : r.abort()));
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const ed = (id, sel = "") => `[data-editor="${id}"] ${sel}`.trim();
const openEditor = async (id) => {
  await page.goto(`${BASE}/command?tab=certificates`, { waitUntil: "load" }); await page.waitForSelector("[data-operations]", { timeout: 20000 }); await sleep(600);
  await page.click(`[data-certificate="${id}"] button`); await page.waitForSelector(`[data-editor="${id}"]`, { timeout: 15000 }); await sleep(700);
};
const button = (id, re) => page.evaluateHandle((s, src) => [...document.querySelectorAll(`${s} button`)].find((b) => new RegExp(src).test(b.textContent.trim())), ed(id), re.source);
const disabled = async (id, re) => { const h = (await button(id, re)).asElement(); return h ? h.evaluate((b) => b.disabled) : null; };
const typeInto = async (sel, value) => { const el = await page.$(sel); await el.click({ clickCount: 3 }); await page.keyboard.press("Backspace"); await el.type(value); };
const shot = async (name, sel) => { const el = await page.$(sel); if (!el) return; await el.evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(150); await el.screenshot({ path: `${SHOTS}/${name}.png` }); };

try {
  // U1 — choose the incompatible strength in the real editor and save.
  await openEditor(U1.id);
  await page.select(ed(U1.id, "select[aria-label='Strength']"), BLEND.id);
  const save = (await button(U1.id, /^Save draft$/)).asElement(); await save.click(); await sleep(1800);
  const r1 = await get(U1.id);
  check("U1: the administrator's 5mg / 5mg selection saved (manual selection is possible)", r1.strengthId === BLEND.id, r1.strengthId);
  check("U1: …and the printed 20 mg remains a hard error after it (server state)", codes(r1).includes("identity_strength"), codes(r1).join(","));
  await page.waitForSelector(ed(U1.id, "[data-identity-code='identity_strength']"), { timeout: 8000 }).catch(() => null);
  const block = await page.$(ed(U1.id, "[data-identity-code='identity_strength']"));
  check("U1: the interface shows the strength identity finding", Boolean(block));
  const opts = await page.$$eval(ed(U1.id, "[data-identity-code='identity_strength'] option"), (els) => els.map((e) => e.textContent));
  const html = block ? await block.evaluate((e) => e.innerText) : "";
  check("U1: NO 'documented association' option is offered for a strength conflict", opts.length === 0 && !/documented association/i.test(html), `${opts.join("|")}`);
  check("U1: the help text says a printed strength can't be overridden", /can.t be overridden/i.test(html), html.slice(0, 200));
  check("U1: Approve is disabled", (await disabled(U1.id, /^Approve$/)) === true);
  check("U1: Publish is disabled", (await disabled(U1.id, /^Publish$/)) === true);
  check("U1: the correction button is disabled until a value and a note are given", (await disabled(U1.id, /Correct the extracted strength/)) === true);
  await shot("s01-strength-conflict-no-association", ed(U1.id, "[data-identity-findings]"));

  // U2 — a correction to a value the PDF does not print.
  await typeInto(ed(U1.id, "input[aria-label='Strength as printed on the PDF']"), "5mg / 5mg");
  await typeInto(ed(U1.id, "input[aria-label='Resolution note for identity_strength']"), "matches what we sell");
  check("U2: the correction button enables once both are given", (await disabled(U1.id, /Correct the extracted strength/)) === false);
  await (await button(U1.id, /Correct the extracted strength/)).asElement().click(); await sleep(1800);
  const alert = await page.$eval("[role='alert']", (e) => e.innerText).catch(() => "");
  check("U2: the interface shows the server's refusal (the value isn't printed in the PDF)", /isn.t printed in the PDF/i.test(alert), alert.slice(0, 200));
  const r2 = await get(U1.id);
  check("U2: the finding stays open; no resolution was stored (server state)", codes(r2).includes("identity_strength") && !r2.identityResolutions.some((x) => x.code === "identity_strength"));
  check("U2: Approve stays disabled", (await disabled(U1.id, /^Approve$/)) === true);
  await shot("s02-strength-correction-refused", ed(U1.id, "[data-identity-findings]"));

  // U3 — the legitimate case: the extraction took the wrong line.
  await openEditor(U3.id);
  check("U3: the wrong extraction candidate (25 mg vs 10mg) is flagged", Boolean(await page.$(ed(U3.id, "[data-identity-code='identity_strength']"))));
  check("U3: Approve is disabled before the correction", (await disabled(U3.id, /^Approve$/)) === true);
  await typeInto(ed(U3.id, "input[aria-label='Strength as printed on the PDF']"), "10 mg");
  await typeInto(ed(U3.id, "input[aria-label='Resolution note for identity_strength']"), "Amount is the sample mass; the label claim reads 10 mg");
  await shot("s03-strength-correction-entry", ed(U3.id, "[data-identity-findings]"));
  await (await button(U3.id, /Correct the extracted strength/)).asElement().click(); await sleep(2000);
  const r3 = await get(U3.id);
  check("U3: the correction is stored with its value (server state)", r3.identityResolutions.some((x) => x.code === "identity_strength" && x.correctedValue === "10 mg") && !codes(r3).includes("identity_strength"), codes(r3).join(","));
  check("U3: the identity panel is gone from the interface", !(await page.$(ed(U3.id, "[data-identity-code='identity_strength']"))));
  const ack = (await button(U3.id, /Acknowledge/)).asElement();
  if (ack && !(await ack.evaluate((b) => b.disabled))) { // a new "resolved" warning may need acknowledging first
    const reason = await page.$(ed(U3.id, "textarea, input[aria-label*='cknowledg']")); if (reason) await reason.type("checked against the PDF");
    await ack.click(); await sleep(1500);
  }
  const r3b = await get(U3.id);
  check("U3: Approve is enabled once nothing else is open (approval is not clicked)", (await disabled(U3.id, /^Approve$/)) === (r3b.canApprove ? false : true) && r3b.canApprove === true, `canApprove=${r3b.canApprove}`);
  await shot("s04-strength-corrected", ed(U3.id, ""));

  // Mobile viewport — the strength resolver stays usable.
  await page.setViewport({ width: 390, height: 844 });
  await openEditor(U1.id);
  const w = await page.$eval(ed(U1.id, "input[aria-label='Strength as printed on the PDF']"), (e) => e.getBoundingClientRect().right).catch(() => 9999);
  check("MOBILE: the strength correction input fits a 390 px viewport", w <= 390, String(w));
  check("no page errors", errors.length === 0, errors.join(" | "));
  check("PRIVACY: nothing was published", Number((await one("SELECT count(*) AS n FROM coa_records WHERE lab_report_id LIKE $1 AND published_at IS NOT NULL", [`SU-${tag}-%`])).n) === 0);
} catch (e) {
  check(`suite ran to completion`, false, e.stack);
} finally {
  await browser.close().catch(() => {}); edge.kill();
}
console.log(`\n[STRENGTH-UI] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
