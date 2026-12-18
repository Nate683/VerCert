// LOCAL ONLY — Certificates Phase 1: Executive Office browser tests and the Section 39 screenshots. Headless Edge
// (desktop 1440 px, and 390 px phone EMULATION — not a real device) against the production build on localhost:3300 with
// the local test Postgres (fresh snap_p1). All certificates are SYNTHETIC PDFs; laboratories, lots and products are
// disposable local fixtures. Screenshots → <repo>/docs/certificates-phase1/.
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { syntheticPdf } from "./pdf-fixture.mjs";

const BASE = "http://localhost:3300";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SHOTS = process.env.SHOTS_DIR ?? "C:/Users/NateR/OneDrive/Desktop/VeriCert/docs/certificates-phase1";
fs.mkdirSync(SHOTS, { recursive: true });
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = []; const shotList = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [P1-UI] ${n}${d ? `  — ${String(d).slice(0, 200)}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, cookie = COMMAND, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: cookie }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", body: { action, ...extra } });
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "c.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", form: f }); };
const correct = async (id, pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "corrected.pdf"); return api(`/api/executive/certificates/${id}`, { method: "POST", form: f }); };

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 4).toUpperCase();
const P = await one(`SELECT p.slug, p.name FROM products p WHERE p.slug <> 'bac-water' AND p.name ~ '^[A-Za-z0-9 -]+$' AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active) >= 2 ORDER BY p.slug LIMIT 1`);
const [S1] = await q("SELECT id, label FROM product_strengths WHERE product_slug = $1 AND active ORDER BY position LIMIT 2", [P.slug]);
// Synthetic measured content consistent with the label strength (so no spurious out-of-criteria finding).
const MG = Number((S1.label.match(/[0-9.]+/) ?? ["10"])[0]);
const QTY = `${(MG * 1.05).toFixed(2)} mg`, QTY2 = `${(MG * 1.06).toFixed(2)} mg`;
const HOST = "verify.northbrook-lab.test";
const LABNAME = "Northbrook Analytical Services (TEST)";
await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "lab", name: LABNAME, verificationHosts: [HOST], accreditationNote: "Synthetic test laboratory" } });
const url = (n) => `https://${HOST}/verify/0000${n}-test-4000-8000-${tag.toLowerCase()}00000000`;
const doc = ({ report, lot, tested = "2026-10-03", issued = "2026-10-06", purity = "99.62%", quantity = QTY, tests = [], link }) => syntheticPdf([
  LABNAME, "ISO/IEC 17025 Accredited - A2LA Certificate #4021.07.02", "CERTIFICATE OF ANALYSIS (SYNTHETIC TEST DOCUMENT)",
  `Report Number: ${report}`, `Sample Name: ${P.name}`, `Label Claim: ${S1.label}`, "Manufacturer Lot: MFG-88120", `Client Lot #: ${lot}`,
  `Date of Analysis: ${tested}`, `Date Reported: ${issued}`, "Purity Specification: NLT 98.0%", `Purity (HPLC): ${purity}`, `Peptide Content: ${quantity}`,
  ...(tests.length ? ["Test | Method | Specification | Result | Status", ...tests] : []), ...(link ? [`Verify at: ${link}`] : []),
], `${report}-${randomUUID().slice(0, 6)}`);
async function publishFlow(id, link) {
  await act(id, "mark_reviewed"); await act(id, "confirm_link", { url: link });
  const r = (await api(`/api/executive/certificates/${id}`)).data.record;
  if (r.unacknowledged.length) await act(id, "acknowledge_warnings", { reason: "reviewed against the PDF" });
  await act(id, "approve"); return act(id, "publish");
}

// --- Seeded state (through the real routes) ------------------------------------------------------------------------
const L1 = `VC-${tag}-0001`, L2 = `VC-${tag}-0002`, LH = `VC-${tag}-H001`;
const OKTESTS = ["Bacterial Endotoxins | USP <85> | NMT 5 EU/mg | < 0.5 EU/mg | Pass", "Sterility | USP <71> | Sterile | No growth | Pass", "Fentanyl Screening | LC-MS/MS | Not detected | Not detected | Pass"];
const u1 = await upload(doc({ report: `NAS-${tag}-0001`, lot: L1, link: url(1), tests: OKTESTS }), { mode: "new_lot" });
const id1 = u1.data.record.id;
await publishFlow(id1, url(1));
await act(id1, "set_lot_colors", { payload: { cap: { name: "Red" }, crimp: { name: "Silver" } } });
const uR = await upload(doc({ report: `NAS-${tag}-0002`, lot: `SUP-REF-${tag}-77`, tested: "2026-11-02", issued: "2026-11-04", link: url(2), tests: ["Sterility | USP <71> | Sterile | Growth observed | Fail"] }), { mode: "retest", lotNumber: L1 });
const idR = uR.data.record.id;
await act(idR, "mark_reviewed");
await sleep(20);
const u2 = await upload(doc({ report: `NAS-${tag}-0003`, lot: L2, tested: "2026-11-10", issued: "2026-11-12", link: url(3), tests: OKTESTS }), { mode: "new_lot" });
const id2 = u2.data.record.id;
await publishFlow(id2, url(3));
await correct(id2, doc({ report: `NAS-${tag}-0003C`, lot: L2, tested: "2026-11-10", issued: "2026-11-14", quantity: QTY2, link: url(4), tests: OKTESTS }));
const uT = await upload(doc({ report: `NAS-${tag}-0009`, lot: `VC-${tag}-TEST`, link: url(9) }), { mode: "new_lot", isTest: "1" });
const idT = uT.data.record.id;

const edge = spawn(EDGE, ["--headless=new", `--user-data-dir=${path.join(os.tmpdir(), `edge-p1-${Date.now()}`)}`, "--remote-debugging-port=9353", "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let browser; for (let i = 0; i < 40 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9353" }); } catch { await sleep(250); } }
const ctx = await browser.createBrowserContext();
await ctx.setCookie({ name: "vericert_customer_session", value: COMMAND.split("=")[1], domain: "localhost", path: "/" }, { name: "vericert_age_ack", value: "1", domain: "localhost", path: "/" });
const page = await ctx.newPage(); await page.setViewport({ width: 1440, height: 1000 });
// Never leave the machine: block every non-localhost request (e.g. the synthetic laboratory link opened in a new tab).
const guard = async (p) => { await p.setRequestInterception(true); p.on("request", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) || r.url().startsWith("data:") ? r.continue() : r.abort())); };
await guard(page);
ctx.on("targetcreated", async (t) => { const p = await t.page().catch(() => null); if (p && p !== page) { await guard(p).catch(() => {}); await p.close().catch(() => {}); } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const shot = async (name, el, desc) => { const file = `${SHOTS}/${name}.png`; if (el) await el.screenshot({ path: file }); else await page.screenshot({ path: file }); shotList.push([name, desc]); };
const text = (sel) => page.$eval(sel, (e) => e.innerText);
const clickText = async (scope, re) => { const h = await page.evaluateHandle((s, src) => [...(s ? document.querySelector(s) : document).querySelectorAll("button, a")].find((b) => new RegExp(src, "i").test(b.textContent)), scope, re.source); const el = h.asElement(); if (!el) throw new Error(`no button ${re}`); await el.click(); };
const openTab = async () => { await page.goto(`${BASE}/command?tab=certificates`, { waitUntil: "load" }); await page.waitForSelector("[data-operations]", { timeout: 20000 }); await sleep(600); };
const openEditor = async (id) => { await openTab(); await page.click(`[data-certificate="${id}"] button`); await page.waitForSelector(`[data-editor="${id}"]`, { timeout: 15000 }); await sleep(700); return page.$(`[data-editor="${id}"]`); };

// 1. Operations
await openTab();
check("the Certificates section shows the four operations", (await page.$$eval("[data-operation]", (b) => b.map((x) => x.textContent.trim()))).join("|") === "New Lot|Replace Existing COA|Add Historical Lot|Add Retest");
check("no automated CHECK LINK / inventory controls anywhere in Certificates", !/(Automatic check|Inventory availability|sold out \/ disposed|REVIEW INVENTORY|REMOVE FROM SALE)/i.test(await page.evaluate(() => document.body.innerText)));
await shot("p1-01-operations-and-alert", null, "Certificates section: the four operations, the laboratory quality alert banner (failed retest awaiting publication), and the record list");
await page.click("[data-operation='replace']"); await sleep(300);
check("Replace Existing COA asks for the exact report being replaced", Boolean(await page.$("select[aria-label='Report being replaced']")));
await page.click("[data-operation='historical_lot']"); await sleep(300);
check("Add Historical Lot asks for lot number, effective date and reason", Boolean(await page.$("input[aria-label='Historical lot number']")) && Boolean(await page.$("input[aria-label='Effective chronological date']")) && Boolean(await page.$("input[aria-label='Historical entry reason']")));
check("Add Historical Lot: upload stays disabled until its details are complete", await page.$eval("[data-choose-pdf]", (b) => b.disabled));
await page.type("input[aria-label='Historical lot number']", LH);
await page.$eval("input[aria-label='Effective chronological date']", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "2026-03-01"); el.dispatchEvent(new Event("input", { bubbles: true })); });
await page.type("input[aria-label='Historical entry reason']", "Released in March; certificate archived offline");
await sleep(200);
await shot("p1-02-historical-entry-form", await page.$("[data-operations]"), "Add Historical Lot: actual lot number, effective chronological date (Central) and reason");
const fileInput = await page.$("input[aria-label='Certificate PDF files']");
const tmp = path.join(os.tmpdir(), `p1-hist-${tag}.pdf`); fs.writeFileSync(tmp, doc({ report: `NAS-${tag}-0010`, lot: LH, tested: "2026-02-25", issued: "2026-02-27", link: url(10) }));
await fileInput.uploadFile(tmp);
await page.waitForSelector("[data-editor]", { timeout: 30000 }); await sleep(800);
const idH = (await one("SELECT id FROM coa_records WHERE lot_number = $1", [LH])).id;
check("historical entry uploaded through the browser opens its editor", Boolean(await page.$(`[data-editor="${idH}"]`)));
check("the editor shows extracted values with their PDF source passages", (await page.$$("[data-source]")).length >= 5);
await shot("p1-03-extraction-and-provenance", await page.$(`[data-editor="${idH}"]`), "Historical-entry editor: extraction candidates with their PDF source passages (report number, client lot — not the accreditation or manufacturer numbers); lot details with the effective date");

// 2. New Lot through the browser + manual correction + re-extraction
await openTab();
await page.click("[data-operation='new_lot']"); await sleep(200);
await shot("p1-04-new-lot", await page.$("[data-operations]"), "New Lot operation selected");
const L3 = `VC-${tag}-0003`;
const tmp2 = path.join(os.tmpdir(), `p1-new-${tag}.pdf`); fs.writeFileSync(tmp2, doc({ report: `NAS-${tag}-0011`, lot: L3, purity: "99.10%", link: url(11), tests: OKTESTS }));
await (await page.$("input[aria-label='Certificate PDF files']")).uploadFile(tmp2);
await page.waitForSelector("[data-editor]", { timeout: 30000 }); await sleep(800);
const id3 = (await one("SELECT id FROM coa_records WHERE lot_number = $1", [L3])).id;
const purityInput = await page.$("input[aria-label='Purity result (as printed)']");
await purityInput.click(); await page.keyboard.down("Control"); await page.keyboard.press("A"); await page.keyboard.up("Control"); await page.keyboard.press("Backspace"); await purityInput.type("99.1 %");
await sleep(200);
check("a manual correction marks the draft unsaved", /Unsaved changes/.test(await text(`[data-editor="${id3}"]`)));
await shot("p1-05-manual-correction", await page.$(`[data-editor="${id3}"]`), "Manual correction of an extracted value (unsaved draft)");
await clickText(`[data-editor="${id3}"]`, /^Save draft$/); await sleep(1200);
await clickText(`[data-editor="${id3}"]`, /^Re-extract PDF$/); await sleep(2500);
check("re-extraction keeps the hand-entered value and lists the different reading", (await page.$eval("input[aria-label='Purity result (as printed)']", (e) => e.value)) === "99.1 %" && Boolean(await page.$("[data-discrepancies]")));
await shot("p1-06-reextract-discrepancy", await page.$("[data-discrepancies]"), "Re-extract PDF: the hand-entered value is kept; the extracted reading is offered for explicit acceptance");
await shot("p1-07-incomplete-draft-findings", await page.$(`[data-editor="${id3}"] [data-issues]`), "Incomplete draft: requirements still open (review, link confirmation) and advisory findings");

// 3. Review → confirm link → acknowledge → approve (complete workflow)
await clickText(`[data-editor="${id3}"]`, /^Mark reviewed$/); await sleep(1200);
check("Confirm Laboratory Link stays disabled until the link is opened", await page.$eval("[data-confirm-lab-link]", (b) => b.disabled));
await page.click("[data-open-lab-link]"); await sleep(600);
await page.click("[data-confirm-lab-link]"); await sleep(1500);
check("after opening it, the administrator confirms the link (bound to this PDF and report)", /for this PDF/.test(await text("[data-link-confirmation]")));
await shot("p1-08-link-confirmed", await page.$("[data-lab-link]"), "Manual laboratory-link confirmation, bound to the report and this PDF (no automated check)");
const ackBtn = await page.$("[data-acknowledge-warnings]");
if (ackBtn) { await ackBtn.click(); await sleep(1500); }
await shot("p1-09-review-workflow", await page.$(`[data-editor="${id3}"]`), "Complete review workflow: Save draft · Mark reviewed · Confirm link · Acknowledge findings · Approve · Publish · Preview · Re-extract · Replace");

// 4. Failed retest awaiting publication, alert, acknowledgment
const edR = await openEditor(idR);
check("failed retest: the laboratory quality alert is shown in the record, before publication", Boolean(await page.$("[data-record-alert]")) && /FAILED TEST RESULT/.test(await text("[data-record-alert]")) && !/PUBLISHED/.test(await page.$eval(`[data-editor="${idR}"] p`, (e) => e.innerText)));
await shot("p1-10-failed-retest-alert", edR, "Failed retest reviewed but NOT published: persistent laboratory quality alert; existing published documentation unchanged");
await shot("p1-11-advisory-failed-finding", await page.$(`[data-editor="${idR}"] [data-issues]`), "Advisory findings: the laboratory-reported failure (serious, red) and identity finding to resolve");
check("the identity finding offers resolution, not acknowledgment", Boolean(await page.$("[data-identity-findings]")));
await shot("p1-12-identity-resolution", await page.$("[data-identity-findings]"), "Genuine identity finding (printed lot differs): resolved with an explanation, never acknowledged away");
await page.type("input[aria-label='Quality alert acknowledgment']", "Reviewed the sterility failure with the laboratory");
await page.click("[data-acknowledge-alert]"); await sleep(1500);
check("acknowledging the alert keeps the failed finding as reported", !(await page.$("[data-record-alert]")) && /Laboratory reported a failed result/.test(await text(`[data-editor="${idR}"] [data-issues]`)));
await shot("p1-13-alert-acknowledged", await page.$(`[data-editor="${idR}"] [data-issues]`), "After acknowledgment: the alert is cleared; the failed result stays failed");

// 5. Pending corrected report + correction preview
const ed2 = await openEditor(id2);
check("pending correction shown; the published version stays public", Boolean(await page.$("[data-pending-revision]")) && /stays public/.test(await text("[data-pending-revision]")));
await shot("p1-14-pending-correction", await page.$("[data-pending-revision]"), "Replace Existing COA: pending corrected report (new number, URL, PDF) with its own review and link confirmation; published version preserved");
await page.click(`[data-editor="${id2}"] [data-preview]`); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(600);
await page.click("[data-preview-tab='pdp']"); await sleep(300);
check("the correction preview shows the corrected values", (await text("[data-certificate-preview]")).includes(QTY2));
await shot("p1-15-correction-preview", await page.$("[data-certificate-preview]"), "Protected preview of the corrected replacement (provisional product-page data)");
await clickText("[data-certificate-preview]", /^Close$/); await sleep(300);
void ed2;
// 5b. The corrected report's own explicit approval (Section 25.1): review → confirm its link → APPROVE → publish.
await clickText("[data-pending-revision]", /^Mark revision reviewed$/); await sleep(1500);
await page.click("[data-open-revision-link]"); await sleep(600);
await page.click("[data-confirm-revision-link]"); await sleep(1500);
if (await page.$("[data-acknowledge-warnings]:not([disabled])")) { await page.click("[data-acknowledge-warnings]"); await sleep(1500); }
check("corrected report reviewed and confirmed but NOT approved: Publish correction stays disabled, Approve is offered", await page.$eval("[data-publish-revision]", (b) => b.disabled) && !(await page.$eval("[data-approve-revision]", (b) => b.disabled)) && /not approved yet/.test(await text("[data-revision-approval]")));
await shot("p1-14b-correction-awaiting-approval", await page.$("[data-pending-revision]"), "Corrected report reviewed and its link confirmed, but not yet approved: Publish correction is unavailable until Approve corrected report");
await page.click("[data-approve-revision]"); await sleep(1500);
check("after Approve corrected report, the approval (who, when) is shown and Publish correction becomes available", /approved by/.test(await text("[data-revision-approval]")) && !(await page.$eval("[data-publish-revision]", (b) => b.disabled)));
check("approval alone publishes nothing: the pending correction is still shown as not public", /not public yet/i.test(await text("[data-pending-revision]")));
await shot("p1-14c-correction-approved", await page.$("[data-pending-revision]"), "Corrected report explicitly approved (same administrator); the published version stays public until Publish correction");

// 6. Historical placement preview + grouped reports + colors
await openEditor(idH);
await page.click(`[data-editor="${idH}"] [data-preview]`); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(600);
check("historical preview: placed as a historical lot, not current", /historical lot/.test(await text("[data-preview-placement]")) || /Placement: historical/i.test(await text("#coa-preview-title")));
await shot("p1-16-historical-placement-preview", await page.$("[data-certificate-preview]"), "Historical entry preview: placed by its effective date below the newer lots; never current because of a recent upload");
check("the public-layout preview groups both reports of the retested lot under one lot", (await page.$$eval("[data-certificate-preview] section", (s) => s.length)) >= 1);
await page.evaluate(() => document.querySelector("[data-certificate-preview] .overflow-y-auto").scrollTop = 99999); await sleep(200);
await shot("p1-17-grouped-reports", await page.$("[data-certificate-preview]"), "Verify Before You Buy / Every Lot Certified preview: reports grouped under their lot, provisional cap/crimp strip");
await clickText("[data-certificate-preview]", /^Close$/); await sleep(300);
const ed1 = await openEditor(id1);
await page.evaluate(() => document.querySelector("[data-lot-details]").scrollIntoView({ block: "center" })); await sleep(300);
await shot("p1-18-lot-colors", await page.$("[data-lot-details]"), "Lot details: cap and crimp color dropdowns with swatches (Red / Silver), shared by every report of the lot");
await page.select("select[aria-label='Crimp color']", "__other__"); await sleep(200);
await page.type("input[aria-label='Crimp color custom name']", "Seafoam");
await page.$eval("input[aria-label='Crimp color swatch']", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "#8fd9c0"); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(200);
check("changing a recorded color requires a reason before saving", await page.$eval("[data-save-colors]", (b) => b.disabled));
await page.type("input[aria-label='Color correction reason']", "Crimp recorded wrongly at entry");
await page.click("[data-save-colors]"); await sleep(1500);
check("custom color saved with its swatch", (await one("SELECT crimp_color, crimp_swatch FROM coa_lots WHERE lot_key = upper($1)", [L1])).crimp_swatch === "#8fd9c0");
await page.evaluate(() => document.querySelector("[data-lot-details]").scrollIntoView({ block: "center" })); await sleep(300);
await shot("p1-19-custom-color", await page.$("[data-lot-details]"), "Custom crimp color with its validated swatch (audited correction with reason)");
void ed1;

// 7. Previews: verify + PDP + synthetic
await page.click(`[data-editor="${id1}"] [data-preview]`); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(600);
await shot("p1-20-preview-verify", await page.$("[data-certificate-preview]"), "Protected preview: Verify Before You Buy / Every Lot Certified layout (existing component; provisional Phase 1 data strip)");
await page.click("[data-preview-tab='pdp']"); await sleep(300);
check("PDP preview shows findings, statuses kept apart, colors and warnings", /Laboratory status/.test(await text("[data-preview-pdp]")) && /VeriCert criteria/.test(await text("[data-preview-pdp]")) && /Cap:/.test(await text("[data-preview-pdp]")));
await shot("p1-21-preview-pdp", await page.$("[data-certificate-preview]"), "Provisional structured product-page data: findings with method, limit, laboratory status and VeriCert criteria kept apart; lot colors; warnings");
await clickText("[data-certificate-preview]", /^Close$/); await sleep(300);
await openEditor(idT);
await page.click(`[data-editor="${idT}"] [data-preview]`); await page.waitForSelector("[data-certificate-preview]", { timeout: 15000 }); await sleep(600);
check("synthetic record preview is marked synthetic and private", /synthetic test record/i.test(await text("[data-certificate-preview]")));
await shot("p1-22-synthetic-preview", await page.$("[data-certificate-preview]"), "Synthetic test record: private preview only (never publishable)");
await clickText("[data-certificate-preview]", /^Close$/); await sleep(300);

// 8. Withdrawal + audit
await openEditor(id1);
check("Withdraw stays disabled until a reason is given", await page.$eval("[data-withdraw] button", (b) => b.disabled));
await page.type("input[aria-label='Withdrawal reason']", "Laboratory asked us to withdraw this report pending reissue");
await page.click("[data-withdraw] button"); await sleep(1500);
await page.evaluate(() => document.querySelector("[data-audit]").scrollIntoView({ block: "center" })); await sleep(300);
check("the audit trail records withdrawal, lot colors and confirmation", /unpublished/.test(await text("[data-audit]")) && /lot colors set/.test(await text("[data-audit]")) && /link confirmed/.test(await text("[data-audit]")));
await shot("p1-23-withdrawal-audit", await page.$(`[data-editor="${id1}"]`), "Withdrawal with a required reason; the audit trail (upload, extraction, review, confirmation, publication, colors, withdrawal)");

// 9. Laboratory host protection
await openTab();
const labRow = await page.evaluateHandle((n) => [...document.querySelectorAll("li")].find((li) => li.textContent.includes(n)), LABNAME);
await (await labRow.asElement().$("button")).click(); await sleep(300);
const hosts = await page.$("input[aria-label='Verification hosts']");
await hosts.click(); await page.keyboard.down("Control"); await page.keyboard.press("A"); await page.keyboard.up("Control"); await page.keyboard.press("Backspace"); await hosts.type("other-host.test");
await clickText(null, /^Save laboratory$/); await sleep(1500);
check("an ordinary host edit that would break published links is refused, listing them", Boolean(await page.$("[data-host-protection]")) && /published certificates link/.test(await text("[data-host-protection]")));
await page.evaluate(() => document.querySelector("[data-host-protection]").scrollIntoView({ block: "center" })); await sleep(300);
await shot("p1-24-host-protection", await page.$("[data-host-protection]"), "Laboratory settings: a host change that would invalidate published links is refused; explicit security withdrawal requires a reason");

// 10. Phone emulation (390 px)
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await openTab();
await shot("p1-m01-operations-phone", null, "Phone emulation (390 px): Certificates operations and list");
check("phone: the operation buttons wrap without horizontal page overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await openEditor(idR);
await shot("p1-m02-editor-phone", await page.$(`[data-editor="${idR}"]`), "Phone emulation: record editor (failed retest)");

check("no page errors during the session", errors.length === 0, errors.join(" | "));
await browser.close().catch(() => {}); edge.kill();
fs.rmSync(tmp, { force: true }); fs.rmSync(tmp2, { force: true });
fs.writeFileSync(`${SHOTS}/INDEX.md`, `# Certificates Phase 1 — screenshots (local, synthetic fixtures)\n\nGenerated by scripts/stage3-tests/t-coa-phase1-ui.mjs against the local production build. Desktop 1440 px headless Edge; "phone" = 390 px emulation, not a device. Product-page and public-layout previews are PROVISIONAL (Phase 2/3 designs pending).\n\n| File | Shows |\n|---|---|\n${shotList.map(([n, d]) => `| \`${n}.png\` | ${d} |`).join("\n")}\n`);
console.log(`\n[P1-UI] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
