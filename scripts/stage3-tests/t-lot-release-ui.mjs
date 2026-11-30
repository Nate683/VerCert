// LOCAL ONLY. Certificate connectivity, Phase 5 — lot release requires a published certificate: the Executive Office
// gate, its explanation, and the "released lot without a published certificate" alert. Against http://localhost:3300
// (SNAP=cc2 bash cycle.sh) and the local test Postgres; headless Edge for the Executive Office screens. Nothing here can
// reach production. Every certificate it creates is removed at the end. Screenshots → shots-lot-release/.
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, "$1");
const shots = path.join(here, "shots-lot-release");
fs.mkdirSync(shots, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [LOT-REL] ${n}${d ? `  — ${d}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND_PAYLOAD = () => `demo-command~2fa~${Date.now()}`;
const COMMAND = `vericert_customer_session=${await token(COMMAND_PAYLOAD())}`;
const OFFICE = `vericert_customer_session=${await token(`demo-office~2fa~${Date.now()}`)}`;
const BUYER = `vericert_customer_session=${await token(`demo-customer~s~${Date.now()}`)}`;
async function api(p, { method = "GET", body, cookie, headers = {} } = {}) {
  const res = await fetch(BASE + p, { method, redirect: "manual", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const S = await one("SELECT s.id, s.sku, s.label, p.name FROM product_strengths s JOIN products p ON p.slug = s.product_slug WHERE s.active AND s.price_usd IS NOT NULL AND s.sku = 'KPV-10MG'");
const created = [];
async function publish(lot, { strengthId = S.id } = {}) {
  const id = randomUUID();
  await q(`INSERT INTO coa_records (id, lot_number, lab_report_id, strength_id, product_slug, size_label, approval_status, public_visibility, published_at, is_test, created_at, created_by, updated_at, updated_by)
           SELECT $1, $2, 'R-' || left($1, 8), s.id, s.product_slug, s.label, 'approved', 'public', now()::text, false, now()::text, 'local-test', now()::text, 'local-test' FROM product_strengths s WHERE s.id = $3`, [id, lot, strengthId]);
  created.push(id); return id;
}
const unpublish = (id) => q("UPDATE coa_records SET public_visibility = 'hidden', published_at = NULL, published_by = NULL WHERE id = $1", [id]);
const lotsOf = async () => (await api(`/api/executive/inventory/${S.id}`, { cookie: COMMAND })).data.lots;
const lotOf = async (id) => (await lotsOf()).find((l) => l.id === id);
const sellable = async () => Number((await one("SELECT COALESCE((SELECT sellable FROM vc_sellable() WHERE strength_id = $1), 0) AS n", [S.id])).n);
const patchLot = (id, body, cookie = COMMAND) => api(`/api/executive/lots/${id}`, { method: "PATCH", cookie, body: { ...body, idempotencyKey: randomUUID() } });
const receive = async (vc) => (await api(`/api/executive/inventory/${S.id}/lots`, { method: "POST", cookie: COMMAND, body: { quantity: 4, manufacturerLot: `MFR-${tag}`, ...(vc ? { vericertLotNumber: vc } : {}), idempotencyKey: randomUUID() } })).data.result.lot_id;
const alerts = async (cookie = COMMAND) => (await api("/api/executive/lot-certificate-alerts", { cookie })).data?.alerts ?? [];
const movements = (lotId) => q("SELECT reason, note, actor FROM inventory_movements WHERE lot_id = $1 ORDER BY created_at, id", [lotId]);

// --- authorization ---
for (const [m, p] of [["GET", "/api/executive/lot-certificate-alerts"], ["POST", "/api/executive/lot-certificate-alerts/x"]]) {
  const a = await api(p, { method: m, body: m === "POST" ? { note: "abc" } : undefined });
  const b = await api(p, { method: m, body: m === "POST" ? { note: "abc" } : undefined, cookie: BUYER });
  check(`auth: ${m} ${p} refuses signed out and customers (401)`, a.status === 401 && b.status === 401, `${a.status}/${b.status}`);
}
check("auth: /office staff see the alerts as /command does", (await api("/api/executive/lot-certificate-alerts", { cookie: OFFICE })).status === 200);

// --- the gate, explained before anyone tries ---
const V1 = `VC-P5-${tag}`;
const lot1 = await receive(V1);
const before = await sellable();
let l1 = await lotOf(lot1);
check("lot list: a received lot with no published certificate says why it can't be released (lot number + SKU)",
  l1.releaseBlock?.includes(`no published certificate for VeriCert lot ${V1}`) && l1.releaseBlock.includes(S.sku) && l1.certified === false, l1.releaseBlock);
const r1 = await patchLot(lot1, { testingStatus: "passed", releaseStatus: "approved" });
check("release refused (400) with the message naming the missing certificate", r1.status === 400 && /no published certificate for VeriCert lot/.test(r1.data?.error ?? "") && r1.data.error.includes(V1), r1.data?.error);
check("refused: the lot is not released and sellable stock is unchanged", (await lotOf(lot1)).releaseStatus !== "approved" && (await sellable()) === before);
const recon = (await lotsOf()).find((l) => l.kind === "reconciliation");
check("lot list: the reconciliation lot says it can never be released", /reconciliation lot/.test(recon?.releaseBlock ?? ""), recon?.releaseBlock);
const rr = await patchLot(recon.id, { testingStatus: "passed", releaseStatus: "approved", vericertLotNumber: `VC-RC-${tag}`, reason: "a written justification for release" });
check("reconciliation lot: refused even with a VeriCert number and a justification", rr.status === 400 && /reconciliation lot/.test(rr.data?.error ?? ""), rr.data?.error);
const noVcLot = await receive(null);
check("lot list: a lot without a VeriCert number says it needs one, then a published certificate", /enter its VeriCert lot number/.test((await lotOf(noVcLot)).releaseBlock ?? ""));
// Other strength's certificate under the same number doesn't count.
const other = await one("SELECT id FROM product_strengths WHERE id <> $1 AND active ORDER BY sku LIMIT 1", [S.id]);
await publish(V1, { strengthId: other.id });
check("a published certificate for the same lot number but another strength: still blocked", (await lotOf(lot1)).releaseBlock !== null && (await patchLot(lot1, { testingStatus: "passed", releaseStatus: "approved" })).status === 400);

// --- publish → released ---
const cert1 = await publish(V1);
l1 = await lotOf(lot1);
check("with its certificate published: no block; the lot list shows it as published for this strength",
  l1.releaseBlock === null && l1.certified && l1.certificates.some((c) => c.published && c.sameStrength), JSON.stringify(l1.certificates));
const r2 = await patchLot(lot1, { testingStatus: "passed", releaseStatus: "approved" });
check("released; sellable stock rises by the lot's units", r2.status === 200 && (await lotOf(lot1)).eligible && (await sellable()) === before + 4, `${r2.status} ${r2.data?.error ?? ""}`);
check("no alert for a released lot that has its certificate", !(await alerts()).some((a) => a.lotId === lot1));

// --- certificate unpublished after release → alert, lot untouched ---
await unpublish(cert1);
const al = await alerts();
const a1 = al.find((a) => a.lotId === lot1 && !a.acknowledgedAt);
check("certificate unpublished after release: an open alert is raised for the lot", Boolean(a1) && a1.vericertLotNumber === V1 && a1.sku === S.sku, JSON.stringify(a1));
check("…the lot stays released and its stock sellable (nothing changed automatically)", (await lotOf(lot1)).releaseStatus === "approved" && (await sellable()) === before + 4);
check("…raising is recorded in the lot's inventory history", (await movements(lot1)).some((m) => /certificate alert raised/.test(m.reason)));
check("…and in the activity log", Number((await one("SELECT count(*)::int AS n FROM activity_log WHERE action = 'inventory.lot_certificate_alert_raised' AND details LIKE $1", [`%${a1?.lotCode}%`])).n) >= 1);
await alerts();
check("loading again doesn't raise a duplicate", (await q("SELECT count(*)::int AS n FROM lot_certificate_alerts WHERE lot_id = $1", [lot1]))[0].n === 1);

// --- the Executive Office screens ---
const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-lotrel-${Date.now()}`)}`, "--remote-debugging-port=9352", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9352" }); } catch { await sleep(250); } }
{
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport({ width: 1440, height: 1000 });
  await ctx.setCookie({ name: "vericert_customer_session", value: await token(COMMAND_PAYLOAD()), domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
  await page.goto(`${BASE}/command?tab=stock&strength=${encodeURIComponent(S.id)}`, { waitUntil: "load" });
  await page.waitForSelector("[data-lot-certificate-alerts]", { timeout: 15000 }).catch(() => {});
  await sleep(1200);
  const banner = await page.evaluate((code) => { const b = document.querySelector("[data-lot-certificate-alerts]"); return b ? { text: b.innerText, hasLot: Boolean(b.querySelector(`[data-lot-certificate-alert="${code}"]`)) } : null; }, a1?.lotCode);
  check("Executive Office: the alert banner names the lot, VeriCert lot and that it stays released", banner?.hasLot && banner.text.includes(V1) && /stays released/i.test(banner.text), banner?.text.slice(0, 160));
  await page.evaluate(() => document.querySelector("[data-lot-certificate-alerts]")?.scrollIntoView({ block: "start" })); await sleep(300);
  await page.screenshot({ path: path.join(shots, "EO-alert-banner.png") });
  await page.evaluate(() => document.querySelector("[data-lots-table]")?.scrollIntoView({ block: "center" })); await sleep(300);
  await page.screenshot({ path: path.join(shots, "EO-lots-table.png") });
  const blocks = await page.evaluate(() => [...document.querySelectorAll("[data-lots-table] [data-lot]")].map((tr) => ({ lot: tr.dataset.lot, block: tr.querySelector("[data-release-block]")?.textContent ?? null })));
  check("Executive Office lots table: blocked lots say why (reconciliation; no published certificate; needs VeriCert number)",
    blocks.some((b) => /reconciliation/.test(b.block ?? "")) && blocks.some((b) => /needs VeriCert/i.test(b.block ?? "")), JSON.stringify(blocks));
  // Manage the no-VeriCert lot → choose a VeriCert number with no certificate is checked server-side; the reconciliation lot: approve not offered.
  const reconCode = blocks.find((b) => /reconciliation/.test(b.block ?? ""))?.lot;
  await page.click(`[data-manage-lot="${reconCode}"]`); await sleep(300);
  const approveDisabled = await page.evaluate(() => [...document.querySelectorAll("[data-lot-form] select")].find((s) => s.getAttribute("aria-label") === "Release status")?.querySelector("option[value=approved]")?.disabled);
  check("Executive Office: 'approved' isn't offered for the reconciliation lot (no interface route around it)", approveDisabled === true);
  await page.evaluate(() => [...document.querySelectorAll("[data-lot-form] button")].find((b) => b.textContent === "Cancel")?.click()); await sleep(200);
  // A pending lot whose saved VeriCert number has no certificate: choosing Approved shows the reason and disables Save.
  const lot3 = await receive(`VC-P5B-${tag}`);
  await page.goto(`${BASE}/command?tab=stock&strength=${encodeURIComponent(S.id)}`, { waitUntil: "load" }); await sleep(1500);
  const code3 = (await lotOf(lot3)).lotCode;
  await page.click(`[data-manage-lot="${code3}"]`); await sleep(300);
  await page.select("[data-lot-form] select[aria-label='Testing status']", "passed");
  await page.select("[data-lot-form] select[aria-label='Release status']", "approved"); await sleep(200);
  const form = await page.evaluate(() => ({ msg: document.querySelector("[data-release-blocked]")?.textContent ?? null, disabled: document.querySelector("[data-lot-form] button[type=submit]")?.disabled }));
  check("Executive Office: approving a lot without a published certificate shows the reason and can't be saved", form.msg?.includes(`VC-P5B-${tag}`) && /no published certificate/.test(form.msg) && form.disabled === true, JSON.stringify(form));
  await page.evaluate(() => document.querySelector("[data-release-blocked]")?.scrollIntoView({ block: "center" })); await sleep(200);
  await page.screenshot({ path: path.join(shots, "EO-release-blocked.png") });
  // Acknowledge from the banner.
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
  const disabledEmpty = await page.evaluate((code) => document.querySelector(`[data-acknowledge-lot-alert="${code}"]`)?.disabled, a1.lotCode);
  check("Executive Office: Acknowledge needs a note (disabled while empty)", disabledEmpty === true);
  await page.type(`[aria-label="Acknowledgment note for lot ${a1.lotCode}"]`, "Quarantining pending republication of the certificate");
  await page.click(`[data-acknowledge-lot-alert="${a1.lotCode}"]`); await sleep(1200);
  const after = await page.evaluate(() => ({ banner: Boolean(document.querySelector("[data-lot-certificate-alert]")), msg: document.querySelector("[data-lot-alert-message]")?.textContent ?? null }));
  check("Executive Office: acknowledged — the alert leaves the banner, with a confirmation", !after.banner && /Acknowledged/.test(after.msg ?? ""), JSON.stringify(after));
  await page.screenshot({ path: path.join(shots, "EO-alert-acknowledged.png") });
  await ctx.close();
}
await browser.close().catch(() => {}); edge.kill();
const ackRow = await one("SELECT acknowledged_at, acknowledged_by, acknowledgment_note FROM lot_certificate_alerts WHERE id = $1", [a1.id]);
check("acknowledgment stored: who, when and the note", Boolean(ackRow.acknowledged_by) && Boolean(ackRow.acknowledged_at) && /Quarantining/.test(ackRow.acknowledgment_note ?? ""), JSON.stringify(ackRow));
check("acknowledgment recorded in the lot's inventory history (with the note) and the activity log",
  (await movements(lot1)).some((m) => /certificate alert acknowledged/.test(m.reason) && /Quarantining/.test(m.note ?? "")) &&
  Number((await one("SELECT count(*)::int AS n FROM activity_log WHERE action = 'inventory.lot_certificate_alert_acknowledged' AND details LIKE $1", [`%${a1.lotCode}%`])).n) === 1);
check("acknowledging changed nothing else: the lot is still released", (await lotOf(lot1)).releaseStatus === "approved");
const reAck = await api(`/api/executive/lot-certificate-alerts/${a1.id}`, { method: "POST", cookie: COMMAND, body: { note: "again" } });
check("an acknowledged alert can't be acknowledged again (409)", reAck.status === 409);
const short = await api(`/api/executive/lot-certificate-alerts/${a1.id}`, { method: "POST", cookie: COMMAND, body: { note: "ok" } });
check("a note shorter than 3 characters is refused (400)", short.status === 400);
await alerts();
check("after acknowledgment the same release isn't alerted again", (await q("SELECT count(*)::int AS n FROM lot_certificate_alerts WHERE lot_id = $1", [lot1]))[0].n === 1);

// --- a new release of the lot is alerted afresh; the daily cron raises alerts too ---
await q("UPDATE coa_records SET public_visibility = 'public', published_at = now()::text WHERE id = $1", [cert1]);
await patchLot(lot1, { releaseStatus: "quarantined", reason: "re-check" });
await sleep(30);
const rel2 = await patchLot(lot1, { releaseStatus: "approved" });
await unpublish(cert1);
const cron = await api("/api/cron/reservations", { headers: { Authorization: "Bearer demo-cron" } });
check("the daily cron raises it (no Executive Office visit needed) and reports the count", rel2.status === 200 && cron.status === 200 && cron.data?.lotCertificateAlerts === 1, JSON.stringify(cron.data));
check("a new release after acknowledgment gets a new open alert", (await q("SELECT count(*)::int AS n FROM lot_certificate_alerts WHERE lot_id = $1 AND acknowledged_at IS NULL", [lot1]))[0].n === 1);
const cronNo = await api("/api/cron/reservations");
check("cron without its secret: refused (401), nothing raised", cronNo.status === 401);

// --- cleanup (local test certificates) ---
await q("DELETE FROM coa_records WHERE id = ANY($1)", [created]);
check("cleanup: local test certificates removed", (await q("SELECT count(*)::int AS n FROM coa_records WHERE id = ANY($1)", [created]))[0].n === 0);
await pool.end();
console.log(`\n[LOT-REL] ${pass} passed, ${fail} failed (${pass + fail} checks)${failures.length ? `\nFAILED: ${failures.join(" | ")}` : ""}`);
process.exit(fail ? 1 : 0);
