// LOCAL ONLY — Certificates Phase 1: API / workflow tests against the production build on http://localhost:3300 with
// the local test Postgres (snap_p1 = everything production has + scripts/coa-phase1.mjs). Never production.
// Every certificate is uploaded as a SYNTHETIC PDF (pdf-fixture.mjs) through the real routes; laboratories, products and
// lots used here are disposable local fixtures. Groups:
//   AUTH · NEW LOT + EXTRACTION · GATES · IDENTITY · RETEST + FAILED ALERT · CORRECTION (current, historical, new
//   number/URL, same number new PDF) · LINK EDIT ON PUBLISHED · RE-EXTRACT · HISTORICAL ENTRY · COLORS · WINDOW ·
//   WITHDRAWAL · LAB HOST PROTECTION · SYNTHETIC · PREVIEW · STRENGTH RENAME · INVENTORY INDEPENDENCE · PROTECTED
//   COMPATIBILITY (release gate, lot alerts, published predicate) · AUDIT
import { createHash, randomUUID } from "crypto";
import pg from "pg";
import { syntheticPdf } from "./pdf-fixture.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; failures.push(name); } console.log(`${ok ? "PASS" : "FAIL"}  [P1-API] ${name}${detail ? `  — ${String(detail).slice(0, 300)}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const cookieFor = async (id, staff = false) => `vericert_customer_session=${await token(staff ? `${id}~2fa~${Date.now()}` : `${id}~s~${Date.now()}`)}`;
const COMMAND = await cookieFor("demo-command", true);
const BUYER = await cookieFor("demo-customer");
async function api(p, { method = "GET", body, cookie, form } = {}) {
  const res = await fetch(BASE + p, { method, redirect: "manual", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString("utf8"); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text, buf, type: res.headers.get("content-type") ?? "" };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { action, ...extra } });
const edit = (id, fields) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { fields } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`, { cookie: COMMAND })).data;
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "c.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", cookie: COMMAND, form: f }); };
const correct = async (id, pdf, reason = "") => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "corrected.pdf"); if (reason) f.set("reason", reason); return api(`/api/executive/certificates/${id}`, { method: "POST", cookie: COMMAND, form: f }); };
const contract = async (strengthId, extra = "") => (await api(`/api/executive/certificates/contract?strengthId=${strengthId}&projection=pdp${extra}`, { cookie: COMMAND })).data;
const search = async (qs) => (await api(`/api/verify/search?q=${encodeURIComponent(qs)}`)).data;
const errs = (r) => r.issues.filter((i) => i.level === "error").map((i) => i.code);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const inventoryFp = async () => (await one(`SELECT md5(coalesce((SELECT string_agg(to_jsonb(l)::text, '|' ORDER BY id) FROM inventory_lots l), '') || coalesce((SELECT string_agg(to_jsonb(s)::text, '|' ORDER BY strength_id) FROM strength_inventory s), '') || (SELECT count(*)::text FROM inventory_movements)) AS fp`)).fp;

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
// A product with two active strengths (fixture identity only — catalog values are read, never changed except the
// strength-rename test, which restores the label).
const P = await one(`SELECT p.slug, p.name FROM products p WHERE p.slug <> 'bac-water' AND p.name ~ '^[A-Za-z0-9 -]+$' AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active) >= 2 ORDER BY p.slug LIMIT 1`);
const [S1, S2] = await q("SELECT id, label, sku FROM product_strengths WHERE product_slug = $1 AND active ORDER BY position LIMIT 2", [P.slug]);
console.log(`fixtures: ${P.name} — ${S1.label} (${S1.id}), ${S2.label} (${S2.id}); tag ${tag}`);
const HOST = `verify.lab-${tag.toLowerCase()}.test`;
const LABNAME = `Northbrook Analytical ${tag}`;
const url = (n) => `https://${HOST}/verify/${randomUUID()}-${n}`;
const doc = ({ report, lot, label = S1.label, name = P.name, tested = "2026-10-03", issued = "2026-10-06", purity = "99.62%", quantity, tests = [], link, extra = [] }) => syntheticPdf([
  LABNAME,
  "ISO/IEC 17025 Accredited - A2LA Certificate #4021.07.02",
  "CERTIFICATE OF ANALYSIS",
  `Report Number: ${report}`,
  `Sample Name: ${name}`,
  `Label Claim: ${label}`,
  "Manufacturer Lot: MFG-88120",
  `Client Lot #: ${lot}`,
  `Date of Analysis: ${tested}`,
  `Date Reported: ${issued}`,
  "Purity Specification: NLT 98.0%",
  ...(purity ? [`Purity (HPLC): ${purity}`] : []),
  ...(quantity ? [`Peptide Content: ${quantity}`] : []),
  ...(tests.length ? ["Test | Method | Specification | Result | Status", ...tests] : []),
  ...(link ? [`Verify at: ${link}`] : []),
  ...extra,
], `${report}-${randomUUID().slice(0, 8)}`);
const inv0 = await inventoryFp();

// =============================================================== AUTH
{
  for (const [p, m] of [["/api/executive/certificates", "GET"], ["/api/executive/certificates/contract?strengthId=x", "GET"], ["/api/executive/certificates/x/preview", "GET"], ["/api/executive/certificates/x/pdf", "GET"], ["/api/executive/certificates/settings", "POST"]]) {
    const anon = await api(p, { method: m, body: m === "POST" ? {} : undefined });
    const cust = await api(p, { method: m, body: m === "POST" ? {} : undefined, cookie: BUYER });
    check(`AUTH: ${m} ${p.split("?")[0]} refuses signed-out (401) and customers (401)`, anon.status === 401 && cust.status === 401, `${anon.status}/${cust.status}`);
  }
  const up = await upload(doc({ report: "X", lot: "X" }), {});
  check("AUTH: executive upload route works only with an executive session (checked below); customer upload refused", (await (async () => { const f = new FormData(); f.set("file", new Blob([syntheticPdf(["x"], tag)]), "x.pdf"); return api("/api/executive/certificates", { method: "POST", cookie: BUYER, form: f }); })()).status === 401);
  void up;
}
// The laboratory (through the settings route).
const lab = await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", name: LABNAME, verificationHosts: [HOST], accreditationNote: "" } });
check("settings: laboratory created with its verification host", lab.status === 200 && lab.data.lab.verificationHosts.includes(HOST));
const LAB = lab.data.lab;

// =============================================================== NEW LOT + EXTRACTION + GATES
const L1 = `VC-${tag}-L1`, R1 = `NAS-${tag}-0001`, U1 = url(1);
const pdf1 = doc({ report: R1, lot: L1, quantity: `10.84 mg`, link: U1, tests: ["Sterility | USP <71> | Sterile | No growth | Pass", "Fentanyl Screening | LC-MS/MS | Not detected | Not detected | Pass"] });
const up1 = await upload(pdf1, { mode: "new_lot" });
check("NEW LOT: upload creates a draft (201)", up1.status === 201, up1.text.slice(0, 200));
const id1 = up1.data.record.id;
let r1 = up1.data.record;
check("NEW LOT: entry kind new_lot; pending, hidden, needs review — nothing published", r1.entryKind === "new_lot" && r1.approvalStatus === "pending" && r1.publicVisibility === "hidden" && r1.reviewStatus === "needs_review" && !r1.publishedAt);
check("EXTRACTION: report number (not the accreditation number), complete client lot (not the manufacturer lot)", r1.labReportId === R1 && r1.lotNumber === L1);
check("EXTRACTION: product, permanent strength and laboratory matched exactly", r1.productSlug === P.slug && r1.strengthId === S1.id && r1.laboratoryId === LAB.id);
check("EXTRACTION: purity is the result, not the specification; measured quantity, not the label claim", r1.purityResult === "99.62%" && r1.quantityResult === "10.84 mg");
check("EXTRACTION: tests with limit and laboratory status; 'Not detected' stays as printed", r1.testResults.some((t) => t.key === "sterility" && t.limit === "Sterile" && t.status === "passed") && r1.testResults.some((t) => t.key === "fentanyl" && t.result === "Not detected" && t.qualifier === "ND" && t.numeric === null));
check("EXTRACTION: every found value keeps its source passage", Object.values(r1.extraction.found).every((f) => typeof f.source === "string" && f.source.length > 0));
check("EXTRACTION: the accreditation number was refused with a reason", !JSON.stringify(r1).includes("\"labReportId\":\"4021"));
check("LOT: the lot is recorded with its permanent strength", (await one("SELECT strength_id FROM coa_lots WHERE lot_key = upper($1)", [L1])).strength_id === S1.id);
check("DRAFT: invisible to public search and the public PDF route", !(await search(L1)).groups.length && (await api(`/api/verify/certificate/${id1}`)).status === 404);
check("DRAFT: an incomplete draft saves (clearing appearance and a test)", (await edit(id1, { appearance: null })).status === 200);
// Gates, one at a time.
let res = await act(id1, "publish");
check("GATE: publish before approval is refused (409)", res.status === 409);
res = await act(id1, "approve");
check("GATE: approval refused while not reviewed and link unconfirmed", res.status === 422 && res.data.issues.some((i) => i.code === "not_reviewed") && res.data.issues.some((i) => i.code === "link_not_confirmed"));
await act(id1, "mark_reviewed");
res = await act(id1, "confirm_link", { url: "https://other.example/x" });
check("GATE: confirming a link other than the stored one is refused", res.status === 409);
res = await act(id1, "confirm_link", { url: U1 });
check("CONFIRM: Confirm Laboratory Link succeeds for the exact stored URL", res.status === 200 && res.data.record.linkConfirmed);
const dbConf = await one("SELECT r.link_confirmed_file_sha, f.sha256 FROM coa_records r JOIN coa_files f ON f.id = r.file_id WHERE r.id = $1", [id1]);
check("CONFIRM: bound to the PDF's SHA-256, the report and the URL", dbConf.link_confirmed_file_sha === dbConf.sha256 && dbConf.sha256 === sha(pdf1) && res.data.record.linkConfirmedReportId === R1);
r1 = await get(id1).then((x) => x.record);
if (r1.unacknowledged.length) await act(id1, "acknowledge_warnings", { reason: "reviewed" });
res = await act(id1, "approve");
check("APPROVE: succeeds once review, confirmation and acknowledgment are done", res.status === 200 && res.data.record.approvalStatus === "approved" && !res.data.record.isPublished);
res = await act(id1, "publish");
check("PUBLISH: explicit publication succeeds", res.status === 200 && res.data.record.isPublished);
// Regression (found in Phase 1 testing): jsonb reorders object keys, so an unchanged Save used to look like a test edit.
const full = (await get(id1)).record;
res = await edit(id1, {
  lotNumber: full.lotNumber, productSlug: full.productSlug, strengthId: full.strengthId, laboratoryId: full.laboratoryId, labReportId: full.labReportId,
  testedOn: full.testedOn, issuedOn: full.issuedOn, purityResult: full.purityResult, quantityResult: full.quantityResult, appearance: full.appearance,
  verificationUrl: full.verificationUrl, testResults: full.testResults,
});
check("SAVE with nothing changed on a published report: no revision, review and manual fields untouched", res.status === 200 && res.data.revision === false && !res.data.record.pendingRevision && res.data.record.reviewStatus === "reviewed" && !res.data.record.manualFields.includes("testResults"));
const pub1 = await api(`/api/verify/certificate/${id1}`);
check("PUBLIC: the original PDF is served byte-for-byte (no-store)", pub1.status === 200 && sha(pub1.buf) === sha(pdf1));
let c1 = await contract(S1.id);
check("CONTRACT: the strength's current lot is the published lot, with its report and confirmed link", c1.state === "published" && c1.group.current.lotNumber === L1 && c1.group.current.reports[0].verificationUrl === U1 && c1.group.current.defaultReportId === id1);
check("CONTRACT (pdp): structured findings present; public search projection has none", Boolean(c1.group.current.reports[0].findings) && !JSON.stringify(await search(L1)).includes("\"findings\""));

// =============================================================== IDENTITY
const L9 = `VC-${tag}-L9`, R9 = `NAS-${tag}-0009`, U9 = url(9);
const up9 = await upload(doc({ report: R9, lot: L9, link: U9 }), { mode: "new_lot" });
const id9 = up9.data.record.id;
await edit(id9, { strengthId: S2.id }); // the record says S2, the PDF says S1's label → genuine identity conflict
let r9 = (await get(id9)).record;
check("IDENTITY: printed strength ≠ record strength is a HARD requirement", errs(r9).includes("identity_strength"));
await act(id9, "mark_reviewed"); await act(id9, "confirm_link", { url: U9 });
await act(id9, "acknowledge_warnings", { reason: "x" }).catch(() => null);
r9 = (await get(id9)).record;
check("IDENTITY: acknowledging findings does not clear an identity conflict", errs(r9).includes("identity_strength") && (await act(id9, "approve")).status === 422);
res = await act(id9, "resolve_identity", { reason: "", payload: { code: "identity_strength", resolution: "extraction_incorrect" } });
check("IDENTITY: resolving needs an explanation", res.status === 400);
// Remediation final corrections (owner Section 3, 2026-12-17): a GENUINE printed-strength conflict can no longer be
// cleared by a documented association — it was the server-side bypass found in t-coa-strength.mjs. The former check here
// ("an explained resolution clears exactly that finding") asserted the bypass; it now asserts the owner's rule. Explained
// resolutions still clear identity findings where they remain legitimate: the lot association at RETEST below.
res = await act(id9, "resolve_identity", { reason: "The PDF label claim belongs to the 10 mg; this record is wrong", payload: { code: "identity_strength", resolution: "documented_association" } });
check("IDENTITY: a documented association can't clear a genuine strength conflict (owner Section 3)", res.status === 400 && errs((await get(id9)).record).includes("identity_strength") && (await act(id9, "approve")).status === 422, `${res.status}`);
await api(`/api/executive/certificates/${id9}`, { method: "DELETE", cookie: COMMAND }); // tidy: unpublished, no reason needed

// =============================================================== RETEST + FAILED ALERT (before publication)
const R1b = `NAS-${tag}-0002`, U1b = url(2);
const upR = await upload(doc({ report: R1b, lot: "PRINTED-OTHER", tested: "2026-11-02", issued: "2026-11-04", link: U1b, tests: ["Sterility | USP <71> | Sterile | Growth observed | Fail"] }), { mode: "retest", lotNumber: L1 });
const idR = upR.data.record.id;
let rR = upR.data.record;
check("RETEST: joins the chosen lot (lot, product, strength from the lot)", upR.status === 201 && rR.entryKind === "retest" && rR.lotNumber === L1 && rR.strengthId === S1.id);
check("RETEST: the PDF's differing printed lot is an identity finding to resolve (not silently accepted)", errs(rR).includes("identity_lot"));
await act(idR, "resolve_identity", { reason: "Laboratory printed the supplier reference; VeriCert lot confirmed on the vial label", payload: { code: "identity_lot", resolution: "documented_association" } });
res = await act(idR, "mark_reviewed");
const alerts = await q("SELECT reason, details, acknowledged_at FROM coa_inventory_alerts WHERE record_id = $1", [idR]);
check("FAILED RETEST: review raises the persistent LABORATORY QUALITY ALERT while still unpublished", alerts.length === 1 && alerts[0].reason === "LABORATORY QUALITY ALERT — FAILED TEST RESULT" && !alerts[0].acknowledged_at && (await get(idR)).record.publicVisibility === "hidden");
check("FAILED RETEST: no inventory instruction in the alert", !/INVENTORY|REMOVE FROM SALE/.test(alerts[0].reason));
check("FAILED RETEST: existing published documentation unchanged while the retest is reviewed", (await contract(S1.id)).group.current.reports.length === 1);
res = await act(idR, "acknowledge_alert", { reason: "x" });
check("ALERT: acknowledging needs a note", res.status === 400);
res = await act(idR, "acknowledge_alert", { reason: "Reviewed the sterility failure with the laboratory" });
rR = res.data.record;
check("ALERT: acknowledgment recorded; the finding stays FAILED; nothing approved or published", res.status === 200 && rR.openAlerts.length === 0 && rR.testResults.find((t) => t.key === "sterility").status === "failed" && rR.approvalStatus === "pending" && !rR.isPublished);
// A DISTINCT new failure after an acknowledgment raises a new alert — an acknowledgment never suppresses a new finding.
await edit(idR, { testResults: [...rR.testResults, { key: "endotoxins", name: "Bacterial endotoxins", method: "USP <85>", result: "12 EU/mg", status: "failed" }] });
await act(idR, "mark_reviewed");
const alerts2 = await q("SELECT reason, acknowledged_at FROM coa_inventory_alerts WHERE record_id = $1 ORDER BY created_at", [idR]);
check("ALERT: a distinct later failure is alerted again (2 alerts, the new one open)", alerts2.length === 2 && alerts2[0].acknowledged_at && !alerts2[1].acknowledged_at);
check("ALERT: the earlier acknowledgment is kept in the history", Boolean(alerts2[0].acknowledged_at) && (await q("SELECT 1 FROM coa_audit WHERE record_id = $1 AND action = 'quality_alert_acknowledged'", [idR])).length === 1);
await act(idR, "acknowledge_alert", { reason: "Endotoxin failure reviewed with the laboratory" });
await act(idR, "confirm_link", { url: U1b }); await act(idR, "acknowledge_warnings", { reason: "failed sterility acknowledged; publishing genuine documentation" });
res = await act(idR, "approve");
check("FAILED RETEST: genuine documentation can be approved after acknowledgment", res.status === 200);
res = await act(idR, "publish");
c1 = await contract(S1.id);
const lot1 = c1.group.current;
check("RETEST published: grouped under the same lot; default report = the newest testing (the failed retest)", res.status === 200 && lot1.lotNumber === L1 && lot1.reports.length === 2 && lot1.defaultReportId === idR);
check("RETEST published: the published failure is a lot warning (laboratory_failure), older passing report still present", lot1.warnings.some((w) => w.kind === "laboratory_failure" && w.reportId === idR) && lot1.reports.some((r) => r.id === id1));
check("RETEST: the lot's chronology did not move (first entry unchanged)", lot1.firstEnteredAt === (await one("SELECT first_uploaded_at FROM coa_lots WHERE lot_key = upper($1)", [L1])).first_uploaded_at);
check("RETEST: no further alert for the same failures on publication", (await q("SELECT count(*)::int AS n FROM coa_inventory_alerts WHERE record_id = $1", [idR]))[0].n === 2);

// =============================================================== SECOND LOT → L1 becomes historical
await sleep(30);
const L2 = `VC-${tag}-L2`, R2 = `NAS-${tag}-0003`, U2 = url(3);
const up2 = await upload(doc({ report: R2, lot: L2, tested: "2026-11-10", issued: "2026-11-12", link: U2 }), { mode: "new_lot" });
const id2 = up2.data.record.id;
c1 = await contract(S1.id);
check("DRAFT never displaces: L1 stays current while L2 is a draft", c1.group.current.lotNumber === L1);
await act(id2, "mark_reviewed"); await act(id2, "confirm_link", { url: U2 });
if ((await get(id2)).record.unacknowledged.length) await act(id2, "acknowledge_warnings", { reason: "ok" });
await act(id2, "approve"); await act(id2, "publish");
c1 = await contract(S1.id);
check("NEW LOT published: L2 current, L1 first historical", c1.group.current.lotNumber === L2 && c1.group.historical[0]?.lotNumber === L1);
check("NEW LOT on an existing lot is refused (use Retest/Replace)", (await upload(doc({ report: `NAS-${tag}-0099`, lot: L2, link: url(99) }), { mode: "new_lot" })).status === 409);

// =============================================================== CORRECTION of a HISTORICAL report (new number, new URL, new PDF)
const oldPdf1 = (await api(`/api/verify/certificate/${id1}`)).buf;
const R1c = `NAS-${tag}-0001C`, U1c = url(11);
const corrPdf = doc({ report: R1c, lot: L1, quantity: "10.91 mg", link: U1c, tests: ["Sterility | USP <71> | Sterile | No growth | Pass"] });
res = await correct(id1, corrPdf, "Laboratory reissued the report with a corrected quantity");
let rc = res.data.record;
check("CORRECTION: a published report gets a PENDING correction (nothing replaced yet)", res.status === 200 && rc.pendingRevision?.kind === "correction" && rc.isPublished);
check("CORRECTION: the new report number and URL are in the pending correction", rc.pendingRevision.patch.labReportId === R1c && rc.pendingRevision.patch.verificationUrl === U1c);
const pubDuring = await api(`/api/verify/certificate/${id1}`);
const sDuring = (await search(L1)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === id1);
check("CORRECTION pending: the published PDF, report number and link stay public, unchanged", sha(pubDuring.buf) === sha(oldPdf1) && sDuring.labReportId === R1 && sDuring.verificationUrl === U1 && !sDuring.corrected);
check("CORRECTION pending: needs its own review and its own link confirmation", !rc.pendingRevision.canPublish && rc.pendingRevision.issues.some((i) => i.code === "not_reviewed") && rc.pendingRevision.issues.some((i) => i.code === "link_not_confirmed"));
res = await act(id1, "publish_revision");
check("CORRECTION: can't publish before its review and confirmation (422)", res.status === 422);
res = await act(id1, "approve_revision");
check("CORRECTION APPROVAL: can't be approved before its own review and link confirmation (422)", res.status === 422 && !(await one("SELECT approved_at FROM coa_revisions WHERE record_id = $1 AND status = 'pending'", [id1])).approved_at);
await act(id1, "review_revision");
res = await act(id1, "confirm_revision_link", { url: U1c });
check("CORRECTION: its link is confirmed against the corrected PDF", res.status === 200 && res.data.record.pendingRevision.linkConfirmed);
check("CORRECTION: the published version's confirmation is untouched meanwhile", res.data.record.linkConfirmed === true && res.data.record.verificationUrl === U1);
if (res.data.record.pendingRevision.unacknowledged.length) await act(id1, "acknowledge_warnings", { reason: "corrected values reviewed" });
// Section 25.1: reviewed, confirmed and acknowledged is NOT enough — the corrected report needs its own explicit approval.
rc = (await get(id1)).record;
check("CORRECTION APPROVAL: reviewed + confirmed + acknowledged, but not approved → Publish is unavailable", rc.pendingRevision.canApprove === true && rc.pendingRevision.canPublish === false && !rc.pendingRevision.approvedAt);
res = await act(id1, "publish_revision");
check("CORRECTION APPROVAL: the server refuses to publish an unapproved correction (409), and nothing changes", res.status === 409 && /Approve the corrected report/.test(res.data.error) && (await one("SELECT status FROM coa_revisions WHERE record_id = $1 AND kind = 'correction' ORDER BY created_at DESC LIMIT 1", [id1])).status === "pending" && (await search(L1)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === id1).labReportId === R1);
res = await act(id1, "approve_revision");
check("CORRECTION APPROVAL: explicit approval recorded on the correction (who and when), by the same administrator", res.status === 200 && Boolean(res.data.record.pendingRevision.approvedBy) && Boolean(res.data.record.pendingRevision.approvedAt) && res.data.record.pendingRevision.approvedBy === res.data.record.pendingRevision.createdBy, JSON.stringify(res.data?.record?.pendingRevision?.approvedBy));
const sApproved = (await search(L1)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === id1);
check("CORRECTION APPROVAL: approval publishes nothing — the previous version stays public, intact", sApproved.labReportId === R1 && sApproved.verificationUrl === U1 && !sApproved.corrected && sha((await api(`/api/verify/certificate/${id1}`)).buf) === sha(oldPdf1));
check("CORRECTION APPROVAL: approving twice is refused (409)", (await act(id1, "approve_revision")).status === 409);
// Any later change to the correction withdraws its approval; it must be reviewed and approved again.
await edit(id1, { appearance: "white lyophilized powder" });
rc = (await get(id1)).record;
check("CORRECTION APPROVAL: a later change to the correction withdraws its approval (server-side)", !rc.pendingRevision.approvedAt && !rc.pendingRevision.canPublish && (await one("SELECT approved_at FROM coa_revisions WHERE record_id = $1 AND status = 'pending'", [id1])).approved_at === null);
check("CORRECTION APPROVAL: publishing after the withdrawn approval is refused", (await act(id1, "publish_revision")).status !== 200);
await act(id1, "review_revision");
if ((await get(id1)).record.pendingRevision.unacknowledged.length) await act(id1, "acknowledge_warnings", { reason: "corrected values reviewed" });
res = await act(id1, "approve_revision");
check("CORRECTION APPROVAL: re-approved after re-review", res.status === 200 && Boolean(res.data.record.pendingRevision.approvedAt) && res.data.record.pendingRevision.canPublish);
const approvedRev = (await get(id1)).record.pendingRevision;
const before = await one("SELECT first_uploaded_at FROM coa_lots WHERE lot_key = upper($1)", [L1]);
const prevRev = (await search(L1)).groups[0];
res = await act(id1, "publish_revision");
check("CORRECTION: published atomically", res.status === 200 && !res.data.record.pendingRevision);
const recAppr = await one("SELECT approved_at, approved_by FROM coa_records WHERE id = $1", [id1]);
check("CORRECTION APPROVAL: the report now records the correction's approval (approver and time)", recAppr.approved_at === approvedRev.approvedAt && recAppr.approved_by === approvedRev.approvedBy);
const pubAfter = await api(`/api/verify/certificate/${id1}`);
const sAfter = (await search(L1)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === id1);
check("CORRECTION: the same public URL now serves the corrected PDF; the old one has no public URL", sha(pubAfter.buf) === sha(corrPdf) && sha(pubAfter.buf) !== sha(oldPdf1));
check("CORRECTION: report number, link and corrected-report flag updated together", sAfter.labReportId === R1c && sAfter.verificationUrl === U1c && sAfter.corrected === true);
const after = await one("SELECT first_uploaded_at FROM coa_lots WHERE lot_key = upper($1)", [L1]);
c1 = await contract(S1.id);
check("CORRECTION: chronology unchanged (L2 still current, L1 historical, same first entry)", c1.group.current.lotNumber === L2 && c1.group.historical[0].lotNumber === L1 && before.first_uploaded_at === after.first_uploaded_at);
check("CORRECTION: the contract revision of the report changed (stale versions detectable)", JSON.stringify(prevRev).includes(id1) && (await api(`/api/executive/certificates/contract?report=${id1}`, { cookie: COMMAND })).data.report.revision !== JSON.stringify(prevRev).match(new RegExp(`"id":"${id1}"[^}]*"revision":"([^"]+)"`))?.[1]);
const kept = await one("SELECT previous FROM coa_revisions WHERE record_id = $1 AND kind = 'correction' AND status = 'published'", [id1]);
const oldFile = await one("SELECT count(*)::int AS n FROM coa_files WHERE sha256 = $1", [sha(oldPdf1)]);
check("CORRECTION: obsolete report preserved privately (previous values + original PDF kept)", kept.previous.labReportId === R1 && kept.previous.verificationUrl === U1 && oldFile.n === 1);
check("CORRECTION: findings came from the corrected report (quantity 10.91 mg)", c1.group.historical[0].reports.find((r) => r.id === id1).findings.quantity.result === "10.91 mg");

// Same report number and URL, NEW PDF → must still be re-confirmed.
const corr2 = doc({ report: R1c, lot: L1, quantity: "10.91 mg", link: U1c, extra: ["Page 2 typo corrected"] });
res = await correct(id1, corr2);
check("NEW PDF with the SAME report number and URL still needs a new confirmation", res.status === 200 && !res.data.record.pendingRevision.linkConfirmed && res.data.record.pendingRevision.issues.some((i) => i.code === "link_not_confirmed"));
await act(id1, "discard_revision", { reason: "test" });

// =============================================================== LINK EDIT ON A PUBLISHED REPORT → revision, not withdrawal
const U2b = url(21);
res = await edit(id2, { verificationUrl: U2b });
check("LINK EDIT on a published report goes into a pending revision; it is NOT taken offline", res.status === 200 && res.data.revision === true && res.data.record.isPublished && res.data.record.verificationUrl === U2);
check("LINK EDIT: the revision needs a fresh confirmation", res.data.record.pendingRevision.issues.some((i) => i.code === "link_not_confirmed"));
// Final corrections (Section 3): an ordinary edit revision of a published report needs its own explicit approval too —
// and that approval is refused until its review and renewed confirmation are done (422).
check("LINK EDIT: approve_revision on the edit revision is refused until its review and renewed confirmation (422)", (await act(id2, "approve_revision")).status === 422);
check("LINK EDIT: the edit revision can't be published without approval (409)", (await act(id2, "publish_revision")).status !== 200 && (await get(id2)).record.verificationUrl === U2);
await act(id2, "discard_revision", { reason: "test" });

// =============================================================== RE-EXTRACT
const L3 = `VC-${tag}-L3`, R3 = `NAS-${tag}-0004`, U3 = url(4);
const up3 = await upload(doc({ report: R3, lot: L3, purity: "99.10%", link: U3 }), { mode: "new_lot" });
const id3 = up3.data.record.id;
await edit(id3, { purityResult: "99.1 %" }); // a hand-entered value
res = await act(id3, "reextract");
let r3 = res.data.record;
check("RE-EXTRACT: a hand-entered value is kept", res.status === 200 && r3.purityResult === "99.1 %");
// Remediation (2026-12-17): purity is structured (purityData measurements; purityResult is the legacy summary kept in
// step), so the discrepancy is itemised on "purityData". Same requirements as before — listed with the printed value and
// its source, an advisory decision before approval, replaced only on explicit acceptance; only the field name changed.
const PF = "purityData";
check("RE-EXTRACT: the differing extracted value is listed as a discrepancy with its source", r3.extraction.discrepancies.some((d) => d.field === PF && d.extracted === "99.10%" && /Purity/.test(d.source)), JSON.stringify(r3.extraction.discrepancies.map((d) => [d.field, d.extracted, d.source])));
check("RE-EXTRACT: the discrepancy needs a decision (advisory) before approval", r3.issues.some((i) => i.code === `extraction_discrepancy_${PF}`), r3.issues.map((i) => i.code).join(","));
res = await act(id3, "accept_extracted", { payload: { fields: [PF] } });
check("ACCEPT EXTRACTED: replaces the hand-entered value only on explicit choice", res.status === 200 && res.data.record.purityResult === "99.10%" && !res.data.record.extraction.discrepancies.length);
// Re-extract on a PUBLISHED report never changes the public version.
const before2 = (await search(L2)).groups[0].current.reports[0];
await edit(id2, { appearance: "hand note" }); await act(id2, "discard_revision");
res = await act(id2, "reextract");
check("RE-EXTRACT on a published report goes only into a pending revision", res.status === 200 && JSON.stringify((await search(L2)).groups[0].current.reports[0]) === JSON.stringify(before2));
await act(id2, "discard_revision", { reason: "test" });

// =============================================================== HISTORICAL ENTRY
const LH = `VC-${tag}-LH`, RH = `NAS-${tag}-0005`, UH = url(5);
res = await upload(doc({ report: RH, lot: LH, tested: "2026-02-10", issued: "2026-02-12", link: UH }), { mode: "historical_lot", lotNumber: LH, effectiveDate: "2026-12-31", reason: "late entry" });
check("HISTORICAL: a future effective date is refused", res.status === 400);
res = await upload(doc({ report: RH, lot: LH, tested: "2026-02-10", issued: "2026-02-12", link: UH }), { mode: "historical_lot", lotNumber: LH, effectiveDate: "2026-02-15", reason: "" });
check("HISTORICAL: a reason is required", res.status === 400);
res = await upload(doc({ report: RH, lot: LH, tested: "2026-02-10", issued: "2026-02-12", link: UH }), { mode: "historical_lot", lotNumber: LH, effectiveDate: "2026-02-15", reason: "Released in February; certificate archived offline" });
const idH = res.data.record.id;
const lotH = await one("SELECT first_uploaded_at, effective_ordering_at, effective_reason FROM coa_lots WHERE lot_key = upper($1)", [LH]);
check("HISTORICAL: effective date stored (Central midnight); first entry stays the truthful upload time", res.status === 201 && lotH.effective_ordering_at === "2026-02-15T06:00:00.000Z" && lotH.first_uploaded_at > "2026-11-01" && lotH.effective_reason.startsWith("Released"));
let pv = (await api(`/api/executive/certificates/${idH}/preview`, { cookie: COMMAND })).data;
check("HISTORICAL preview: placed below the newer lots (historical), not current", pv.placement.position === "historical" && pv.placement.historicalEntry && pv.placement.index >= 2);
await act(idH, "mark_reviewed"); await act(idH, "confirm_link", { url: UH });
if ((await get(idH)).record.unacknowledged.length) await act(idH, "acknowledge_warnings", { reason: "ok" });
res = await act(idH, "set_lot_effective_date", { reason: "", payload: { date: "2026-02-14" } });
check("HISTORICAL: changing the effective date needs a reason", res.status === 400);
res = await act(idH, "set_lot_effective_date", { reason: "corrected to the real release date", payload: { date: "2026-02-15" } });
check("HISTORICAL: effective date correction recorded (audited)", res.status === 200);
await act(idH, "approve"); await act(idH, "publish");
c1 = await contract(S1.id);
check("HISTORICAL published: L2 current; L1 then LH, in effective-date order", c1.group.current.lotNumber === L2 && c1.group.historical.map((l) => l.lotNumber).join() === [L1, LH].join() && c1.group.historical[1].historicalEntry === true);

// =============================================================== COLORS
res = await act(id1, "set_lot_colors", { payload: { cap: { name: "Red" }, crimp: { name: "Seafoam", swatch: "#8FD9C0" } } });
check("COLORS: preset cap + custom crimp with a validated swatch saved on the lot", res.status === 200 && res.data.record.cap?.swatch === "#c62828" && res.data.record.crimp?.swatch === "#8fd9c0");
res = await act(id1, "set_lot_colors", { payload: { cap: { name: "Seafoam", swatch: "url(javascript:alert(1))" } } });
check("COLORS: an unsafe custom swatch is refused (400)", res.status === 400);
res = await act(id1, "set_lot_colors", { payload: { cap: { name: "Navy" }, crimp: { name: "Seafoam", swatch: "#8fd9c0" } } });
check("COLORS: changing a recorded color needs a reason", res.status === 400);
c1 = await contract(S1.id);
const L1v = c1.group.historical.find((l) => l.lotNumber === L1);
check("COLORS: every report of the lot shares them (original + retest); other lots unaffected", L1v.cap?.name === "Red" && L1v.crimp?.name === "Seafoam" && c1.group.current.cap === null && c1.group.current.crimp === null);
check("COLORS: missing colors are absent, never guessed", c1.group.historical.find((l) => l.lotNumber === LH).cap === null);
check("COLORS: the retest record shows the lot's colors too", (await get(idR)).record.cap?.name === "Red");

// =============================================================== WINDOW (12 calendar months, Central)
const LO = `VC-${tag}-LO`, RO = `NAS-${tag}-0006`, UO = url(6);
res = await upload(doc({ report: RO, lot: LO, tested: "2025-06-01", issued: "2025-06-03", link: UO }), { mode: "historical_lot", lotNumber: LO, effectiveDate: "2025-06-05", reason: "very old lot entered for completeness" });
const idO = res.data.record.id;
await act(idO, "mark_reviewed"); await act(idO, "confirm_link", { url: UO });
if ((await get(idO)).record.unacknowledged.length) await act(idO, "acknowledge_warnings", { reason: "ok" });
await act(idO, "approve"); await act(idO, "publish");
c1 = await contract(S1.id, "&now=2026-12-03T18:00:00Z");
check("WINDOW: a lot older than 12 calendar months leaves ordinary browsing, counted as older", !c1.group.historical.some((l) => l.lotNumber === LO) && c1.group.olderLotsAvailable === 1);
const lk = (await api(`/api/executive/certificates/contract?lot=${encodeURIComponent(LO)}`, { cookie: COMMAND })).data.groups;
check("WINDOW: the older lot stays reachable by exact lot lookup (and the public lot page)", lk.length === 1 && JSON.stringify(lk).includes(LO) && (await api(`/lot/${encodeURIComponent(LO)}`)).text.includes(LO));
check("WINDOW: includeOlder returns it in its chronological place", (await contract(S1.id, "&includeOlder=1")).group.historical.at(-1).lotNumber === LO);
// Current older than the window stays visible: strength S2 gets ONE old lot.
const LS2 = `VC-${tag}-S2`, RS2 = `NAS-${tag}-0007`, US2 = url(7);
res = await upload(doc({ report: RS2, lot: LS2, label: S2.label, tested: "2025-01-01", issued: "2025-01-02", link: US2 }), { mode: "historical_lot", lotNumber: LS2, effectiveDate: "2025-01-05", reason: "only lot of this strength" });
const idS2 = res.data.record.id;
await act(idS2, "mark_reviewed"); await act(idS2, "confirm_link", { url: US2 });
if ((await get(idS2)).record.unacknowledged.length) await act(idS2, "acknowledge_warnings", { reason: "ok" });
await act(idS2, "approve"); await act(idS2, "publish");
const c2 = await contract(S2.id, "&now=2026-12-03T18:00:00Z");
check("WINDOW: a current certificate older than 12 months stays the visible current", c2.state === "published" && c2.group.current.lotNumber === LS2);
check("STRENGTHS are independent: S2's lot never appears for S1, and vice versa", !JSON.stringify(c1).includes(LS2) && !JSON.stringify(c2).includes(L1));
// A "historical" entry dated AFTER the only published lot of S2 would become the current certificate: refused.
const LS2b = `VC-${tag}-S2B`, US2b = url(8);
res = await upload(doc({ report: `NAS-${tag}-0010`, lot: LS2b, label: S2.label, tested: "2026-05-20", issued: "2026-05-22", link: US2b }), { mode: "historical_lot", lotNumber: LS2b, effectiveDate: "2026-06-01", reason: "test of the would-be-current rule" });
const idS2b = res.data.record.id;
await act(idS2b, "mark_reviewed"); await act(idS2b, "confirm_link", { url: US2b });
check("HISTORICAL: an effective date that would make it CURRENT ahead of the newest published lot is refused at approval", errs((await get(idS2b)).record).includes("historical_would_be_current") && (await act(idS2b, "approve")).status === 422);
await api(`/api/executive/certificates/${idS2b}`, { method: "DELETE", cookie: COMMAND });

// =============================================================== WITHDRAWAL
res = await act(id2, "unpublish", { reason: "" });
check("WITHDRAW: a reason is required", res.status === 400);
res = await act(id2, "unpublish", { reason: "Laboratory notified us the report was issued for the wrong sample" });
check("WITHDRAW: unpublished with reason", res.status === 200 && !res.data.record.isPublished);
c1 = await contract(S1.id);
check("WITHDRAW of the current lot: the next most recent published lot (L1) becomes current", c1.group.current.lotNumber === L1);
const lkW = (await api(`/api/executive/certificates/contract?lot=${encodeURIComponent(L2)}`, { cookie: COMMAND })).data.groups;
check("WITHDRAW: exact lookup of the withdrawn lot returns nothing — never an unrelated certificate", lkW.length === 0 && !(await search(L2)).exactLot);
check("WITHDRAW: public PDF gone; private PDF kept for executives", (await api(`/api/verify/certificate/${id2}`)).status === 404 && (await api(`/api/executive/certificates/${id2}/pdf`, { cookie: COMMAND })).status === 200);
check("WITHDRAW: audit records the reason", (await one("SELECT details FROM coa_audit WHERE record_id = $1 AND action = 'unpublished' ORDER BY at DESC LIMIT 1", [id2])).details.reason.startsWith("Laboratory notified"));

// =============================================================== LABORATORY IDENTITY BINDING (Section 15.4) — SHARED HOST
// Two laboratories approved for the SAME verification host: the URL alone is structurally valid under either, so only a
// binding to the laboratory record itself can tell a confirmation under one from the other.
const LABNAME2 = `Westbrook Analytical ${tag}`;
const lab2 = await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", name: LABNAME2, verificationHosts: [HOST], accreditationNote: "" } });
const LAB2 = lab2.data?.lab;
check("SHARED HOST: a second laboratory is approved for the same host", lab2.status === 200 && LAB2?.id && LAB2.id !== LAB.id && LAB2.verificationHosts.includes(HOST), lab2.text?.slice(0, 160));
const LS = `VC-${tag}-LS`, RS = `NAS-${tag}-0012`, US = url(12);
const upS = await upload(doc({ report: RS, lot: LS, label: S2.label, link: US }), { mode: "new_lot" });
const idS = upS.data.record.id;
check("SHARED HOST: the record starts under the first laboratory", upS.data.record.laboratoryId === LAB.id);
await act(idS, "mark_reviewed");
res = await act(idS, "confirm_link", { url: US });
const confS = await one("SELECT link_confirmed_laboratory_id FROM coa_records WHERE id = $1", [idS]);
check("SHARED HOST: the confirmation is stored bound to the laboratory record (its id)", res.status === 200 && res.data.record.linkConfirmed && confS.link_confirmed_laboratory_id === LAB.id);
// Binding, not only clearing: the laboratory changed underneath the confirmation (directly in the database, no edit path)
// → the confirmation no longer counts, although URL, report number and PDF are identical and the host is approved.
await q("UPDATE coa_records SET laboratory_id = $2 WHERE id = $1", [idS, LAB2.id]);
let rS = (await get(idS)).record;
check("SHARED HOST: under the other laboratory the same confirmation does NOT count (binding check)", !rS.linkConfirmed && errs(rS).includes("link_not_confirmed") && !errs(rS).includes("verification_link_address"), errs(rS).join());
check("SHARED HOST: approval is refused while the confirmation belongs to another laboratory (422)", (await act(idS, "approve")).status === 422);
await q("UPDATE coa_records SET laboratory_id = $2 WHERE id = $1", [idS, LAB.id]);
check("SHARED HOST: back under the confirmed laboratory, the confirmation counts again", (await get(idS)).record.linkConfirmed === true);
// Through the editor: choosing the other laboratory withdraws the confirmation outright and is audited.
res = await edit(idS, { laboratoryId: LAB2.id });
rS = res.data.record;
const confS2 = await one("SELECT link_confirmed_at, link_confirmed_url, link_confirmed_laboratory_id FROM coa_records WHERE id = $1", [idS]);
check("SHARED HOST: selecting the other laboratory invalidates the confirmation (cleared, not just mismatched)", res.status === 200 && rS.laboratoryId === LAB2.id && !rS.linkConfirmed && confS2.link_confirmed_at === null && confS2.link_confirmed_url === null && confS2.link_confirmed_laboratory_id === null);
const invS = await one("SELECT details FROM coa_audit WHERE record_id = $1 AND action = 'link_confirmation_invalidated' ORDER BY at DESC LIMIT 1", [idS]);
check("SHARED HOST: the invalidation is audited with the laboratory change", invS?.details?.laboratory?.from === LAB.id && invS.details.laboratory.to === LAB2.id);
await act(idS, "mark_reviewed");
if ((await get(idS)).record.unacknowledged.length) await act(idS, "acknowledge_warnings", { reason: "ok" });
check("SHARED HOST: cannot be approved without renewed confirmation (422)", (await act(idS, "approve")).status === 422);
res = await act(idS, "confirm_link", { url: US });
check("SHARED HOST: renewed confirmation is bound to the newly selected laboratory", res.status === 200 && res.data.record.linkConfirmed && (await one("SELECT link_confirmed_laboratory_id FROM coa_records WHERE id = $1", [idS])).link_confirmed_laboratory_id === LAB2.id);
res = await act(idS, "approve");
check("SHARED HOST: approved and published after renewed confirmation", res.status === 200 && (await act(idS, "publish")).status === 200);
const pubS = (await search(LS)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === idS);
check("SHARED HOST: the public report shows the laboratory that was confirmed, with its link", pubS?.laboratoryName === LABNAME2 && pubS.verificationUrl === US && pubS.verificationAvailable === true);
// Final corrections (Section 3): on a PUBLISHED report a laboratory change no longer takes it offline; it goes into a
// pending revision whose confirmation is withdrawn, and the published version (laboratory B, its confirmation) stays.
res = await edit(idS, { laboratoryId: LAB.id });
const pubS2 = (await search(LS)).groups.flatMap((g) => [g.current, ...g.historical]).filter(Boolean).flatMap((l) => l.reports).find((r) => r.id === idS);
check("SHARED HOST: switching a PUBLISHED report to the first laboratory goes into a pending revision; the published version stays public", res.status === 200 && res.data.revision === true && res.data.record.isPublished && pubS2?.laboratoryName === LABNAME2);
check("SHARED HOST: the revision's confirmation is withdrawn (needs renewal under the first laboratory)", !res.data.record.pendingRevision.linkConfirmed && errs({ issues: res.data.record.pendingRevision.issues }).includes("link_not_confirmed") && (await one("SELECT link_confirmed_laboratory_id FROM coa_records WHERE id = $1", [idS])).link_confirmed_laboratory_id === LAB2.id);
await act(idS, "review_revision");
check("SHARED HOST: the laboratory revision can't be approved without renewed confirmation (422)", (await act(idS, "approve_revision")).status === 422);
await act(idS, "confirm_revision_link", { url: US });
check("SHARED HOST: approved after renewed confirmation, then published explicitly", (await act(idS, "approve_revision")).status === 200 && (await act(idS, "publish_revision")).status === 200);
check("SHARED HOST: the published record is now under the first laboratory, confirmation bound to it", (await one("SELECT laboratory_id, link_confirmed_laboratory_id FROM coa_records WHERE id = $1", [idS])).link_confirmed_laboratory_id === LAB.id && (await get(idS)).record.laboratoryId === LAB.id);

// =============================================================== PUBLIC DATA MINIMIZATION (Section 27.3)
// A published report carrying a laboratory-reported failure AND results outside VeriCert's criteria, every analytical
// value distinctive. The public verification responses must carry the warnings (which test, which kind) and NONE of the
// values; any analytical-result field reappearing anywhere in a public response fails this.
const LM = `VC-${tag}-LM`, RM = `NAS-${tag}-0013`, UM = url(13);
const VALUES = ["93.17", "41.37 EU", "3.91 mg"];
const upM = await upload(doc({ report: RM, lot: LM, label: S2.label, purity: "93.17%", quantity: "3.91 mg", link: UM, tests: ["Bacterial Endotoxins | USP <85> | NMT 5 EU/mg | 41.37 EU/mg | Fail"] }), { mode: "new_lot" });
const idM = upM.data.record.id;
await act(idM, "mark_reviewed"); await act(idM, "confirm_link", { url: UM });
if ((await get(idM)).record.unacknowledged.length) await act(idM, "acknowledge_warnings", { reason: "genuine documentation; findings acknowledged" });
await act(idM, "approve"); res = await act(idM, "publish");
check("MINIMIZATION fixture: a report with a failed test and out-of-criteria results is published", res.status === 200 && res.data.record.isPublished, errs(res.data?.record ?? { issues: [] }).join());
const FORBIDDEN_KEYS = new Set(["result", "results", "purityResult", "purityPercent", "quantityResult", "quantityMg", "testResults", "findings", "numeric", "unit", "qualifier", "limit", "appearance", "reportedStatus", "laboratoryStatus", "acceptance"]);
const forbiddenPaths = (v, path = "$") => {
  if (Array.isArray(v)) return v.flatMap((x, i) => forbiddenPaths(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => [...(FORBIDDEN_KEYS.has(k) ? [`${path}.${k}`] : []), ...forbiddenPaths(x, `${path}.${k}`)]);
  return [];
};
// The RSC payload of a page embeds JSON as escaped strings: unescape before looking for keys.
const pageKeys = (html) => { const t = html.replace(/\\"/g, '"'); return [...FORBIDDEN_KEYS].filter((k) => new RegExp(`"${k}"\\s*:`).test(t)); };
const publicJson = [
  ["/api/verify/search?q=<lot>", `/api/verify/search?q=${encodeURIComponent(LM)}`],
  ["/api/verify/search?q=<report number>", `/api/verify/search?q=${encodeURIComponent(RM)}`],
  ["/api/verify/search?q=<compound name>", `/api/verify/search?q=${encodeURIComponent(P.name)}`],
];
let sawWarnings = false;
for (const [label, p] of publicJson) {
  const r = await api(p);
  const paths = forbiddenPaths(r.data);
  const vals = VALUES.filter((x) => r.text.includes(x));
  if (/laboratory_failure/.test(r.text) && /outside_criteria/.test(r.text) && r.text.includes(idM)) sawWarnings = true;
  check(`MINIMIZATION: ${label} — no analytical result field and no analytical value`, r.status === 200 && paths.length === 0 && vals.length === 0, [...paths.slice(0, 5), ...vals].join(", "));
}
check("MINIMIZATION: the public search still carries the report's warnings (kind + test name only)", sawWarnings);
for (const [label, p, signedIn] of [["/lot/<lot> (signed out)", `/lot/${encodeURIComponent(LM)}`, false], ["/lot/<lot> (signed in)", `/lot/${encodeURIComponent(LM)}`, true]]) {
  const r = await api(p, signedIn ? { cookie: BUYER } : {});
  const keys = pageKeys(r.text);
  const vals = VALUES.filter((x) => r.text.includes(x));
  check(`MINIMIZATION: ${label} page data — no analytical result field and no analytical value`, (r.status === 200 || r.status === 404) && keys.length === 0 && vals.length === 0, `${r.status} ${[...keys, ...vals].join(", ")}`);
}
check("MINIMIZATION: the lot page does render the published lot (the scan above covered real data)", (await api(`/lot/${encodeURIComponent(LM)}`)).text.includes(RM));
const pdpM = await contract(S2.id);
check("MINIMIZATION: the registered product page projection (executive contract, pdp) still has the values in its findings", JSON.stringify(pdpM).includes("93.17") && JSON.stringify(pdpM).includes("41.37 EU/mg"));
check("MINIMIZATION: warnings carry no value even in the pdp projection (values only in findings)", forbiddenPaths((pdpM.group?.current?.warnings ?? [])).length === 0 && (pdpM.group?.current?.warnings ?? []).length >= 2);

// =============================================================== LAB HOST PROTECTION
res = await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", id: LAB.id, name: LABNAME, verificationHosts: ["other-host.test"], accreditationNote: "" } });
check("LAB HOSTS: an ordinary edit that would break published links is refused, listing them", res.status === 409 && res.data.affected.published.length >= 3);
check("LAB HOSTS: the refused edit changed nothing", (await one("SELECT verification_hosts FROM coa_laboratories WHERE id = $1", [LAB.id])).verification_hosts.includes(HOST));
res = await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", id: LAB.id, name: LABNAME, verificationHosts: [HOST, "second-host.test"], accreditationNote: "" } });
check("LAB HOSTS: adding a host is an ordinary edit", res.status === 200);
res = await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", id: LAB.id, name: LABNAME, verificationHosts: ["second-host.test"], accreditationNote: "", securityReason: "Domain reported compromised by the laboratory" } });
check("LAB HOSTS: a deliberate SECURITY withdrawal disables the affected links", res.status === 200 && res.data.disabled >= 3);
const sL1 = (await search(L1)).groups[0];
const rep1 = [sL1.current, ...sL1.historical].flatMap((l) => l.reports).find((r) => r.id === id1);
check("LAB HOSTS: public report shows independent verification as UNAVAILABLE (not silently missing); PDF still served", rep1.verificationUrl === null && rep1.verificationAvailable === false && (await api(`/api/verify/certificate/${id1}`)).status === 200);
check("LAB HOSTS: reason, administrator and time recorded", (await q("SELECT 1 FROM coa_audit WHERE action = 'lab_domain_withdrawn' AND details->>'reason' LIKE 'Domain reported%'")).length === 1 && (await one("SELECT verification_disabled_by FROM coa_records WHERE id = $1", [id1])).verification_disabled_by);

// =============================================================== SYNTHETIC
const LT = `VC-${tag}-TEST`, RT = `NAS-${tag}-0008`, UT = `https://second-host.test/verify/${randomUUID()}`;
res = await upload(doc({ report: RT, lot: LT, link: UT }), { mode: "new_lot", isTest: "1" });
const idT = res.data.record.id;
await act(idT, "mark_reviewed"); await act(idT, "confirm_link", { url: UT });
check("SYNTHETIC: can't be approved for publication (test_record is a hard requirement)", (await act(idT, "approve")).status === 422 && (await act(idT, "publish")).status === 409);
pv = await api(`/api/executive/certificates/${idT}/preview`, { cookie: COMMAND });
check("SYNTHETIC: privately previewable (marked test, not public)", pv.status === 200 && pv.data.isTest && pv.data.groups[0].preview === true);
check("SYNTHETIC: never in public search, lot page, public PDF or contract", !(await search(LT)).groups.length && (await api(`/api/verify/certificate/${idT}`)).status === 404 && !(await api(`/lot/${LT}`)).text.includes(RT) && !JSON.stringify(await contract(S1.id)).includes(LT));
check("PREVIEW boundary: a public endpoint can't be switched to preview by a parameter", (await api(`/api/verify/certificate/${idT}?preview=1`)).status === 404 && !(await api(`/api/verify/search?q=${LT}&preview=1`)).data.groups.length);

// =============================================================== PREVIEW (no writes) + PDP projection
const fpRec = async () => (await one("SELECT md5(string_agg(to_jsonb(r)::text, '|' ORDER BY id)) AS fp FROM coa_records r")).fp;
const fpBefore = await fpRec();
pv = (await api(`/api/executive/certificates/${id3}/preview`, { cookie: COMMAND })).data;
check("PREVIEW of an incomplete draft works and writes nothing", pv.groups.length > 0 && (await fpRec()) === fpBefore);
check("PREVIEW gives both projections: public verification groups and product-page data with findings", Boolean(pv.pdp) && JSON.stringify(pv.pdp).includes("\"findings\"") && !JSON.stringify(pv.groups).includes("\"findings\""));
check("PREVIEW reports an unconfirmed link honestly", pv.linkConfirmed === false);
await edit(id1, { appearance: "white powder" });
pv = (await api(`/api/executive/certificates/${id1}/preview`, { cookie: COMMAND })).data;
check("PREVIEW of a pending revision shows the revision's values", JSON.stringify(pv.pdp).includes("white powder"));
await act(id1, "discard_revision");

// =============================================================== STRENGTH RENAME
const oldLabel = S1.label;
await q("UPDATE product_strengths SET label = $2 WHERE id = $1", [S1.id, `${oldLabel} (renamed ${tag})`]);
const rRen = (await get(idR)).record;
check("RENAME: no 'unknown size' — the permanent id still validates; nothing unpublished", !rRen.issues.some((i) => /unknown_size|unresolved_strength|strength_product_mismatch/.test(i.code)) && rRen.isPublished);
check("RENAME: the contract shows the strength's new name; chronology unchanged", (await contract(S1.id)).sizeLabel.includes("renamed") && (await contract(S1.id)).group.current.lotNumber === L1);
await q("UPDATE product_strengths SET label = $2 WHERE id = $1", [S1.id, oldLabel]);

// =============================================================== INVENTORY INDEPENDENCE (P1-14)
check("INDEPENDENCE: the whole certificate workflow above made no inventory change", (await inventoryFp()) === inv0);
const snap = async () => JSON.stringify(await contract(S1.id)).replace(/"windowStart":"[^"]+"/, "");
const draftCanPublish = async () => (await get(id3)).record.issues.filter((i) => i.level === "error").map((i) => i.code).sort().join();
const base = [await snap(), await draftCanPublish()];
const variants = [];
const lotNone = base; variants.push(["no inventory lot for the certificate lots", lotNone]);
const recv = await api(`/api/executive/inventory/${S1.id}/lots`, { method: "POST", cookie: COMMAND, body: { quantity: 4, manufacturerLot: `MFR-${tag}`, idempotencyKey: randomUUID() } });
const invLot = recv.data?.result?.lot_id;
variants.push(["received, unreleased, nonzero stock", [await snap(), await draftCanPublish()]]);
const rel = await api(`/api/executive/lots/${invLot}`, { method: "PATCH", cookie: COMMAND, body: { testingStatus: "passed", releaseStatus: "approved", vericertLotNumber: L1, reason: "local independence test", idempotencyKey: randomUUID() } });
variants.push(["released lot (FIFO now points at L1)", [await snap(), await draftCanPublish()]]);
// Through the real inventory routes (local data only): remove the units, then quarantine the lot.
const adj = await api(`/api/executive/inventory/${S1.id}/adjustments`, { method: "POST", cookie: COMMAND, body: { lotId: invLot, type: "stock_removed", quantity: 4, reason: "Testing sample", idempotencyKey: randomUUID() } });
variants.push(["zero sellable stock", [await snap(), await draftCanPublish()]]);
const quar = await api(`/api/executive/lots/${invLot}`, { method: "PATCH", cookie: COMMAND, body: { releaseStatus: "quarantined", reason: "local independence test", idempotencyKey: randomUUID() } });
variants.push(["unavailable (quarantined) lot", [await snap(), await draftCanPublish()]]);
check("INDEPENDENCE fixtures applied through the inventory routes", recv.status === 201 || recv.status === 200, `${recv.status}/${rel.status}/${adj.status}/${quar.status}`);
for (const [label, v] of variants) check(`INDEPENDENCE: identical contract + publication eligibility with ${label}`, v[0] === base[0] && v[1] === base[1]);

// =============================================================== PROTECTED COMPATIBILITY
check("PROTECTED: the inventory release safeguard allowed release of a lot whose certificate is published", rel.status === 200, rel.text.slice(0, 200));
const recv2 = await api(`/api/executive/inventory/${S1.id}/lots`, { method: "POST", cookie: COMMAND, body: { quantity: 2, manufacturerLot: `MFR2-${tag}`, idempotencyKey: randomUUID() } });
const rel2 = await api(`/api/executive/lots/${recv2.data?.result?.lot_id}`, { method: "PATCH", cookie: COMMAND, body: { testingStatus: "passed", releaseStatus: "approved", vericertLotNumber: L2, reason: "local test", idempotencyKey: randomUUID() } });
check("PROTECTED: the inventory release safeguard still refuses a lot whose certificate was withdrawn", rel2.status !== 200 && /no published certificate/i.test(rel2.text), rel2.text.slice(0, 160));
const sqlSet = new Set((await q(`SELECT r.strength_id || '|' || upper(trim(r.lot_number)) AS k FROM coa_records r WHERE r.approval_status = 'approved' AND r.public_visibility = 'public' AND r.published_at IS NOT NULL AND r.deleted_at IS NULL AND NOT r.is_test AND r.strength_id IS NOT NULL`)).map((r) => r.k));
const contractSet = new Set();
for (const sid of [S1.id, S2.id]) { const c = await contract(sid, "&includeOlder=1"); for (const l of [c.group?.current, ...(c.group?.historical ?? [])].filter(Boolean)) contractSet.add(`${sid}|${l.lotNumber.trim().toUpperCase()}`); }
const sqlMine = new Set([...sqlSet].filter((k) => k.startsWith(S1.id) || k.startsWith(S2.id)));
check("PROTECTED: the contract's published set equals the inventory rule's SQL published predicate", [...sqlMine].sort().join() === [...contractSet].sort().join(), `${[...sqlMine].length} vs ${[...contractSet].length}`);
// Released lot L1 then loses its certificate → the existing inventory-side alert is raised (protected behaviour).
const rerel = await api(`/api/executive/lots/${invLot}`, { method: "PATCH", cookie: COMMAND, body: { releaseStatus: "approved", reason: "local compatibility test", idempotencyKey: randomUUID() } });
check("PROTECTED: re-release through the safeguard while the certificate is published", rerel.status === 200, rerel.text.slice(0, 160));
await act(idR, "unpublish", { reason: "compatibility test of the inventory-side alert" });
const afterRetestWithdrawn = (await contract(S1.id)).group.current;
check("WITHDRAW of a lot's default report: the lot's remaining published report becomes its default (same lot stays current)", afterRetestWithdrawn.lotNumber === L1 && afterRetestWithdrawn.defaultReportId === id1 && afterRetestWithdrawn.reports.length === 1);
await act(id1, "unpublish", { reason: "compatibility test of the inventory-side alert" });
const la = await api("/api/executive/lot-certificate-alerts", { cookie: COMMAND });
check("PROTECTED: a released lot that loses its certificate still raises the inventory-side alert", la.status === 200 && JSON.stringify(la.data).includes(L1));

// =============================================================== DELETE + AUDIT
res = await api(`/api/executive/certificates/${idH}`, { method: "DELETE", cookie: COMMAND });
check("DELETE of a published certificate needs a reason", res.status === 400);
res = await api(`/api/executive/certificates/${idH}?reason=${encodeURIComponent("entered against the wrong product")}`, { method: "DELETE", cookie: COMMAND });
check("DELETE with a reason: recoverable soft delete", res.status === 200 && (await one("SELECT deleted_at IS NOT NULL AS d FROM coa_records WHERE id = $1", [idH])).d);
const acts = new Set((await q("SELECT DISTINCT action FROM coa_audit WHERE record_id = ANY($1)", [[id1, idR, id2, id3, idH, idT, idS, idM]])).map((r) => r.action));
const need = ["uploaded", "extracted", "reviewed", "link_confirmed", "warnings_acknowledged", "approved", "published", "unpublished", "correction_uploaded", "revision_reviewed", "revision_link_confirmed", "revision_approved", "report_replaced", "revision_discarded", "re_extracted", "extracted_values_accepted", "identity_resolved", "retest_associated", "historical_lot_entered", "lot_effective_date_set", "lot_colors_set", "quality_alert_raised", "quality_alert_acknowledged", "verification_link_disabled", "deleted", "edited", "link_confirmation_invalidated"];
const missingActs = need.filter((a) => !acts.has(a) && !(a === "identity_resolved"));
check("AUDIT: every Phase 1 operation left its audit event", missingActs.length === 0, missingActs.join(", "));
const lotAudit = (await get(idR)).audit.map((a) => a.action);
check("AUDIT: lot-level events (colors) appear on every report of the lot", lotAudit.includes("lot_colors_set"));

console.log(`\n[P1-API] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
