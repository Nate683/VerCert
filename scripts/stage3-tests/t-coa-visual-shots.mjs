// LOCAL ONLY — Phase 1 final owner-approved refinements, Section 12 (visual acceptance evidence) on the FINAL build,
// run-1 test errors corrected 2026-12-18: innerText is CSS-uppercased (label matches case-insensitive), curly quotes in the help text, a comma selector.
// fresh snap_rem. Two REPRESENTATIVE FIXTURES uploaded through the real route as SYNTHETIC TEST records (never published):
//   B — Certificate B (rem-fixtures.mjs), the two-component blend, catalog strength 5mg / 5mg → genuine strength conflict;
//   L — a constructed residual-solvents report with LONG analyte names and both LOQ and LOD columns.
// Desktop = 1440 px headless Edge. "Phone" = Chrome DevTools-protocol mobile EMULATION at 390 × 844 (DPR 2, touch) —
// NOT a physical device. Screenshots → <repo>/docs/certificates-phase1-remediation/v01–v11 (SHOTS_DIR overrides).
//   SNAP=rem bash p1-app-one.sh rem3/visual-shots-run1.txt t-coa-visual-shots.mjs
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
let pass = 0, fail = 0; const failures = []; const shots = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [VIS] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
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
const upload = async (pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); f.set("mode", "new_lot"); f.set("isTest", "1"); return api("/api/executive/certificates", { method: "POST", form: f }); };

// --- fixture L: long analyte names, LOQ + LOD columns -------------------------------------------------------------
const LONG = [
  ["1,1,2-Trichloro-1,2,2-trifluoroethane (CFC-113)", "1.5", "0.5", "ND"],
  ["1,2-Dimethoxyethane (ethylene glycol dimethyl ether)", "2.0", "0.6", "ND"],
  ["N,N-Dimethylacetamide", "3.7", "1.1", "ND"],
  ["2-Methyltetrahydrofuran", "3.7", "1.2", "6.1"],
  ["Tetrahydrofuran", "2.2", "0.7", "ND"],
];
const lpdf = (tag) => positionedPdf([[
  [[40, `Harbor Example Analytical ${tag}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]], { gap: 6 },
  [[40, "Report #:"], [120, `HX-${tag}`]], [[40, "Date Released:"], [120, "December 1, 2026"]], [[40, "Sample:"], [120, "KPV"]],
  [[40, "Lot #:"], [120, `HX-${tag}-L`]], [[40, "Amount:"], [120, "10 mg"]], { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.62%"]],
  { gap: 8 },
  [[40, "Residual Solvents Analysis"], [200, "GC-MS"]],
  [[40, "Analyte"], [330, "LOQ (ppm)"], [400, "LOD (ppm)"], [470, "Result"]],
  ...LONG.map(([n, loq, lod, r]) => [[40, n, 9], [330, loq], [400, lod], [470, r]]),
]], `VIS-L-${tag}`);

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 4).toUpperCase();
const published0 = (await one("SELECT count(*)::int AS n FROM coa_records WHERE published_at IS NOT NULL")).n;
const BLEND = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const upB = await upload(positionedPdf(CERT_B_PAGES, `VIS-B-${tag}`));
const upL = await upload(lpdf(tag));
check("SETUP: both fixtures upload as synthetic test records (201)", upB.status === 201 && upL.status === 201 && upB.data.record.isTest && upL.data.record.isTest, `${upB.status} ${upL.status}`);
const B = upB.data.record, L = upL.data.record;
await api(`/api/executive/certificates/${B.id}`, { method: "PATCH", body: { fields: { strengthId: BLEND.id } } });
const recL = (await api(`/api/executive/certificates/${L.id}`)).data.record;
const rs = (recL.testResults ?? []).find((t) => t.key === "residual_solvents");
check("SETUP: L's five long analyte names are extracted in full with LOQ and LOD", rs && LONG.every(([n, loq, lod, r]) => rs.analytes?.some((a) => a.name === n && a.loq === loq && a.lod === lod && a.result === r)), JSON.stringify(rs?.analytes?.map((a) => [a.name, a.loq, a.lod, a.result])));
const recB = (await api(`/api/executive/certificates/${B.id}`)).data.record;
check("SETUP: B shows the genuine strength conflict (printed 20 mg vs catalog " + BLEND.label + ")", (recB.issues ?? []).some((i) => i.code === "identity_strength" && i.level === "error"), (recB.issues ?? []).map((i) => i.code).join(","));

const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-p1-vis-${Date.now()}`)}`, "--remote-debugging-port=9357", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9357" }); } catch { await sleep(250); } }
try {
  const ctx = await browser.createBrowserContext();
  await ctx.setCookie({ name: "vericert_customer_session", value: COOKIE, domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
  const page = await ctx.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) || r.url().startsWith("data:") ? r.continue() : r.abort()));
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const ed = (id, sel = "") => `[data-editor="${id}"] ${sel}`.trim();
  const DESK = { width: 1440, height: 1000 };
  const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const openEditor = async (id) => {
    await page.goto(`${BASE}/command?tab=certificates`, { waitUntil: "load" });
    await page.waitForSelector("[data-operations]", { timeout: 20000 }); await sleep(600);
    await page.click(`[data-certificate="${id}"] button`);
    await page.waitForSelector(ed(id), { timeout: 15000 }); await sleep(700);
    for (const k of ["heavy_metals", "residual_solvents"]) { const b = await page.$(ed(id, `[data-expand-finding='${k}']`)); if (b) { await b.click(); await sleep(300); } }
    await sleep(300);
  };
  const shot = async (name, sel, desc) => {
    const el = await page.$(sel);
    if (!el) { check(`${name}: element present (${sel})`, false); return; }
    await el.scrollIntoView(); await sleep(200);
    await el.screenshot({ path: `${SHOTS}/${name}.png` });
    const b = await el.boundingBox();
    shots.push([name, desc]); console.log(`SHOT ${name}.png  ${Math.round(b.width)}×${Math.round(b.height)} css px`);
  };
  const overflow = async (label, id, width) => {
    const over = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
    check(`${label}: no horizontal page overflow`, over.doc <= over.vw, JSON.stringify(over));
    const wide = await page.$$eval(`[data-editor="${id}"] *`, (els, w) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 5).map((e) => `${e.tagName}.${(e.className || "").toString().slice(0, 40)}`), width);
    check(`${label}: no editor element runs past the right edge`, wide.length === 0, wide.join(" | "));
  };
  // Every auto-sized name field shows its whole value: nothing hidden horizontally or vertically.
  const namesWhole = async (label, id, scope) => {
    const r = await page.$$eval(ed(id, `${scope} [data-autotext]`), (els) => els.map((e) => ({ v: e.value, h: e.scrollHeight - e.clientHeight, w: e.scrollWidth - e.clientWidth })));
    const bad = r.filter((x) => x.h > 2 || x.w > 2);
    check(`${label}: every analyte/test name is shown whole (${r.length} fields; no hidden overflow)`, r.length > 0 && bad.length === 0, JSON.stringify(bad.slice(0, 3)));
    return r;
  };
  const labelsShown = async (label, id, scope, expectVisible) => {
    const r = await page.$$eval(ed(id, `${scope} [data-field-label]`), (els) => els.map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent, vis: b.width > 2 && b.height > 2 }; }));
    const want = r.filter((x) => x.vis === expectVisible).length;
    check(`${label}: ${r.length} field labels ${expectVisible ? "VISIBLE beside each value" : "carried by the column headings (visually hidden, still read by screen readers)"}`, r.length > 0 && want === r.length, `${want}/${r.length}`);
    return r;
  };

  // ---------------- 1. Strength-correction instructions (desktop + phone) ----------------
  const RULE = "The server accepts the correction only if that strength is printed in the PDF and matches the strength chosen above.";
  for (const [vp, nm, lab] of [[DESK, "v01-strength-correction-desktop", "DESKTOP"], [PHONE, "v02-strength-correction-phone", "PHONE 390 (emulation)"]]) {
    await page.setViewport(vp); await openEditor(B.id);
    const sel = ed(B.id, "[data-identity-code='identity_strength']");
    const info = await page.$eval(sel, (e) => ({
      text: e.innerText,
      labels: [...e.querySelectorAll("label span, label")].map((l) => l.textContent.trim()).filter(Boolean),
      inputs: [...e.querySelectorAll("input")].map((i) => ({ ph: i.placeholder, fits: i.scrollWidth <= i.clientWidth + 1, w: Math.round(i.clientWidth) })),
      clipped: [...e.querySelectorAll("p, span, label")].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== "visible").length,
    }));
    check(`STRENGTH ${lab}: the complete rule sentence is shown`, info.text.replace(/\s+/g, " ").includes(RULE), info.text.slice(-200));
    check(`STRENGTH ${lab}: both inputs carry their visible labels`, /Strength exactly as printed on the PDF/i.test(info.text) && /Which line the extraction took instead \(required\)/i.test(info.text));
    check(`STRENGTH ${lab}: no clipped text inside the instructions`, info.clipped === 0, info.clipped);
    check(`STRENGTH ${lab}: the inputs are wide enough for their example text`, info.inputs.length >= 2 && info.inputs.every((i) => i.w >= 150), JSON.stringify(info.inputs));
    const appr = await page.$$eval(ed(B.id, "button"), (bs) => bs.filter((b) => b.textContent.trim() === "Approve").map((b) => b.disabled));
    check(`STRENGTH ${lab}: approval stays blocked — Approve is disabled, the conflict is an error, no bypass`, appr.length === 1 && appr[0] === true && /20 mg/.test(info.text), JSON.stringify(appr));
    await shot(nm, sel, `${lab}: genuine strength conflict (printed 20 mg vs catalog ${BLEND.label}) — complete correction instructions, labelled inputs, the server rule; no bypass`);
    await overflow(`STRENGTH ${lab}`, B.id, vp.width);
  }

  // ---------------- 2. Long analyte names, LOQ / LOD (desktop + phone) ----------------
  await page.setViewport(DESK); await openEditor(L.id);
  await namesWhole("LONG NAMES DESKTOP", L.id, "[data-test-row='residual_solvents']");
  await labelsShown("LOQ/LOD DESKTOP", L.id, "[data-analytes='residual_solvents']", false);
  const heads = await page.$eval(ed(L.id, "[data-analytes='residual_solvents'] [data-column-heads]"), (e) => e.innerText.replace(/\s+/g, " "));
  check("LOQ/LOD DESKTOP: column headings name LOQ and LOD in full and keep the acceptance limit separate", /LOQ — limit of quantification/i.test(heads) && /LOD — limit of detection/i.test(heads) && /Laboratory acceptance limit/i.test(heads), heads);
  const vals = await page.$$eval(ed(L.id, "[data-analytes='residual_solvents'] [data-analyte]"), (els) => els.map((e) => [...e.querySelectorAll("input,textarea")].map((i) => i.value)));
  check("LOQ/LOD DESKTOP: each row shows name / result / unit / LOQ / LOD with LOQ ≠ LOD, ND kept as ND (never 0)", LONG.every(([n, loq, lod, r]) => vals.some((v) => v[0] === n && v[1] === r && v.includes(loq) && v.includes(lod))) && !vals.some((v) => v[1] === "0"), JSON.stringify(vals.slice(0, 2)));
  const help = await page.$eval(ed(L.id, "[data-analytes='residual_solvents']"), (e) => e.innerText);
  check("LOQ/LOD DESKTOP: the help text says LOQ/LOD are detection limits, not acceptance limits, and ND stays ND", /detection limits — not acceptance limits/.test(help) && /“ND” stays “ND” — never zero/.test(help));
  await shot("v03-long-analyte-names-loq-lod-desktop", ed(L.id, "[data-test-row='residual_solvents']"), "DESKTOP: long analyte names shown whole (auto-height), LOQ and LOD in separate labelled columns, ND as printed, one detected value (6.1)");
  await overflow("LONG NAMES DESKTOP", L.id, 1440);
  await page.setViewport(PHONE); await openEditor(L.id);
  await namesWhole("LONG NAMES PHONE", L.id, "[data-test-row='residual_solvents']");
  const lab = await labelsShown("LABELS PHONE (analytes)", L.id, "[data-analytes='residual_solvents']", true);
  check("LABELS PHONE: analyte name, reported result, unit, LOQ, LOD and laboratory acceptance limit are labelled", ["Analyte name", "Reported result", "unit", "LOQ — limit of quantification", "LOD — limit of detection", "Laboratory acceptance limit"].every((t) => lab.some((l) => l.t.toLowerCase() === t.toLowerCase())), [...new Set(lab.map((l) => l.t))].join(" | "));
  await shot("v04-long-analyte-names-phone", ed(L.id, "[data-test-row='residual_solvents']"), "PHONE 390 (emulation): long analyte names wrap in full; every value has its persistent label (LOQ, LOD, unit, result, acceptance limit)");
  await overflow("LONG NAMES PHONE", L.id, 390);

  // ---------------- 3. Labels with populated values, ND, blend measurements, full editor (B) ----------------
  await page.setViewport(PHONE); await openEditor(B.id);
  // (run 1: a comma in one scope selector matched the containers themselves — split into two scopes)
  const ml = [...await labelsShown("LABELS PHONE (measurements)", B.id, "[data-measurements='quantity']", true), ...await labelsShown("LABELS PHONE (findings)", B.id, "[data-findings]", true)];
  check("LABELS PHONE: sample identification, reported result, analytical method, test, laboratory status are labelled", ["Sample identification", "Reported result (as printed)", "Analytical method", "Test (as printed)", "Laboratory-reported status"].every((t) => ml.some((l) => l.t === t)), [...new Set(ml.map((l) => l.t))].join(" | "));
  await shot("v05-labels-populated-phone", ed(B.id, "[data-measurements='quantity']"), "PHONE 390 (emulation): persistent labels above populated values — component, sample identification, reported result, method");
  await shot("v06-findings-labels-nd-phone", ed(B.id, "[data-test-row='heavy_metals']"), "PHONE 390 (emulation): heavy metals — ND kept as printed (never 0), LOQ 0.01 / 0.005 ppm labelled as detection limits; every field labelled");
  await overflow("FULL PHONE", B.id, 390);
  await namesWhole("FULL PHONE", B.id, "[data-findings]");
  await shot("v10-editor-full-phone", ed(B.id), "PHONE 390 (emulation): the full certificate editor, no horizontal overflow (checked: page scroll width ≤ 390, no element past the right edge)");

  await page.setViewport(DESK); await openEditor(B.id);
  const q2 = await page.$$eval(ed(B.id, "[data-measurements='quantity'] [data-measurement]"), (els) => els.map((e) => [...e.querySelectorAll("input")].map((i) => i.value).join(" ")));
  const tot = await page.$eval(ed(B.id, "[data-totals]"), (e) => e.innerText.replace(/\s+/g, " "));
  check("BLEND DESKTOP: one measurement per component (11.98 mg, 18.79 mg) — not merged, not averaged", q2.length === 2 && q2.some((v) => /11\.98 mg/.test(v)) && q2.some((v) => /18\.79 mg/.test(v)), JSON.stringify(q2));
  check("BLEND DESKTOP: combined 30.77 mg labelled calculated — not printed; no ratio", /11\.98 \+ 18\.79 = 30\.77 mg/.test(tot) && /calculated — not printed by the laboratory/i.test(tot) && !/ratio/i.test(tot), tot);
  await shot("v07-blend-measurements-desktop", ed(B.id, "[data-components]") ? ed(B.id, "[data-measurements='quantity']") : ed(B.id, "[data-measurements='quantity']"), "DESKTOP: structured blend measurements — each component's measurement with page and source, catalog labeled quantity, calculated total labelled as such");
  const ndHM = await page.$$eval(ed(B.id, "[data-analytes='heavy_metals'] [data-analyte]"), (els) => els.map((e) => [...e.querySelectorAll("input,textarea")].map((i) => i.value)));
  check("ND DESKTOP: As, Cd, Pb, Hg all ND with LOQ 0.01 / 0.01 / 0.01 / 0.005", ndHM.length === 4 && ndHM.every((v) => v[1] === "ND") && ["0.01", "0.01", "0.01", "0.005"].every((l, i) => ndHM[i].includes(l)), JSON.stringify(ndHM));
  await shot("v08-nd-heavy-metals-desktop", ed(B.id, "[data-test-row='heavy_metals']"), "DESKTOP: ND presentation — heavy metals ND as printed with LOQ in its own column (column headings carry the labels)");
  await overflow("FULL DESKTOP", B.id, 1440);
  await shot("v09-editor-full-desktop", ed(B.id), "DESKTOP 1440: the full certificate editor (Certificate B fixture)");

  // ---------------- 4. Private preview still works ----------------
  await page.click(ed(B.id, "[data-preview]")); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(500);
  const pv = await page.$eval("[data-certificate-preview]", (e) => e.innerText);
  check("PREVIEW: opens and is marked private — not public", /Private preview — not public/i.test(pv), pv.slice(0, 120));
  await shot("v11-private-preview", "[data-certificate-preview]", "DESKTOP: private preview still opens for the synthetic test record — marked private, nothing published");

  check("no page errors", errors.length === 0, errors.join(" | "));
  const rows = await q("SELECT is_test, published_at, public_visibility, approval_status FROM coa_records WHERE id = ANY($1)", [[B.id, L.id]]);
  check("PRIVACY: both test records hidden, unapproved, unpublished; nothing published anywhere", rows.length === 2 && rows.every((r) => r.is_test && r.published_at === null && r.public_visibility === "hidden" && r.approval_status === "pending") && (await one("SELECT count(*)::int AS n FROM coa_records WHERE published_at IS NOT NULL")).n === published0);
} catch (e) {
  check("suite ran to completion", false, e.stack);
} finally {
  await browser?.disconnect().catch(() => {});
  try { edge.kill(); } catch {}
  await pool.end();
}
fs.writeFileSync(path.join(SHOTS, "visual-shots-list.json"), JSON.stringify(shots, null, 1));
console.log(`\n[VIS] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
process.exit(fail ? 1 : 0);
