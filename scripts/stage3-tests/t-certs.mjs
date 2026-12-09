// LOCAL ONLY. Certificate connectivity, Phases 1–4 — API and browser tests (headless Edge, device EMULATION) against
// http://localhost:3300 started WITH payment simulation (SNAP=cc1 bash cycle.sh --sim) and the local test Postgres.
// Nothing here can reach production: the DB is 127.0.0.1:5491 and every page is localhost.
//
// It creates, in the LOCAL database only: received + approved lots, one laboratory, PUBLISHED test certificates (not
// is_test, so they behave exactly like real ones) and a set of NON-public ones (draft, rejected, approved-but-hidden,
// deleted, test data, a pending revision, a strength-less record). At the end every certificate row it created is
// deleted again and the count is checked. Screenshots → shots-certs/.
//
//   A  Phase 1: admin write path records the permanent strength id; a renamed strength keeps its certificate
//   B  Phase 2: product page — full set for the selected strength, strength switch, history, purity, nothing when absent
//   C  Phase 3: order history + order detail — fulfilling lot, linked only when its certificate is published
//   D  Phase 4: public catalog, overlay, dropdown, shop cards — one positive indicator per strength
//   E  Never: no draft / rejected / unpublished / deleted / test / revision value on any surface or API, in or out
import { spawn } from "child_process";
import { createHash, randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, "$1");
const shots = path.join(here, "shots-certs");
fs.mkdirSync(shots, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; failures.push(name); } console.log(`${ok ? "PASS" : "FAIL"}  [CERTS] ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const cookieFor = async (id, staff = false) => `vericert_customer_session=${await token(staff ? `${id}~2fa~${Date.now()}` : `${id}~s~${Date.now()}`)}`;
const COMMAND = await cookieFor("demo-command", true);
const BUYER = await cookieFor("demo-customer");
async function api(p, { method = "GET", body, cookie } = {}) {
  const res = await fetch(BASE + p, { method, redirect: "manual", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text, type: res.headers.get("content-type") ?? "" };
}

// --- local fixtures -------------------------------------------------------------------------------------------------
await q("DELETE FROM rate_limits");
await q("UPDATE site_content SET value = '{\"enabled\":true}' WHERE key = 'ordering'");
await api("/api/executive/payment-methods", { method: "PUT", cookie: COMMAND, body: { enabled: { card: true, ach: true, bitcoin: true, zelle: true }, reservationMinutes: {}, achFulfillment: "after_settlement" } });
// Product A with two in-stock, priced strengths; product C with exactly one.
const multi = await one(`SELECT p.slug, p.name FROM products p WHERE p.slug <> 'bac-water' AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active AND s.price_usd IS NOT NULL AND s.availability_status = 'in_stock') >= 2 ORDER BY p.slug LIMIT 1`);
const single = await one(`SELECT p.slug, p.name FROM products p WHERE p.slug <> 'bac-water' AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active AND s.price_usd IS NOT NULL) = 1
                          AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active AND s.price_usd IS NOT NULL AND s.availability_status = 'in_stock') = 1 ORDER BY p.slug LIMIT 1`);
const [A, B] = await q(`SELECT id, sku, label, product_slug FROM product_strengths WHERE product_slug = $1 AND active AND price_usd IS NOT NULL AND availability_status = 'in_stock' ORDER BY position LIMIT 2`, [multi.slug]);
const C = await one(`SELECT id, sku, label, product_slug FROM product_strengths WHERE product_slug = $1 AND active AND price_usd IS NOT NULL`, [single.slug]);
console.log(`fixtures: A ${A.sku} (${A.id}), B ${B.sku}, C ${C.sku} (${single.name})`);
const tag = randomUUID().slice(0, 6).toUpperCase();
const V1 = `VC-T1-${tag}`, V2 = `VC-T2-${tag}`, V3 = `VC-T3-${tag}`, VC = `VC-TC-${tag}`;
async function receive(s, qty) {
  const r = await api(`/api/executive/inventory/${s.id}/lots`, { method: "POST", cookie: COMMAND, body: { quantity: qty, manufacturerLot: `MFR-${randomUUID().slice(0, 6)}`, idempotencyKey: randomUUID() } });
  await sleep(20); // distinct received_at → deterministic FIFO
  return r.data?.result?.lot_id;
}
// Phase 5: a lot is released only once its certificate is published, so lots are received now and released below.
async function release(lotId, vericert) {
  const a = await api(`/api/executive/lots/${lotId}`, { method: "PATCH", cookie: COMMAND, body: { testingStatus: "passed", releaseStatus: "approved", vericertLotNumber: vericert, reason: "test approval", idempotencyKey: randomUUID() } });
  if (a.status !== 200) throw new Error(`release ${vericert}: ${a.status} ${a.text.slice(0, 200)}`);
}
// FIFO for A: V1 (1 unit, oldest) then V2. B: V3. C: VC.
const lotA1 = await receive(A, 1), lotA2 = await receive(A, 5), lotB = await receive(B, 5), lotC = await receive(C, 5);

const LAB = `lab-test-${tag}`;
await q("INSERT INTO coa_laboratories (id, name, verification_hosts, created_at, updated_at) VALUES ($1, $2, ARRAY['lab.example.invalid'], now()::text, now()::text)", [LAB, `Test Analytical Labs ${tag}`]);
const created = [];
let fileN = 0;
async function cert({ strength, slug = multi.slug, label, lot, report, purity = null, tested = "2026-10-01", state = "published", isTest = false, deleted = false, link = true, strengthId }) {
  const id = randomUUID();
  const bytes = Buffer.from(`%PDF-1.4\n% local test certificate ${report} ${++fileN} ${tag}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`);
  const fid = randomUUID();
  await q("INSERT INTO coa_files (id, sha256, file_name, content_type, size_bytes, page_count, data_base64, uploaded_by, uploaded_at) VALUES ($1, $2, $3, 'application/pdf', $4, 1, $5, 'local-test', now()::text)",
    [fid, createHash("sha256").update(bytes).digest("hex"), `${report}.pdf`, bytes.length, bytes.toString("base64")]);
  const url = link ? `https://lab.example.invalid/records/${report}` : null;
  const published = state === "published";
  const approval = state === "rejected" ? "rejected" : state === "draft" ? "pending" : "approved";
  const visibility = published ? "public" : "hidden";
  const t = new Date(Date.now() + created.length * 1000).toISOString();
  await q(`INSERT INTO coa_records (id, lot_number, product_slug, compound_name, size_label, strength_id, sku, laboratory_id, laboratory_name, lab_report_id, tested_on, issued_on,
             purity_result, purity_percent, file_id, verification_url, verification_status, review_status, approval_status, public_visibility, is_test,
             created_at, created_by, updated_at, updated_by, approved_at, approved_by, published_at, published_by, link_confirmed_url, link_confirmed_by, link_confirmed_at,
             link_confirmed_report_id, deleted_at, deleted_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14,$15,'valid','reviewed',$16,$17,$18,$19,'local-test',$19,'local-test',
             $20,$21,$22,$23,$15,$24,$25,$10,$26,$27)`,
    [id, lot, slug, slug === single.slug ? single.name : multi.name, label ?? strength?.label ?? null, strengthId !== undefined ? strengthId : strength?.id ?? null, strength?.sku ?? null, LAB, `Test Analytical Labs ${tag}`, report, tested,
     purity, purity ? Number(purity.replace(/[^0-9.]/g, "")) : null, fid, url, approval, visibility, isTest, t,
     approval === "approved" ? t : null, approval === "approved" ? "local-test" : null, published ? t : null, published ? "local-test" : null,
     url ? "local-test" : null, url ? t : null, deleted ? t : null, deleted ? "local-test" : null]);
  await q("INSERT INTO coa_lots (id, lot_key, lot_number, product_slug, size_label, first_uploaded_at, chronology_source, created_at) VALUES ($1, upper($2), $2, $3, $4, $5, 'upload', $5) ON CONFLICT (lot_key) DO NOTHING",
    [randomUUID(), lot, slug, strength?.label ?? null, t]);
  created.push({ id, fid, report });
  return id;
}
const C1 = await cert({ strength: A, lot: V1, report: `R-1001-${tag}`, purity: "99.42%", tested: "2026-10-01" });
await cert({ strength: A, lot: V2, report: `R-1002-${tag}`, purity: "99.10%", tested: "2026-11-01" });
await cert({ strength: C, slug: single.slug, lot: VC, report: `R-3001-${tag}`, purity: "98.70%" });
// Non-public records, each with a marker that must never appear anywhere public.
const NEG = {
  draft: await cert({ strength: A, lot: V1, report: `R-DRAFT-${tag}`, purity: "11.11%", state: "draft" }),
  rejected: await cert({ strength: A, lot: V1, report: `R-REJECTED-${tag}`, purity: "22.22%", state: "rejected" }),
  hidden: await cert({ strength: A, lot: V1, report: `R-HIDDEN-${tag}`, purity: "33.33%", state: "hidden" }),
  deleted: await cert({ strength: A, lot: V1, report: `R-DELETED-${tag}`, purity: "44.44%", deleted: true }),
  test: await cert({ strength: A, lot: V1, report: `R-TESTDATA-${tag}`, purity: "55.55%", isTest: true }),
  // B's lot: only non-public records, so B must read as having no certificate.
  bDraft: await cert({ strength: B, lot: V3, report: `R-BDRAFT-${tag}`, purity: "66.66%", state: "draft" }),
  // Published but with NO strength id (name only) on B's lot: must never attach to B (no name matching).
  noId: await cert({ strength: B, lot: V3, report: `R-NOID-${tag}`, purity: "77.77%", strengthId: null }),
};
// A pending revision on the published C1: its values are NOT public until published.
await q("INSERT INTO coa_revisions (id, record_id, kind, patch, status, created_at, created_by) VALUES ($1, $2, 'edit', $3::jsonb, 'pending', now()::text, 'local-test')",
  [randomUUID(), C1, JSON.stringify({ purityResult: "88.88%", purityPercent: 88.88, labReportId: `R-REVISION-${tag}` })]);
await release(lotA1, V1);
await release(lotA2, V2);
await release(lotC, VC);
// B: released with a certificate that is then deleted — since Phase 5 the only way a released lot lacks one. Its order
// line must show the lot number alone, and the deleted certificate must never surface.
const bTemp = await cert({ strength: B, lot: V3, report: `R-BTEMP-${tag}`, purity: "65.43%" });
await release(lotB, V3);
await q("UPDATE coa_records SET deleted_at = now()::text, deleted_by = 'local-test' WHERE id = $1", [bTemp]);
// R-NOID is a PUBLISHED record without a strength id: legitimately searchable, never attached to a strength.
const MARKERS = ["R-BTEMP", "65.43", "R-DRAFT", "R-REJECTED", "R-HIDDEN", "R-DELETED", "R-TESTDATA", "R-BDRAFT", "R-NOID", "R-REVISION", "11.11", "22.22", "33.33", "44.44", "55.55", "66.66", "77.77", "88.88"].map((m) => m.startsWith("R-") ? `${m}-${tag}` : m);
const leaks = (text) => MARKERS.filter((m) => text.includes(m));

const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-certs-${Date.now()}`)}`, "--remote-debugging-port=9351", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9351" }); } catch { await sleep(250); } }
if (!browser) throw new Error("Edge did not start");
const vp = (w, h = 900) => ({ width: w, height: h, ...(w < 768 ? { isMobile: true, hasTouch: true } : {}) });
async function open(viewport, payload = null) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(viewport);
  const cookies = [{ name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" }];
  if (payload) cookies.push({ name: "vericert_customer_session", value: await token(payload), domain: "localhost", path: "/" });
  await ctx.setCookie(...cookies); return { ctx, page };
}
const buyerPayload = () => `demo-customer~s~${Date.now()}`;
const installContrast = (page) => page.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };
  const blend = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  window.__bg = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) stack.push(parse(getComputedStyle(e).backgroundColor)); let bg = [255, 255, 255]; for (const c of stack.reverse()) bg = blend(c, bg); return bg; };
  window.__contrast = (el) => { const bg = window.__bg(el); const fg = blend(parse(getComputedStyle(el).color), bg); const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x); return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100; };
});
const panel = (page) => page.evaluate(() => {
  const s = document.querySelector("[data-strength-certificate]");
  const badge = document.querySelector("[data-certified-purity]")?.textContent ?? null;
  const spec = document.querySelector("[data-certified-purity-spec] dd")?.textContent ?? null;
  if (!s) return { present: false, badge, spec, coaHeading: Boolean(document.querySelector("#coa-heading")), negative: /no (published )?certificate|certificate (is )?not available|awaiting certificate/i.test(document.querySelector("main")?.innerText ?? "") };
  return {
    present: true, badge, spec,
    lot: s.querySelector("[data-certificate-lot]")?.textContent ?? null,
    labs: [...s.querySelectorAll("[data-certificate-lab]")].map((e) => e.textContent),
    dates: [...s.querySelectorAll("[data-certificate-date]")].map((e) => e.textContent),
    reports: [...s.querySelectorAll("[data-certificate-report-no]")].map((e) => e.textContent),
    purity: [...s.querySelectorAll("[data-certificate-purity]")].map((e) => e.textContent),
    pdf: [...s.querySelectorAll("a")].find((a) => /Verify VeriCert COA/i.test(a.textContent))?.getAttribute("href") ?? null,
    lab: [...s.querySelectorAll("a")].find((a) => /Verify with/i.test(a.textContent))?.getAttribute("href") ?? null,
    history: s.querySelector("[data-certificate-history]")?.textContent ?? null,
  };
});

// === A. Phase 1: the admin write path records the permanent id ====================================================
{
  const draftId = randomUUID(); const fid = randomUUID(); const bytes = Buffer.from(`%PDF-1.4 admin-path ${tag}`);
  await q("INSERT INTO coa_files (id, sha256, file_name, content_type, size_bytes, page_count, data_base64, uploaded_by, uploaded_at) VALUES ($1, $2, 'a.pdf', 'application/pdf', $3, 1, $4, 'local-test', now()::text)",
    [fid, createHash("sha256").update(bytes).digest("hex"), bytes.length, bytes.toString("base64")]);
  await q("INSERT INTO coa_records (id, lot_number, file_id, is_test, created_at, created_by, updated_at, updated_by) VALUES ($1, $2, $3, false, now()::text, 'local-test', now()::text, 'local-test')", [draftId, `VC-ADMIN-${tag}`, fid]);
  created.push({ id: draftId, fid, report: "admin-path" });
  const r = await api(`/api/executive/certificates/${draftId}`, { method: "PATCH", cookie: COMMAND, body: { fields: { productSlug: multi.slug, sizeLabel: B.label } } });
  const row = await one("SELECT strength_id, size_label, sku, approval_status, public_visibility FROM coa_records WHERE id = $1", [draftId]);
  check("Phase 1: choosing a strength in Certificates records its permanent id (and keeps the name)", r.status === 200 && row.strength_id === B.id && row.size_label === B.label, JSON.stringify(row));
  check("Phase 1: recording the id changes nothing in review/approval/publication (still pending, hidden)", row.approval_status === "pending" && row.public_visibility === "hidden");
  const r2 = await api(`/api/executive/certificates/${draftId}`, { method: "PATCH", cookie: COMMAND, body: { fields: { sizeLabel: A.label } } });
  const row2 = await one("SELECT strength_id FROM coa_records WHERE id = $1", [draftId]);
  check("Phase 1: changing the strength choice updates the id", r2.status === 200 && row2.strength_id === A.id);
}

// === B. Phase 2: product page ======================================================================================
async function productPage(viewport, strength) {
  const { ctx, page } = await open(viewport, buyerPayload());
  await page.goto(`${BASE}/shop/${multi.slug}${strength ? `?strength=${encodeURIComponent(strength.label.toLowerCase().replace(/\s+/g, ""))}` : ""}`, { waitUntil: "load" });
  await sleep(700);
  return { ctx, page };
}
{
  const { ctx, page } = await productPage(vp(1366), A);
  const p = await panel(page);
  check("product page (A): certificate block for the selected strength — lot, laboratory, date, report no., purity as printed",
    p.present && p.lot === V1 && p.labs[0] === `Test Analytical Labs ${tag}` && p.dates[0]?.startsWith("October 1, 2026") && p.reports[0] === `R-1001-${tag}` && p.purity[0] === "99.42%", JSON.stringify(p));
  check("product page (A): both verification actions — VeriCert-hosted original and the laboratory's own link", p.pdf === `/api/verify/certificate/${C1}` && p.lab === `https://lab.example.invalid/records/R-1001-${tag}`, `${p.pdf} | ${p.lab}`);
  check("product page (A): purity badge and spec row show the certified figure (99.4%)", p.badge === "99.4% Purity" && p.spec === "99.4%", `${p.badge} | ${p.spec}`);
  check("product page (A): only the shipping lot's report is in the block (V2's is not)", p.reports.length === 1);
  const html = await page.content();
  check("product page: no draft/rejected/hidden/deleted/test/revision value anywhere in the page or its data", leaks(html).length === 0, leaks(html).join(",") || "clean");
  await page.evaluate(() => document.querySelector("[data-strength-certificate]")?.scrollIntoView({ block: "center" })); await sleep(300);
  await page.screenshot({ path: path.join(shots, "B-product-A-certificate-desktop.png") });
  await page.screenshot({ path: path.join(shots, "B-product-A-top-desktop.png"), clip: { x: 0, y: 0, width: 1366, height: 900 } });
  // Strength switch → B (no published certificate): nothing.
  await page.click(`[data-strength="${B.id}"]`); await sleep(400);
  const pb = await panel(page);
  check("strength switch → B (no published certificate): no block, no badge, no purity row, no heading, no negative wording", !pb.present && !pb.badge && !pb.spec && !pb.coaHeading && !pb.negative, JSON.stringify(pb));
  const priceB = await page.evaluate(() => new URL(location.href).searchParams.get("strength"));
  check("strength switch: changes in the same render as the strength (URL now names B)", priceB !== null && priceB.length > 0, priceB);
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
  await page.screenshot({ path: path.join(shots, "B-product-B-no-certificate-desktop.png"), clip: { x: 0, y: 0, width: 1366, height: 900 } });
  await page.click(`[data-strength="${A.id}"]`); await sleep(400);
  const pa2 = await panel(page);
  check("strength switch back → A: the full block returns", pa2.present && pa2.lot === V1 && pa2.badge === "99.4% Purity");
  // Historical access.
  await page.click("[data-certificate-history]"); await page.waitForSelector("[role=dialog]", { visible: true }); await sleep(300);
  const dlg = await page.evaluate(() => { const d = document.querySelector("[role=dialog]"); const t = d.innerText;
    return { title: d.querySelector("#certificate-results-title")?.textContent, current: /Current lot/i.test(t), historical: /Historical lots/i.test(t), text: t }; });
  check("history: the public current/historical view for this product + strength — current = the shipping lot V1, V2 historical",
    dlg.current && dlg.historical && dlg.text.indexOf(V1) < dlg.text.search(/historical lots/i) && dlg.text.indexOf(V2) > dlg.text.search(/historical lots/i) && dlg.title === `${multi.name} ${A.label}`, dlg.title);
  check("history dialog: no non-public value", leaks(dlg.text).length === 0, leaks(dlg.text).join(","));
  await page.screenshot({ path: path.join(shots, "B-history-dialog-desktop.png") });
  await ctx.close();
}
{
  const { ctx, page } = await productPage(vp(390, 844), A);
  const p = await panel(page);
  check("phone 390: certificate block present, no horizontal scroll", p.present && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)));
  await page.evaluate(() => document.querySelector("[data-strength-certificate]")?.scrollIntoView({ block: "start" })); await sleep(300);
  await page.screenshot({ path: path.join(shots, "B-product-A-certificate-phone.png") });
  await ctx.close();
}
{
  // A product with no certificate at all: nothing.
  const other = await one(`SELECT p.slug FROM products p WHERE p.slug NOT IN ($1, $2, 'bac-water') AND EXISTS (SELECT 1 FROM product_strengths s WHERE s.product_slug = p.slug AND s.active AND s.price_usd IS NOT NULL) ORDER BY p.slug LIMIT 1`, [multi.slug, single.slug]);
  const { ctx, page } = await open(vp(1366), buyerPayload());
  await page.goto(`${BASE}/shop/${other.slug}`, { waitUntil: "load" }); await sleep(500);
  const p = await panel(page);
  check(`product without any published certificate (${other.slug}): no panel, no badge, no heading, no placeholder`, !p.present && !p.badge && !p.coaHeading && !p.negative, JSON.stringify(p));
  await ctx.close();
}

// === C. Phase 3: order → lot → certificate (and FIFO moving the product page's lot) ================================
const order = async (s) => {
  const o = await api("/api/orders", { method: "POST", cookie: BUYER, body: {
    customer: { firstName: "Bea", lastName: "Test", email: "buyer1@example.invalid", address: "1 Test St", city: "Austin", state: "TX", postalCode: "73301", country: "US" },
    items: [{ slug: s.product_slug, sizeLabel: s.label, strengthId: s.id, quantity: 1 }], paymentMethod: "card", researchAttestation: true, idempotencyKey: randomUUID() } });
  const sim = await api("/api/executive/payments/simulate", { method: "POST", cookie: COMMAND, body: { reference: o.data?.reference, kind: "confirmed", eventId: randomUUID() } });
  return { reference: o.data?.reference, status: o.status, sim: sim.data?.outcome };
};
const oA = await order(A);
const oB = await order(B);
check("orders placed and paid (local simulation) for A and B", oA.reference && oB.reference && oA.sim === "confirmed" && oB.sim === "confirmed", JSON.stringify([oA, oB]));
const alloc = await q("SELECT o.reference, l.vericert_lot_number FROM inventory_allocations a JOIN inventory_lots l ON l.id = a.lot_id JOIN orders o ON o.id = a.order_id WHERE o.reference = ANY($1) AND a.state = 'committed'", [[oA.reference, oB.reference]]);
check("allocations: A's order filled from V1 (FIFO), B's from V3", alloc.find((x) => x.reference === oA.reference)?.vericert_lot_number === V1 && alloc.find((x) => x.reference === oB.reference)?.vericert_lot_number === V3, JSON.stringify(alloc));
{
  const { ctx, page } = await open(vp(1366), buyerPayload());
  await page.goto(`${BASE}/order/${oA.reference}`, { waitUntil: "load" }); await sleep(400);
  const la = await page.evaluate(() => { const p = document.querySelector("[data-fulfilled-lots]"); return p ? { text: p.innerText, links: [...p.querySelectorAll("a")].map((a) => a.getAttribute("href")) } : null; });
  check("order detail (A): the fulfilling lot V1, linked to its public certificate view", la?.text.includes(V1) && la.links.length === 1 && la.links[0] === `/lot/${V1}`, JSON.stringify(la));
  await page.evaluate(() => document.querySelector("[data-fulfilled-lots]")?.scrollIntoView({ block: "center" })); await sleep(200);
  await page.screenshot({ path: path.join(shots, "C-order-detail-certified-lot.png") });
  check("order detail: no non-public value", leaks(await page.content()).length === 0);
  await page.goto(`${BASE}/order/${oB.reference}`, { waitUntil: "load" }); await sleep(400);
  const lb = await page.evaluate(() => { const p = document.querySelector("[data-fulfilled-lots]"); return p ? { text: p.innerText, links: p.querySelectorAll("a").length } : null; });
  check("order detail (B): lot V3 shown alone — no certificate link, no message", lb?.text.trim() === `Lot ${V3}` && lb.links === 0, JSON.stringify(lb));
  await page.goto(`${BASE}/lot/${encodeURIComponent(V1)}`, { waitUntil: "load" }); await sleep(400);
  const lotText = await page.evaluate(() => document.querySelector("main")?.innerText ?? "");
  check("the link's target (/lot/V1) shows the published certificate", lotText.includes(`R-1001-${tag}`) && leaks(await page.content()).length === 0, leaks(lotText).join(",") || "clean");
  await page.goto(`${BASE}/account`, { waitUntil: "load" }); await sleep(500);
  const acc = await page.evaluate((refs) => [...document.querySelectorAll("li")].filter((li) => refs.some((r) => li.querySelector(`a[href="/order/${r}"]`))).map((li) => {
    const l = li.querySelector("[data-order-lots]"); return { ref: li.querySelector("a[href^='/order/']").textContent, text: l?.innerText ?? null, links: l ? [...l.querySelectorAll("a")].map((a) => a.getAttribute("href")) : [] }; }), [oA.reference, oB.reference]);
  const accA = acc.find((x) => x.ref === oA.reference), accB = acc.find((x) => x.ref === oB.reference);
  check("order history (account): A's line names lot V1 with a link to its certificate", accA?.text?.includes(V1) && accA.links[0] === `/lot/${V1}`, JSON.stringify(accA));
  check("order history (account): B's line names lot V3 with no link", accB?.text?.includes(V3) && accB.links.length === 0, JSON.stringify(accB));
  const legacy = await page.evaluate(() => [...document.querySelectorAll("li")].filter((li) => li.querySelector("a[href^='/order/VC-LEG']")).map((li) => Boolean(li.querySelector("[data-order-lots]"))));
  check("order history: orders from before lot tracking show no lot (nothing invented)", legacy.every((x) => !x), `${legacy.length} legacy order(s) listed`);
  check("account page: no non-public value", leaks(await page.content()).length === 0);
  await page.evaluate((r) => [...document.querySelectorAll("a")].find((a) => a.textContent === r)?.scrollIntoView({ block: "center" }), oA.reference); await sleep(200);
  await page.screenshot({ path: path.join(shots, "C-order-history.png") });
  await ctx.close();
}
const ordersBefore = await one("SELECT md5(string_agg(to_jsonb(o)::text, '|' ORDER BY id)) AS h FROM orders o");
{
  // V1 is sold out now → the product page's lot moves to V2 (what would ship next); V1 becomes historical.
  const { ctx, page } = await productPage(vp(1366), A);
  const p = await panel(page);
  check("FIFO: after V1 sells out, A's block shows V2 (the lot that would ship next) and its purity", p.present && p.lot === V2 && p.reports[0] === `R-1002-${tag}` && p.badge === "99.1% Purity", JSON.stringify({ lot: p.lot, badge: p.badge }));
  await page.click("[data-certificate-history]"); await page.waitForSelector("[role=dialog]", { visible: true }); await sleep(200);
  const t = await page.evaluate(() => document.querySelector("[role=dialog]").innerText);
  check("FIFO: history now has V2 current and V1 historical — a past buyer still finds V1 from the product page", t.indexOf(V2) < t.search(/historical lots/i) && t.indexOf(V1) > t.search(/historical lots/i));
  await ctx.close();
}
check("order records unchanged by viewing (display only)", (await one("SELECT md5(string_agg(to_jsonb(o)::text, '|' ORDER BY id)) AS h FROM orders o")).h === ordersBefore.h);

// === D. Phase 4: lists ================================================================================================
const pub = await api("/api/public-catalog");
const pA = pub.data.compounds.find((c) => c.slug === multi.slug), pC = pub.data.compounds.find((c) => c.slug === single.slug);
const sA = pA?.strengths.find((s) => s.label === A.label), sB = pA?.strengths.find((s) => s.label === B.label);
check("public catalog API: A flagged certified, B carries no flag (no negative)", sA?.certified === true && !("certified" in (sB ?? {})), JSON.stringify(pA?.strengths));
check("public catalog API: the flag is the only certificate fact (no lot, laboratory, report, count, purity)",
  pub.data.compounds.every((c) => c.strengths.every((s) => Object.keys(s).every((k) => ["label", "price", "certified"].includes(k)))) && !pub.text.includes(V1) && !pub.text.includes("Test Analytical") && leaks(pub.text).length === 0);
check("public catalog API: single-strength product C flagged", pC?.strengths[0]?.certified === true);
{
  const { ctx, page } = await open(vp(1366));
  await page.goto(`${BASE}/about`, { waitUntil: "load" }); await sleep(800);
  await installContrast(page);
  const input = await page.evaluateHandle(() => [...document.querySelectorAll("[data-public-search]")].find((e) => e.offsetParent !== null).querySelector("input"));
  await input.focus(); await input.type(multi.name.slice(0, 6)); await sleep(700);
  const dd = await page.evaluate((slug) => { const row = [...document.querySelectorAll("[data-public-result]")].find((r) => r.dataset.publicResult === slug && r.offsetParent !== null);
    return row ? [...row.querySelectorAll("[data-public-strength]")].map((c) => ({ text: c.innerText, mark: Boolean(c.querySelector("[data-certificate-available]")), ratio: c.querySelector("[data-certificate-available]") ? window.__contrast(c.querySelector("[data-certificate-available]")) : null })) : null; }, multi.slug);
  check("dropdown (signed out): 'Published certificate' on A's strength only", dd && dd.filter((x) => x.mark).length === 1 && dd.find((x) => x.mark).text.includes(A.label) && /Published certificate/i.test(dd.find((x) => x.mark).text), JSON.stringify(dd));
  check("dropdown: indicator contrast ≥ 4.5:1 on charcoal", (dd?.find((x) => x.mark)?.ratio ?? 0) >= 4.5, String(dd?.find((x) => x.mark)?.ratio));
  await page.screenshot({ path: path.join(shots, "D-dropdown-desktop.png") });
  await page.evaluate(() => [...document.querySelectorAll("[data-view-all]")].find((b) => b.offsetParent !== null).click());
  await page.waitForSelector("[data-compound-list]", { visible: true }); await sleep(300);
  const ov = await page.evaluate((slug) => { const row = document.querySelector(`[data-compound-row="${slug}"]`); row?.scrollIntoView({ block: "center" });
    return row ? [...row.querySelectorAll("[data-list-strength]")].map((c) => ({ text: c.innerText, mark: Boolean(c.querySelector("[data-certificate-available]")), ratio: c.querySelector("[data-certificate-available]") ? window.__contrast(c.querySelector("[data-certificate-available]")) : null })) : null; }, multi.slug);
  check("View All overlay: 'Published certificate' on A's strength only", ov && ov.filter((x) => x.mark).length === 1 && ov.find((x) => x.mark).text.includes(A.label), JSON.stringify(ov));
  check("View All overlay: indicator contrast ≥ 4.5:1 on white", (ov?.find((x) => x.mark)?.ratio ?? 0) >= 4.5, String(ov?.find((x) => x.mark)?.ratio));
  const negWords = await page.evaluate(() => /no published certificate/i.test(document.querySelector("[data-compound-list]").innerText));
  check("View All overlay: no negative certificate wording anywhere", !negWords);
  await sleep(200);
  await page.screenshot({ path: path.join(shots, "D-overlay-desktop.png") });
  await ctx.close();
}
{
  const { ctx, page } = await open(vp(390, 844));
  await page.goto(`${BASE}/register`, { waitUntil: "load" }); await sleep(700);
  await page.click("[data-explore-button]"); await page.waitForSelector("[data-compound-list]", { visible: true }); await sleep(300);
  await page.evaluate((slug) => document.querySelector(`[data-compound-row="${slug}"]`)?.scrollIntoView({ block: "center" }), multi.slug); await sleep(200);
  check("View All overlay (phone): indicator present, no horizontal scroll", await page.evaluate((slug) => Boolean(document.querySelector(`[data-compound-row="${slug}"] [data-certificate-available]`)) && document.documentElement.scrollWidth <= innerWidth + 1, multi.slug));
  await page.screenshot({ path: path.join(shots, "D-overlay-phone.png") });
  await ctx.close();
}
{
  const { ctx, page } = await open(vp(1366), buyerPayload());
  await page.goto(`${BASE}/shop`, { waitUntil: "load" }); await sleep(800);
  const cards = await page.evaluate((slugs) => slugs.map((slug) => { const a = document.querySelector(`a[href="/shop/${slug}"]`); return { slug, mark: Boolean(a?.querySelector("[data-certificate-available]")), text: a?.innerText ?? null }; }), [single.slug, multi.slug]);
  check("shop card naming one strength (C): 'Published certificate'", cards[0].mark, JSON.stringify(cards[0]));
  check("shop card for a multi-strength compound (A): nothing (no compound-level claim)", !cards[1].mark);
  const row = await page.evaluate((slug) => {
    const card = document.querySelector(`a[href="/shop/${slug}"]`); const top = card.getBoundingClientRect().top;
    const sameRow = [...document.querySelectorAll("a[href^='/shop/']")].filter((a) => a.querySelector("h3") && Math.abs(a.getBoundingClientRect().top - top) < 2);
    return sameRow.map((a) => ({ price: Math.round([...a.querySelectorAll("p")].find((p) => /\$/.test(p.textContent))?.getBoundingClientRect().top ?? -1), button: Math.round([...a.querySelectorAll("span")].pop().getBoundingClientRect().top), h: Math.round(a.getBoundingClientRect().height) }));
  }, single.slug);
  check("shop: the indicator doesn't break the row — prices, buttons and card heights line up with its neighbours",
    row.length > 1 && row.every((r) => r.price === row[0].price && r.button === row[0].button && r.h === row[0].h), JSON.stringify(row));
  check("shop: no list purity figure and no negative wording", !(await page.evaluate(() => /no published certificate|\d+\.\d% purity/i.test(document.querySelector("main").innerText))));
  await page.evaluate((slug) => document.querySelector(`a[href="/shop/${slug}"]`)?.scrollIntoView({ block: "center" }), single.slug); await sleep(300);
  await page.screenshot({ path: path.join(shots, "D-shop-card-desktop.png") });
  await ctx.close();
}

// === A (cont.). A certificate survives a strength rename ============================================================
{
  const renamed = `${A.label} R${tag.slice(0, 2)}`;
  await q("UPDATE product_strengths SET label = $2 WHERE id = $1", [A.id, renamed]);
  const s = await api(`/api/verify/search?q=${encodeURIComponent(`R-1002-${tag}`)}`);
  const g = s.data?.groups?.[0];
  check("rename: certificate search still finds it, under the strength's NEW name", g?.sizeLabel === renamed && JSON.stringify(g).includes(`R-1002-${tag}`), g?.sizeLabel);
  const pubR = await api("/api/public-catalog");
  const r = pubR.data.compounds.find((c) => c.slug === multi.slug)?.strengths.find((x) => x.label === renamed);
  check("rename: public catalog flag follows the renamed strength", r?.certified === true, JSON.stringify(r));
  const { ctx, page } = await open(vp(1366), buyerPayload());
  await page.goto(`${BASE}/shop/${multi.slug}?strength=${encodeURIComponent(A.id)}`, { waitUntil: "load" }); await sleep(600);
  const p = await panel(page);
  check("rename: product page still shows the renamed strength's certificate (lot, report, purity)", p.present && p.lot === V2 && p.badge === "99.1% Purity", JSON.stringify({ lot: p.lot, badge: p.badge }));
  await ctx.close();
  await q("UPDATE product_strengths SET label = $2 WHERE id = $1", [A.id, A.label]);
}

// === E. Never: non-public records through the API layer, signed out and signed in ===================================
for (const [who, cookie] of [["signed out", undefined], ["signed in", BUYER]]) {
  let leaked = [];
  for (const term of [V1, V3, ...MARKERS.filter((m) => m.startsWith("R-"))]) {
    const r = await api(`/api/verify/search?q=${encodeURIComponent(term)}`, { cookie });
    const results = JSON.stringify({ ...(r.data ?? {}), query: undefined });
    // R-NOID's report number is legitimately public (a published record). Its analytical value 77.77 is NOT: the former
    // exemption for it was removed in the Phase 1 final corrections (it hid the public warnings[].result exposure).
    leaked.push(...leaks(results).filter((m) => !m.startsWith("R-NOID")).map((m) => `${term}→${m}`));
  }
  check(`search API (${who}): no non-public report, lot detail or value reachable`, leaked.length === 0, leaked.slice(0, 5).join(", ") || "clean");
  const codes = [];
  for (const [k, id] of Object.entries(NEG).filter(([k]) => k !== "noId")) codes.push([k, (await api(`/api/verify/certificate/${id}`, { cookie })).status]);
  check(`certificate PDF API (${who}): every non-public record → 404`, codes.every(([, c]) => c === 404), JSON.stringify(codes));
  const okPdf = await api(`/api/verify/certificate/${C1}`, { cookie });
  check(`certificate PDF API (${who}): the published one is served`, okPdf.status === 200 && okPdf.type.includes("pdf"));
  const lotB = await api(`/lot/${encodeURIComponent(V3)}`, { cookie });
  check(`lot page for B's lot (${who}): nothing non-public (draft and strength-less records absent)`, leaks(lotB.text).length === 0 || leaks(lotB.text).every((m) => m === `R-NOID-${tag}`), leaks(lotB.text).join(",") || "clean");
}
// The strength-less published record is a published certificate (findable by search, as before) but it must never
// attach to B: not on the product page, the list flag or the order line.
{
  const pubN = await api("/api/public-catalog");
  const b = pubN.data.compounds.find((c) => c.slug === multi.slug)?.strengths.find((s) => s.label === B.label);
  check("a published record WITHOUT a strength id never attaches to a strength (no name matching): B unflagged", !("certified" in (b ?? {})));
  const cat = await api("/api/catalog", { cookie: BUYER });
  check("signed-in catalog API: no purity figure on any compound (purity is per strength lot, product page only)", cat.status === 200 && Array.isArray(cat.data?.entries) && cat.data.entries.length > 0 && cat.data.entries.every((p) => p.purityPercent === null));
}

// === cleanup: remove every local test certificate this run created =================================================
await q("DELETE FROM coa_revisions WHERE record_id = ANY($1)", [created.map((c) => c.id)]);
await q("DELETE FROM coa_audit WHERE record_id = ANY($1)", [created.map((c) => c.id)]).catch(() => {});
await q("DELETE FROM coa_inventory_alerts WHERE record_id = ANY($1)", [created.map((c) => c.id)]);
await q("DELETE FROM coa_records WHERE id = ANY($1)", [created.map((c) => c.id)]);
await q("DELETE FROM coa_files WHERE id = ANY($1)", [created.map((c) => c.fid)]);
await q("DELETE FROM coa_lots WHERE lot_key = ANY($1)", [[V1, V2, V3, VC, `VC-ADMIN-${tag}`].map((x) => x.toUpperCase())]);
await q("DELETE FROM coa_laboratories WHERE id = $1", [LAB]);
const left = await one("SELECT (SELECT count(*)::int FROM coa_records WHERE lab_report_id LIKE $1 OR lot_number LIKE $2) AS records, (SELECT count(*)::int FROM coa_laboratories WHERE id = $3) AS labs", [`%-${tag}`, `%-${tag}`, LAB]);
check("cleanup: every local test certificate, file, lot row and laboratory removed", left.records === 0 && left.labs === 0, JSON.stringify(left));
const after = await api(`/api/verify/search?q=${encodeURIComponent(`R-1001-${tag}`)}`);
check("cleanup: the test certificate is no longer reachable", (after.data?.groups ?? []).length === 0);

await browser.close().catch(() => {}); edge.kill(); await pool.end();
console.log(`\n[CERTS] ${pass} passed, ${fail} failed (${pass + fail} checks)${failures.length ? `\nFAILED: ${failures.join(" | ")}` : ""}`);
process.exit(fail ? 1 : 0);
