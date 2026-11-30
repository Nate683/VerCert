// LIVE, SIGNED-OUT, NON-MUTATING check of Certificate Connectivity (Phases 1–5) on https://vericertpeptides.com.
// Waits for the new build (the new staff-only alert route answers 401 instead of 404), then checks what a signed-out
// visitor can see: the per-strength public flag, the indicator in the search dropdown and View All overlay (shown
// exactly where the public list flags a strength, nowhere else), the hidden test certificate staying hidden, the
// product-page sign-in gate, and that the new staff and cron routes refuse anonymous requests. Page loads, typing and
// clicks only; nothing is created or changed. Screenshots → shots-live-cc/.
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import puppeteer from "puppeteer-core";

const BASE = "https://vericertpeptides.com";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const TEST_LOT = "LS-KPV102.V.2026"; // the one certificate record in production: a TEST record, pending, hidden
const shots = path.join(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, "$1"), "shots-live-cc");
fs.mkdirSync(shots, { recursive: true });
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [LIVE-CC] ${n}${d ? `  — ${d}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (p, init = {}) => { const r = await fetch(BASE + p, { redirect: "manual", ...init }); return { status: r.status, location: r.headers.get("location") ?? "", text: await r.text() }; };

// ---------- wait for the deploy (up to ~8 min) ----------
let live = false;
for (let i = 0; i < 48 && !live; i++) { live = (await get(`/api/executive/lot-certificate-alerts?v=${Date.now()}`)).status === 401; if (!live) await sleep(10000); }
check("the new build is live (/api/executive/lot-certificate-alerts exists, 401 signed out)", live);

// ---------- HTTP ----------
check("alert acknowledgment route refuses signed-out requests (401)", (await get("/api/executive/lot-certificate-alerts/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status === 401);
check("daily cron route refuses requests without its secret (401)", (await get("/api/cron/reservations")).status === 401);
const pub = JSON.parse((await get("/api/public-catalog")).text);
const S = pub.compounds.flatMap((c) => c.strengths.map((s) => ({ slug: c.slug, ...s })));
check("public list: strengths carry only label + price, plus `certified: true` where flagged (no lot, lab, purity or negative flag)",
  S.every((s) => ["label,price", "label,price,certified"].includes(Object.keys(s).filter((k) => k !== "slug").join()) && (s.certified === undefined || s.certified === true)));
const flagged = S.filter((s) => s.certified).map((s) => `${s.slug} ${s.label}`);
check("public list: certified flags match production (0 published certificates → none flagged)", flagged.length === 0, flagged.join(", ") || "none flagged");
const search = await get(`/api/verify/search?q=${encodeURIComponent(TEST_LOT)}`);
const sr = JSON.parse(search.text); const { query: _q, ...rest } = sr; void _q;
check("certificate search: the hidden TEST record is not returned (no groups, no exact lot, not in suggestions)", search.status === 200 && sr.groups.length === 0 && !sr.exactLot && !JSON.stringify(rest).includes(TEST_LOT), search.text.slice(0, 160));
const lot = await get(`/lot/${encodeURIComponent(TEST_LOT)}`);
check("lot page for the TEST record: 'No published certificate found'", /No published certificate found/.test(lot.text), `${lot.status}`);
check("/how-we-test loads (200)", (await get("/how-we-test")).status === 200);
const prod = await get("/shop/kpv");
check("product pages still require sign-in (signed-out /shop/kpv redirects to sign-in or registration)", [307, 308].includes(prod.status) && /\/(register|login)/.test(prod.location), `${prod.status} ${prod.location}`);
const order = await get("/order/VC-DOES-NOT-EXIST");
check("order page with an unknown reference shows no order data and doesn't error (no 500)", order.status !== 500 && !/Fulfilled from lot/i.test(order.text), `${order.status}`);

// ---------- browser: dropdown + overlay ----------
const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-live-cc-${Date.now()}`)}`, "--remote-debugging-port=9351", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9351" }); } catch { await sleep(250); } }
for (const [label, viewport] of [["desktop", { width: 1366, height: 860 }], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(viewport);
  await ctx.setCookie({ name: "vericert_age_ack", value: "1", domain: "vericertpeptides.com", path: "/" });
  await page.goto(`${BASE}/about`, { waitUntil: "load" }); await sleep(1500);
  const input = await page.evaluateHandle(() => [...document.querySelectorAll("[data-public-search]")].find((e) => e.offsetParent !== null)?.querySelector("input"));
  await input.focus(); await input.type("kpv"); await sleep(900);
  const d = await page.evaluate(() => ({ rows: document.querySelectorAll("[data-public-result]").length, ind: document.querySelectorAll("[data-public-results] [data-certificate-available]").length }));
  const want = flagged.filter((f) => f.startsWith("kpv ")).length;
  check(`${label} dropdown "kpv": results shown, indicator on ${want} strength(s)`, d.rows > 0 && d.ind === want, JSON.stringify(d));
  await page.screenshot({ path: path.join(shots, `dropdown-${label}.png`) });
  await page.evaluate(() => [...document.querySelectorAll("[data-view-all]")].find((b) => b.offsetParent !== null)?.click());
  await page.waitForSelector("[data-compound-row]", { visible: true, timeout: 15000 }).catch(() => {});
  await page.evaluate(() => { const i = document.querySelector("[data-compound-list] input"); if (i) { i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); } }); await sleep(500);
  const o = await page.evaluate(() => ({ rows: document.querySelectorAll("[data-compound-row]").length, ind: document.querySelectorAll("[data-compound-rows] [data-certificate-available]").length, negative: /no (published )?certificate/i.test(document.querySelector("[data-compound-rows]")?.innerText ?? "") }));
  check(`${label} View All overlay: ${pub.count} rows, indicator on exactly the ${flagged.length} flagged strength(s), no negative wording`, o.rows === pub.count && o.ind === flagged.length && !o.negative, JSON.stringify(o));
  await page.screenshot({ path: path.join(shots, `overlay-${label}.png`) });
  check(`${label}: no horizontal scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ctx.close();
}
await browser.close().catch(() => {}); edge.kill();
console.log(`\n[LIVE-CC] ${pass} passed, ${fail} failed (${pass + fail} checks)${failures.length ? `\nFAILED: ${failures.join(" | ")}` : ""}`);
process.exit(fail ? 1 : 0);
