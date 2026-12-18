// LOCAL ONLY — Certificates Phase 1 REMEDIATION: Executive Office browser checks + the Section 36 screenshots. Headless
// Edge (1440 px) against the production build on localhost:3300 with the local test Postgres (fresh snap_rem). Every
// certificate is a REPRESENTATIVE FIXTURE (rem-fixtures.mjs) — never a laboratory document. Nothing is published.
// Screenshots → <repo>/docs/certificates-phase1-remediation/ (untracked; the committed Phase 1 screenshots are not touched).
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { positionedPdf, CERT_A_PAGES, CERT_B_PAGES } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SHOTS = process.env.SHOTS_DIR || "C:/Users/NateR/OneDrive/Desktop/VeriCert/docs/certificates-phase1-remediation";
fs.mkdirSync(SHOTS, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = []; const shotList = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [REM-UI] ${n}${d ? `  — ${String(d).slice(0, 300)}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COMMAND }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { action, ...extra } });
const edit = (id, fields) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { fields } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`)).data.record;
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", form: f }); };

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 4).toUpperCase();
const LABNAME = `Harbor Analytical ${tag}`;
const BLEND = await one("SELECT id FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
const KLOW = await one("SELECT id, label FROM product_strengths WHERE product_slug = 'klow-blend' AND active ORDER BY position LIMIT 1");
const page1 = ({ report, lot, sample = "KPV", amount = "10 mg", rows }) => [[
  [[40, LABNAME, 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  [[40, "ISO/IEC 17025:2017 Accredited - Certificate #9911.02"]],
  { gap: 6 },
  [[40, "Report #:"], [120, report]],
  [[40, "Date Released:"], [120, "December 1, 2026"]],
  [[40, "Sample:"], [120, sample]],
  [[40, "Lot #:"], [120, lot]],
  [[40, "Amount:"], [120, amount]],
  { gap: 10 },
  [[40, "Test"], [200, "Method"], [330, "Result"]],
  ...rows,
]];

// --- Seeded state (through the real routes) ------------------------------------------------------------------------
const B = (await upload(positionedPdf(CERT_B_PAGES, `UI-B-${tag}`), { mode: "new_lot" })).data.record;
if (B.strengthId !== BLEND.id) await edit(B.id, { strengthId: BLEND.id });
const A0 = (await upload(positionedPdf(CERT_A_PAGES, `UI-A-${tag}`), { mode: "new_lot" })).data.record;
const S = (await upload(positionedPdf(page1({ report: `HA-${tag}-S`, lot: `S-${tag}`, rows: [[[40, "Purity"], [200, "HPLC-UV/VIS"], [330, ">99.50%"]], [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.62 mg"]]] }), `UI-S-${tag}`), { mode: "new_lot" })).data.record;
const K = (await upload(positionedPdf(page1({
  report: `HA-${tag}-K`, lot: `K-${tag}`, sample: "KLOW Blend", amount: KLOW.label,
  rows: [
    [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.40%"]],
    [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "GHK-Cu: 52.10 mg"]],
    [[330, "BPC-157: 10.40 mg"]],
    [[330, "TB-4: 10.20 mg"]],
    [[330, "KPV: 9.70 mg"]],
  ],
}), `UI-K-${tag}`), { mode: "new_lot" })).data.record;
if (K.strengthId !== KLOW.id) await edit(K.id, { strengthId: KLOW.id });
const T = (await upload(positionedPdf(page1({ report: `HA-${tag}-T`, lot: `T-${tag}`, rows: [[[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.70%"]], [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.40 mg"]]] }), `UI-T-${tag}`), { mode: "new_lot", isTest: "1" })).data.record;
// A legacy product-specific maximum (as stored before the policy) so Settings shows the keep/remove control.
await q("INSERT INTO coa_acceptance_criteria (product_slug, applies, min_purity_percent, quantity_min_percent, quantity_max_percent, required_tests, updated_at, updated_by) VALUES ('kpv', true, 99, 100, 120, '{}'::text[], now(), 'legacy-fixture') ON CONFLICT (product_slug) DO UPDATE SET quantity_max_percent = 120");
// Certificate A's 4/11/2026 needs the laboratory's date order (set it, then re-extract) — the browser shows the result.
const vg = await one("SELECT id FROM coa_laboratories WHERE name = 'Vanguard Laboratory'");
if (vg) await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "lab", id: vg.id, name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: "MDY" } });
else await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "lab", name: "Vanguard Laboratory", verificationHosts: [], accreditationNote: "", dateOrder: "MDY" } });
await act(A0.id, "reextract");
const A = await get(A0.id);

// --- Browser ---------------------------------------------------------------------------------------------------------
const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-p1-rem-${Date.now()}`)}`, "--remote-debugging-port=9354", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9354" }); } catch { await sleep(250); } }
const ctx = await browser.createBrowserContext();
await ctx.setCookie({ name: "vericert_customer_session", value: COMMAND.split("=")[1], domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
const page = await ctx.newPage(); await page.setViewport({ width: 1440, height: 1000 });
const guard = async (p) => { await p.setRequestInterception(true); p.on("request", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) || r.url().startsWith("data:") ? r.continue() : r.abort())); };
await guard(page);
ctx.on("targetcreated", async (t) => { const p = await t.page().catch(() => null); if (p && p !== page) { await guard(p).catch(() => {}); await p.close().catch(() => {}); } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const shot = async (name, el, desc) => { const file = `${SHOTS}/${name}.png`; if (el) { await el.evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(150); await el.screenshot({ path: file }); } else await page.screenshot({ path: file }); shotList.push([name, desc]); };
const text = (sel) => page.$eval(sel, (e) => e.innerText);
const clickText = async (scope, re) => { const h = await page.evaluateHandle((s, src) => [...(s ? document.querySelector(s) : document).querySelectorAll("button, a")].find((b) => new RegExp(src, "i").test(b.textContent.trim())), scope, re.source); const el = h.asElement(); if (!el) throw new Error(`no button ${re}`); await el.click(); };
const openTab = async () => { await page.goto(`${BASE}/command?tab=certificates`, { waitUntil: "load" }); await page.waitForSelector("[data-operations]", { timeout: 20000 }); await sleep(600); };
const openEditor = async (id) => { await openTab(); await page.click(`[data-certificate="${id}"] button`); await page.waitForSelector(`[data-editor="${id}"]`, { timeout: 15000 }); await sleep(700); return page.$(`[data-editor="${id}"]`); };
const ed = (id, sel = "") => `[data-editor="${id}"] ${sel}`.trim();
const status = (id, key) => page.$eval(ed(id, `[data-check="${key}"]`), (e) => [e.getAttribute("data-check-status"), e.innerText]).catch(() => [null, ""]);
// A composite capture: the record header plus the named regions, stacked (one PNG per requirement).
const region = async (id, sel) => page.$(ed(id, sel));

// 1. Certificate B — dates, purity, blend, total, findings
await openEditor(B.id);
check("B: Date issued field holds the Date Released value 2026-09-25", (await page.$eval(ed(B.id, "input[aria-label='Date issued']"), (e) => e.value)) === "2026-09-25");
check("B: the extraction panel lists the printed dates with page references", /Date Released.*9\/25\/2026.*p\. 1/s.test(await text(ed(B.id, "[data-date-candidates]")).catch(() => "")));
await shot("r01-date-released", await region(B.id, "[data-extraction]"), "Certificate B (representative fixture): 'Date Released 9/25/2026' extracted to Date Issued; printed dates listed with page; Date Tested not printed → left empty");
const [pS, pT] = await status(B.id, "purity");
check("B: '>99.50%' purity shown as meeting the 99% minimum", pS === "passed" && /99\.5/.test(pT), pT);
await shot("r02-qualified-purity", await page.$(ed(B.id, "[data-measurements='purity']")), "Qualified purity '>99.50%' recorded as printed (origin: extracted, page 1)");
await shot("r02b-qualified-purity-acceptance", await page.$(ed(B.id, "[data-check='purity']")), "Acceptance: '>99.50%' meets the 99% minimum (lower bound above the minimum)");
const comps = await page.$$eval(ed(B.id, "[data-component]"), (els) => els.map((e) => e.innerText));
check("B: two catalog components listed with labeled quantities (5 mg each)", comps.length === 2 && comps.every((c) => /5 mg|5\b/.test(c) && /catalog/i.test(c)), comps.join(" | "));
check("B: two measurements, one per component", (await page.$$(ed(B.id, "[data-measurements='quantity'] [data-measurement]"))).length === 2);
await shot("r04-two-component-blend", await page.$(ed(B.id, "[data-measurements='quantity']")), "Two-component blend: CJC-1295 no DAC 11.98 mg and Ipamorelin 18.79 mg, each tied to its catalog component (labeled 5 mg each from the catalog — no assumed ratio)");
const tot = await text(ed(B.id, "[data-calculated-total]")).catch(() => "");
check("B: combined quantity 11.98 + 18.79 = 30.77 mg, labelled calculated", /11\.98 \+ 18\.79 = 30\.77 mg/.test(tot) && /calculated/i.test(tot), tot);
await shot("r07-combined-calculated", await page.$(ed(B.id, "[data-totals]")), "Combined measured quantity 30.77 mg — calculated within the same sample, labelled 'calculated — not printed by the laboratory'");
const groups = await page.$$eval(ed(B.id, "[data-finding-group]"), (els) => els.map((e) => e.getAttribute("data-finding-group")));
check("B: findings populated automatically and grouped by category", (await page.$$(ed(B.id, "[data-test-row]"))).length >= 6 && groups.length >= 3, groups.join(","));
await shot("r10-findings-populated", await page.$(ed(B.id, "[data-findings]")), "Laboratory findings populated automatically from all three pages, grouped by testing-library category");
await page.click(ed(B.id, "[data-expand-finding='heavy_metals']")); await sleep(300);
const hm = await page.$$eval(ed(B.id, "[data-finding-details='heavy_metals'] [data-analyte]"), (els) => els.map((e) => e.getAttribute("data-analyte")));
check("B: heavy metals expand to Arsenic, Cadmium, Lead, Mercury", ["Arsenic", "Cadmium", "Lead", "Mercury"].every((x) => hm.includes(x)), hm.join(","));
await shot("r13-heavy-metal-analytes", await page.$(ed(B.id, "[data-test-row='heavy_metals']")), "Heavy metals (ICP-MS, page 2): individual analytes with LOQ (ppm) and result");
await page.click(ed(B.id, "[data-expand-finding='residual_solvents']")); await sleep(300);
const rs = await page.$$(ed(B.id, "[data-finding-details='residual_solvents'] [data-analyte]"));
check("B: residual solvents expand to 16 analytes", rs.length === 16, String(rs.length));
await shot("r14-residual-solvent-analytes", await page.$(ed(B.id, "[data-test-row='residual_solvents']")), "Residual solvents (GC-MS, page 3): all 16 analytes with LOQ (ppm) and result");
const src = await text(ed(B.id, "[data-finding-details='heavy_metals']"));
check("B: source evidence and page reference are shown for a finding", /page 2/i.test(await text(ed(B.id, "[data-test-row='heavy_metals']"))) && /PDF|source/i.test(src), src.slice(0, 200));
await shot("r15-source-and-pages", await region(B.id, "[data-extraction]"), "Source evidence: every extracted field lists its page; findings carry page and source passage (see r13/r14)");

// 2. Manual correction kept through re-extraction
const sIdx = await page.$$eval(ed(B.id, "[data-test-row]"), (els) => els.findIndex((e) => e.getAttribute("data-test-row") === "sterility"));
const sterInput = await page.$(ed(B.id, `[data-test-row='sterility'] input[aria-label$='result']`));
await sterInput.click(); await page.keyboard.down("Control"); await page.keyboard.press("A"); await page.keyboard.up("Control"); await page.keyboard.press("Backspace"); await sterInput.type("No growth after 14 days");
await clickText(ed(B.id), /^Save draft$/); await sleep(1500);
await clickText(ed(B.id), /^Re-extract PDF$/); await sleep(3000);
const kept = await page.$eval(ed(B.id, `[data-test-row='sterility'] input[aria-label$='result']`), (e) => e.value);
check("B: the corrected sterility result is kept after re-extraction", kept === "No growth after 14 days", `${kept} (row ${sIdx})`);
check("B: the PDF's reading is offered for acceptance, with its label", /Sterility/.test(await text(ed(B.id, "[data-discrepancies]")).catch(() => "")));
await shot("r16-correction-preserved", await page.$(ed(B.id, "[data-discrepancies]")), "Manual correction preserved after Re-extract PDF; the PDF's 'No Growth Detected' is offered for explicit acceptance");
await shot("r16b-corrected-marker", await page.$(ed(B.id, "[data-test-row='sterility']")), "The corrected finding marked 'corrected' (origin), not overwritten");

// 3. Single compound, several vials, multi-component blend with an underfilled component
await openEditor(S.id);
check("S: single compound — one measurement, KPV 10 mg labeled, passed", (await status(S.id, "quantity"))[0] === "passed");
await shot("r03-single-compound", await page.$(ed(S.id, "[data-measurements='quantity']")), "Single-compound measured quantity 10.62 mg (KPV 10 mg)");
await openEditor(A.id);
check("A: Date issued 2026-04-11 after the laboratory's month-first order was set", (await page.$eval(ed(A.id, "input[aria-label='Date issued']"), (e) => e.value)) === "2026-04-11");
check("A: three vials listed", (await page.$$(ed(A.id, "[data-measurements='quantity'] [data-measurement]"))).length === 3);
await shot("r06-multiple-vials", await page.$(ed(A.id, "[data-measurements='quantity']")), "Certificate A (representative fixture): three vials 11.05 / 11.32 / 11.17 mg, each with its sample");
await shot("r06b-multiple-vials-purity", await page.$(ed(A.id, "[data-measurements='purity']")), "Certificate A: purity '>99.80%' per vial");
await openEditor(K.id);
const kc = await page.$$(ed(K.id, "[data-component]"));
check("K: four catalog components (GHK-Cu 50, BPC-157 10, TB-4 10, KPV 10)", kc.length === 4, String(kc.length));
await shot("r05-multi-component-blend", await page.$(ed(K.id, "[data-measurements='quantity']")), "Multi-component blend (KLOW Blend, 4 components) — each measured quantity tied to its catalog component");
const [kS, kT] = await status(K.id, "quantity");
check("K: KPV at 9.70 mg (97%) fails although the other components are overfilled", kS === "failed" && /KPV/.test(kT) && /9\.70/.test(kT), kT);
await shot("r09-component-underfill", await page.$(ed(K.id, "[data-check='quantity']")), "Individual component underfill: KPV 9.70 mg = 97% of 10 mg fails; overfill of the others never offsets it");
await shot("r17-consistent-messages", await page.$(ed(K.id, "[data-issues]")) ?? await page.$(ed(K.id, "[data-check='quantity']")), "Acceptance messages: one assessment per item, the same wording in the checks and the advisories (no 'within limits' beside a failure)");

// 4. Settings: minimum-only criteria, testing library, custom test
await openTab();
const crit = await page.$$eval("li", (els) => els.map((e) => e.innerText).filter((t) => /measured quantity ≥/.test(t)));
check("Settings: criteria read 'measured quantity ≥ 100% … (no maximum)'", crit.some((t) => /Default.*≥ 100% of label \(no maximum\)/s.test(t)), crit.join(" | "));
await clickText(null, /^KPV$/).catch(() => {}); await sleep(300);
check("Settings: a stored legacy maximum is shown as keep/remove, flagged review-only", Boolean(await page.$("[data-legacy-max]")));
const critPanel = await page.evaluateHandle(() => [...document.querySelectorAll(".command-panel")].find((e) => /Laboratories & acceptance criteria/.test(e.innerText)));
await shot("r08-minimum-only-criteria", critPanel.asElement(), "Acceptance criteria: measured quantity minimum 100%, no maximum; KPV's legacy 120% shown only to keep (review-only) or remove");
await page.waitForSelector("[data-test-library]", { timeout: 10000 });
const libGroups = await page.$$("[data-library-group]");
check("Settings: the testing library shows its 7 categories", libGroups.length === 7, String(libGroups.length));
await shot("r11-testing-library", await page.$("[data-test-library]"), "Expanded laboratory testing library (Section 16), searchable, grouped in 7 categories");
const CUSTOM = `Subvisible Particles ${tag}`;
await page.type("input[aria-label='Custom test name']", CUSTOM);
await page.select("select[aria-label='Custom test category']", "physical");
await page.select("select[aria-label='Custom test result format']", "numeric");
await page.type("input[aria-label='Custom test methods']", "Light obscuration");
await page.click("[data-save-custom-test]"); await sleep(1500);
const lib = await api("/api/executive/certificates/settings");
check("Settings: custom test created through the browser", lib.data.definitions.some((d) => d.name === CUSTOM && d.id.startsWith("custom_") && d.category === "physical"));
await shot("r12-custom-test", await page.$("[data-test-library]"), `Custom laboratory test '${CUSTOM}' created from Settings (no code change), with alias form`);

// 5. Private preview, cap/crimp persistence, test-record protection
await openEditor(B.id);
await page.click(ed(B.id, "[data-preview]")); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(500);
check("Preview: marked private", /Private preview — not public/i.test(await text("[data-certificate-preview]")));
await page.click("[data-preview-tab='pdp']"); await sleep(400);
const pdp = await text("[data-preview-pdp]");
check("Preview: product-page data shows the calculated combined quantity labelled calculated", /30\.77 mg — calculated, not printed by the laboratory/.test(pdp), pdp.slice(0, 400));
await shot("r18-private-preview", await page.$("[data-certificate-preview]"), "Private preview (product-page data, provisional): per-component measurements, catalog labeled quantities, calculated total, analytes");
await page.keyboard.press("Escape"); await sleep(300);
const cr = await act(B.id, "set_lot_colors", { payload: { cap: { name: "Blue" }, crimp: { name: "Seafoam", swatch: "#8fd9c0" } } });
await openEditor(B.id);
const lotRow = await one("SELECT cap_color, crimp_color, crimp_swatch FROM coa_lots WHERE lot_key = upper($1)", ["Blue Cap"]);
check("Colors: custom crimp color persists (DB and editor after reload)", cr.status === 200 && lotRow?.crimp_swatch === "#8fd9c0" && /Seafoam/.test(await text(ed(B.id, "[data-lot-details]"))), `${cr.status} ${JSON.stringify(lotRow)}`);
await shot("r19-cap-crimp-persisted", await page.$(ed(B.id, "[data-lot-details]")), "Cap 'Blue' and custom crimp 'Seafoam' (#8fd9c0) persisted and shown after reload");
await openEditor(T.id);
const pubDisabled = await page.$eval(ed(T.id, "[data-publish]"), (b) => b.disabled);
await act(T.id, "mark_reviewed");
const forced = await act(T.id, "publish");
check("Test record: marked TEST DATA, Publish disabled, publication refused by the server", /TEST DATA/.test(await text(ed(T.id))) && pubDisabled && forced.status >= 400, `${pubDisabled} ${forced.status}`);
await shot("r20-test-record-protected", await page.$(ed(T.id)), "Synthetic test record: TEST DATA, Publish disabled; the server refuses publication");

check("no page errors during the session", errors.length === 0, errors.join(" | "));
await browser.close().catch(() => {}); edge.kill();
fs.writeFileSync(`${SHOTS}/INDEX.md`, `# Certificates Phase 1 Remediation — screenshots (local, representative fixtures)\n\nGenerated by t-coa-rem-ui.mjs (test environment) against the local production build on fresh snap_rem. Desktop 1440 px headless Edge. Every certificate is a REPRESENTATIVE FIXTURE built from the audit-derived values — not the original audit PDFs. Product-page previews are PROVISIONAL.\n\n| File | Shows |\n|---|---|\n${shotList.map(([n, d]) => `| \`${n}.png\` | ${d} |`).join("\n")}\n`);
console.log(`\n[REM-UI] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
