// LOCAL ONLY — Certificates Phase 1 remediation, CP9: dedicated desktop (1440 px) and phone-emulation (390 px)
// screenshots of the full certificate record editor, on the final build against fresh snap_rem. One REPRESENTATIVE
// FIXTURE (Certificate B, the two-component blend, via rem-fixtures.mjs) uploaded through the real route. Nothing is
// published or approved. Screenshots → <repo>/docs/certificates-phase1-remediation/e01–e02 (INDEX.md is not touched).
//   SNAP=rem bash p1-app-one.sh rem/final4-editor-shots.txt t-coa-editor-shots.mjs
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { positionedPdf, CERT_B_PAGES } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SHOTS = process.env.SHOTS_DIR || "C:/Users/NateR/OneDrive/Desktop/VeriCert/docs/certificates-phase1-remediation";
fs.mkdirSync(SHOTS, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [EDITOR-SHOTS] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COOKIE = await token(`demo-command~2fa~${Date.now()}`);
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: `vericert_customer_session=${COOKIE}` }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", form: f }); };

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 4).toUpperCase();
const published0 = (await one("SELECT count(*)::int AS n FROM coa_records WHERE published_at IS NOT NULL")).n;
const BLEND = await one("SELECT id FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const up = await upload(positionedPdf(CERT_B_PAGES, `SHOT-B-${tag}`), { mode: "new_lot" });
check("fixture uploaded through the real route", (up.status === 200 || up.status === 201) && up.data?.record?.id, up.status);
const B = up.data.record;
if (B.strengthId !== BLEND.id) await api(`/api/executive/certificates/${B.id}`, { method: "PATCH", body: { fields: { strengthId: BLEND.id } } });

const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-p1-shots-${Date.now()}`)}`, "--remote-debugging-port=9356", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9356" }); } catch { await sleep(250); } }
try {
  const ctx = await browser.createBrowserContext();
  await ctx.setCookie({ name: "vericert_customer_session", value: COOKIE, domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
  const page = await ctx.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) || r.url().startsWith("data:") ? r.continue() : r.abort()));
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const ed = (sel = "") => `[data-editor="${B.id}"] ${sel}`.trim();
  const openEditor = async () => {
    await page.goto(`${BASE}/command?tab=certificates`, { waitUntil: "load" });
    await page.waitForSelector("[data-operations]", { timeout: 20000 }); await sleep(600);
    await page.click(`[data-certificate="${B.id}"] button`);
    await page.waitForSelector(ed(), { timeout: 15000 }); await sleep(700);
    for (const k of ["heavy_metals", "residual_solvents"]) { const b = await page.$(ed(`[data-expand-finding='${k}']`)); if (b) { await b.click(); await sleep(300); } }
  };
  const capture = async (name, label, width) => {
    await openEditor();
    const el = await page.$(ed());
    const box = await el.boundingBox();
    const over = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
    check(`${label}: no horizontal page overflow`, over.doc <= over.vw, JSON.stringify(over));
    check(`${label}: editor fits the viewport width`, box && box.x >= 0 && box.x + box.width <= width + 0.5, box && `${Math.round(box.x)}+${Math.round(box.width)} of ${width}`);
    const wide = await page.$$eval(`[data-editor] *`, (els, w) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => `${e.tagName}.${(e.className || "").toString().slice(0, 40)}`), width);
    check(`${label}: no editor element runs past the right edge`, wide.length === 0, wide.join(" | "));
    check(`${label}: the four core sections render (purity, quantity, totals, findings)`, !!(await page.$(ed("[data-measurements='purity']"))) && !!(await page.$(ed("[data-measurements='quantity']"))) && !!(await page.$(ed("[data-totals]"))) && !!(await page.$(ed("[data-findings]"))));
    await el.screenshot({ path: `${SHOTS}/${name}.png` });
    console.log(`SHOT ${name}.png  ${Math.round(box.width)}×${Math.round(box.height)} css px`);
  };
  await page.setViewport({ width: 1440, height: 1000 });
  await capture("e01-editor-desktop", "DESKTOP 1440", 1440);
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await capture("e02-editor-phone", "PHONE 390 (emulation)", 390);
  check("no page errors", errors.length === 0, errors.join(" | "));
  check("PRIVACY: nothing was published", (await one("SELECT count(*)::int AS n FROM coa_records WHERE published_at IS NOT NULL")).n === published0);
} catch (e) {
  check("suite ran to completion", false, e.stack);
} finally {
  await browser?.disconnect().catch(() => {});
  try { edge.kill(); } catch {}
  await pool.end();
}
console.log(`\n[EDITOR-SHOTS] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
