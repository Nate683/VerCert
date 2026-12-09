// LOCAL ONLY — Certificates Phase 1, final corrections (assignment Section 3): can an ORDINARY EDIT revision change
// published laboratory documentation without the safeguards a corrected report needs? Runs against the production build
// on http://localhost:3300 with the local test Postgres (snap_p1). Never production. Synthetic PDFs, disposable
// laboratories and lots.
//
// For every material change (PDF association, laboratory, report number, verification URL, dates, findings and
// statuses) on a PUBLISHED report it asserts:
//   - the published record (the coa_records row the public reads) is untouched and stays public while the change waits;
//   - the change cannot be published without renewed review, the applicable link confirmation, acknowledgment AND an
//     explicit approval — every step except approval is performed first, then publication is attempted;
//   - approval alone publishes nothing; explicit publication then applies it.
// Then: a change after approval withdraws the approval and the review (no stale approval); the server ignores any
// client-chosen revision type; and a product / strength / lot association change is refused through an ordinary edit
// (explicit, audited withdrawal or identity resolution instead), rather than silently unpublishing the documentation.
import { randomUUID } from "crypto";
import pg from "pg";
import { syntheticPdf } from "./pdf-fixture.mjs";

const BASE = "http://localhost:3300";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 5 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; failures.push(name); } console.log(`${ok ? "PASS" : "FAIL"}  [MAT-EDIT] ${name}${detail ? `  — ${String(detail).slice(0, 300)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(payload) { const s = `${payload}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COMMAND = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, cookie, form } = {}) {
  const res = await fetch(BASE + p, { method, redirect: "manual", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const act = (id, action, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { action, ...extra } });
const edit = (id, fields, extra = {}) => api(`/api/executive/certificates/${id}`, { method: "PATCH", cookie: COMMAND, body: { fields, ...extra } });
const get = async (id) => (await api(`/api/executive/certificates/${id}`, { cookie: COMMAND })).data.record;
const upload = async (pdf, fields = {}) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "c.pdf"); for (const [k, v] of Object.entries(fields)) f.set(k, v); return api("/api/executive/certificates", { method: "POST", cookie: COMMAND, form: f }); };
const correct = async (id, pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "corrected.pdf"); return api(`/api/executive/certificates/${id}`, { method: "POST", cookie: COMMAND, form: f }); };
const errs = (r) => r.issues.filter((i) => i.level === "error").map((i) => i.code);
// The published record as stored: what every public path reads.
const ROW = "SELECT file_id, laboratory_id, lab_report_id, verification_url, tested_on, issued_on, purity_result, quantity_result, appearance, test_results, lot_number, strength_id, product_slug, approval_status, approved_at, approved_by, public_visibility, published_at, link_confirmed_laboratory_id FROM coa_records WHERE id = $1";
const row = (id) => one(ROW, [id]);
const isPublicRow = (r) => r.approval_status === "approved" && r.public_visibility === "public" && Boolean(r.published_at);
const pendingRev = (id) => one("SELECT id, kind, approved_at, approved_by, patch FROM coa_revisions WHERE record_id = $1 AND status = 'pending'", [id]);

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 6).toUpperCase();
const P = await one(`SELECT p.slug, p.name FROM products p WHERE p.slug <> 'bac-water' AND p.name ~ '^[A-Za-z0-9 -]+$' AND (SELECT count(*) FROM product_strengths s WHERE s.product_slug = p.slug AND s.active) >= 2 ORDER BY p.slug LIMIT 1`);
const [S1, S2] = await q("SELECT id, label FROM product_strengths WHERE product_slug = $1 AND active ORDER BY position LIMIT 2", [P.slug]);
console.log(`fixtures: ${P.name} — ${S1.label}, ${S2.label}; tag ${tag}`);
const HOST = `verify.mat-${tag.toLowerCase()}.test`;
const LABNAME = `Eastgate Analytical ${tag}`;
const url = (n) => `https://${HOST}/verify/${randomUUID()}-${n}`;
const doc = ({ report, lot, label = S1.label, tested = "2026-10-03", issued = "2026-10-06", purity = "99.62%", quantity = "10.84 mg", tests = ["Sterility | USP <71> | Sterile | No growth | Pass"], link, extra = [] }) => syntheticPdf([
  LABNAME, "ISO/IEC 17025 Accredited - A2LA Certificate #4021.07.02", "CERTIFICATE OF ANALYSIS",
  `Report Number: ${report}`, `Sample Name: ${P.name}`, `Label Claim: ${label}`, "Manufacturer Lot: MFG-88120", `Client Lot #: ${lot}`,
  `Date of Analysis: ${tested}`, `Date Reported: ${issued}`, "Purity Specification: NLT 98.0%", `Purity (HPLC): ${purity}`, `Peptide Content: ${quantity}`,
  "Test | Method | Specification | Result | Status", ...tests, ...(link ? [`Verify at: ${link}`] : []), ...extra,
], `${report}-${randomUUID().slice(0, 8)}`);

const lab1 = (await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", name: LABNAME, verificationHosts: [HOST], accreditationNote: "" } })).data.lab;
const lab2 = (await api("/api/executive/certificates/settings", { method: "POST", cookie: COMMAND, body: { kind: "lab", name: `Southgate Analytical ${tag}`, verificationHosts: [HOST], accreditationNote: "" } })).data.lab;
check("fixtures: two laboratories approved for the same host", Boolean(lab1?.id && lab2?.id && lab1.id !== lab2.id));

// A fully published report (upload → review → confirm → acknowledge → approve → publish), each on its own lot.
let seq = 0;
async function published(label = S1.label) {
  seq++;
  const lot = `VC-${tag}-M${seq}`, report = `NAS-${tag}-${String(seq).padStart(4, "0")}`, link = url(seq);
  const up = await upload(doc({ report, lot, label, link }), { mode: "new_lot" });
  const id = up.data.record.id;
  await act(id, "mark_reviewed");
  await act(id, "confirm_link", { url: link });
  if ((await get(id)).unacknowledged.length) await act(id, "acknowledge_warnings", { reason: "fixture" });
  await act(id, "approve");
  const res = await act(id, "publish");
  if (res.status !== 200) throw new Error(`fixture publish failed: ${res.text.slice(0, 300)}`);
  return { id, lot, report, link };
}

// Every step EXCEPT approval, as far as the server allows; returns the pending revision view after them.
async function everythingButApproval(id) {
  let rec = await get(id);
  if (!rec.pendingRevision) return rec;
  await act(id, "review_revision");
  rec = await get(id);
  if (!rec.pendingRevision.linkConfirmed) {
    const m = { ...rec, ...(rec.pendingRevision.patch ?? {}) };
    await act(id, "confirm_revision_link", { url: m.verificationUrl });
  }
  rec = await get(id);
  if (rec.pendingRevision.unacknowledged.length) await act(id, "acknowledge_warnings", { reason: "acknowledged for the test" });
  return get(id);
}

// ================================================================== MATERIAL CHANGES THROUGH AN ORDINARY EDIT
const CASES = [
  { name: "laboratory report number", fields: () => ({ labReportId: `NAS-${tag}-EDITED` }), col: "lab_report_id", reconfirm: true },
  { name: "independent verification URL", fields: () => ({ verificationUrl: url("edited") }), col: "verification_url", reconfirm: true },
  { name: "laboratory identity (shared host)", fields: () => ({ laboratoryId: lab2.id }), col: "laboratory_id", reconfirm: true },
  { name: "testing and issuance dates", fields: () => ({ testedOn: "2026-09-01", issuedOn: "2026-09-04" }), col: "tested_on" },
  { name: "analytical findings (purity, quantity, appearance)", fields: () => ({ purityResult: "97.10%", quantityResult: "9.02 mg", appearance: "Yellow powder" }), col: "purity_result" },
  { name: "reported test statuses", fields: (r) => ({ testResults: r.testResults.map((t) => ({ ...t, status: "failed", reportedStatus: "Fail" })) }), col: "test_results" },
];
for (const c of CASES) {
  const f = await published();
  const before = await row(f.id);
  const rec0 = await get(f.id);
  const res = await edit(f.id, c.fields(rec0));
  const afterEdit = await row(f.id);
  check(`${c.name}: the edit is accepted as a pending change (200)`, res.status === 200, res.text.slice(0, 200));
  check(`${c.name}: the published record is untouched and stays public while the change waits`, isPublicRow(afterEdit) && JSON.stringify(afterEdit) === JSON.stringify(before), `public=${isPublicRow(afterEdit)} ${c.col}: ${JSON.stringify(before[c.col])} → ${JSON.stringify(afterEdit[c.col])}`);
  const rev = await pendingRev(f.id);
  check(`${c.name}: a pending revision holds the change, with no approval`, Boolean(rev) && !rev.approved_at, JSON.stringify(rev ?? null).slice(0, 160));
  if (!rev) continue;
  let r = await get(f.id);
  check(`${c.name}: renewed review is required (not_reviewed)`, errs({ issues: r.pendingRevision.issues }).includes("not_reviewed"));
  if (c.reconfirm) check(`${c.name}: renewed laboratory-link confirmation is required (link_not_confirmed)`, errs({ issues: r.pendingRevision.issues }).includes("link_not_confirmed"));
  // The bypass attempt: review, confirm and acknowledge — but never approve — then publish.
  r = await everythingButApproval(f.id);
  const errsLeft = errs({ issues: r.pendingRevision.issues });
  check(`${c.name}: review, confirmation and acknowledgment all completed for the attempt`, errsLeft.length === 0 && r.pendingRevision.unacknowledged.length === 0, errsLeft.join());
  const bypass = await act(f.id, "publish_revision");
  const afterBypass = await row(f.id);
  check(`${c.name}: BYPASS — publishing without explicit approval is refused by the server`, bypass.status === 409 && JSON.stringify(afterBypass) === JSON.stringify(before), `status ${bypass.status}; ${c.col}: ${JSON.stringify(before[c.col])} → ${JSON.stringify(afterBypass[c.col])}`);
  if (bypass.status === 200) continue; // the bypass worked: nothing further to test on this record
  const ap = await act(f.id, "approve_revision");
  check(`${c.name}: explicit approval is available once review, confirmation and acknowledgment are done`, ap.status === 200, ap.text.slice(0, 200));
  const afterApprove = await row(f.id);
  check(`${c.name}: approval publishes nothing — the published record is still the old one`, JSON.stringify(afterApprove) === JSON.stringify(before));
  const pub = await act(f.id, "publish_revision");
  const afterPub = await row(f.id);
  check(`${c.name}: explicit publication then applies the change, still public`, pub.status === 200 && isPublicRow(afterPub) && JSON.stringify(afterPub[c.col]) !== JSON.stringify(before[c.col]), pub.text.slice(0, 200));
  const aud = await one("SELECT details FROM coa_audit WHERE record_id = $1 AND action IN ('revision_published', 'report_replaced') ORDER BY at DESC LIMIT 1", [f.id]);
  check(`${c.name}: the publication is audited with who approved it`, Boolean(aud?.details?.approvedBy && aud.details.approvedAt), JSON.stringify(aud?.details ?? null).slice(0, 200));
  if (c.col === "laboratory_id") check(`${c.name}: the published confirmation is bound to the new laboratory`, afterPub.link_confirmed_laboratory_id === lab2.id);
}

// ================================================================== ORIGINAL PDF ASSOCIATION THROUGH AN ORDINARY EDIT
{
  const f = await published();
  const other = await published();
  const before = await row(f.id);
  const otherFile = await one("SELECT f.id, f.sha256 FROM coa_files f JOIN coa_records r ON r.file_id = f.id WHERE r.id = $1", [other.id]);
  const res = await edit(f.id, { fileId: otherFile.id, fileSha: otherFile.sha256, file_id: otherFile.id, fileName: "swap.pdf" });
  check("PDF association: an ordinary edit can't change the PDF (fields ignored, nothing pending, published record untouched)", res.status === 200 && !(await pendingRev(f.id)) && JSON.stringify(await row(f.id)) === JSON.stringify(before), res.text.slice(0, 200));
  // The only way to a new PDF is a corrected report — which needs its own approval.
  const c = await correct(f.id, doc({ report: f.report, lot: f.lot, link: f.link, extra: ["Corrected page 2"] }));
  check("PDF association: a new PDF goes only into a pending corrected report", c.status === 200 && (await pendingRev(f.id))?.kind === "correction");
  await everythingButApproval(f.id);
  check("PDF association: the corrected PDF can't be published without explicit approval", (await act(f.id, "publish_revision")).status === 409 && (await row(f.id)).file_id === before.file_id);
}

// ================================================================== CLIENT-CHOSEN REVISION TYPE IS IGNORED
{
  const f = await published();
  await edit(f.id, { labReportId: `NAS-${tag}-KIND` }, { kind: "edit", approved: true, skipApproval: true, revisionKind: "nonmaterial" });
  await everythingButApproval(f.id);
  check("server enforcement: extra client flags (kind / approved / skipApproval) change nothing — publication still needs approval", (await act(f.id, "publish_revision")).status === 409 && (await row(f.id)).lab_report_id === f.report);
}

// ================================================================== NO STALE APPROVAL
{
  const f = await published();
  await edit(f.id, { purityResult: "98.40%" });
  await everythingButApproval(f.id);
  const ap = await act(f.id, "approve_revision");
  check("stale approval: the first version of the change is approved", ap.status === 200 && Boolean((await pendingRev(f.id))?.approved_at), ap.text.slice(0, 200));
  await edit(f.id, { purityResult: "91.00%" }); // materially different after approval
  const rev = await pendingRev(f.id);
  const r = await get(f.id);
  check("stale approval: a material change after approval withdraws the approval", rev && !rev.approved_at && !rev.approved_by);
  check("stale approval: … and the review (needs review again)", r.pendingRevision.reviewStatus === "needs_review" && errs({ issues: r.pendingRevision.issues }).includes("not_reviewed"));
  // Refused with 422 here (the revision is unreviewed again — hard errors are checked before the approval).
  const stale = await act(f.id, "publish_revision");
  check("stale approval: the old approval can't publish the different version (refused; published value unchanged)", [409, 422].includes(stale.status) && (await row(f.id)).purity_result === "99.62%", `${stale.status} ${stale.text.slice(0, 120)}`);
  // A renewed laboratory-link confirmation after approval also needs a new approval.
  await everythingButApproval(f.id);
  await act(f.id, "approve_revision");
  await act(f.id, "confirm_revision_link", { url: f.link });
  check("stale approval: re-confirming the link after approval withdraws the approval", !(await pendingRev(f.id)).approved_at && (await act(f.id, "publish_revision")).status === 409);
  // A re-extraction after approval too.
  await act(f.id, "approve_revision");
  await act(f.id, "reextract");
  check("stale approval: a re-extraction after approval withdraws the approval", !(await pendingRev(f.id)).approved_at);
  await act(f.id, "discard_revision", { reason: "test" });
  check("stale approval: discarding leaves the published version as it was", (await row(f.id)).purity_result === "99.62%" && isPublicRow(await row(f.id)));
}

// ================================================================== IDENTITY ASSOCIATION: EXPLICIT WORKFLOW, NOT A SILENT UNPUBLISH
for (const [name, fields] of [["lot", () => ({ lotNumber: `VC-${tag}-MOVED` })], ["strength", () => ({ strengthId: S2.id, sizeLabel: S2.label })]]) {
  const f = await published();
  const before = await row(f.id);
  const res = await edit(f.id, fields());
  const after = await row(f.id);
  check(`identity (${name}): an ordinary edit can't move published documentation (refused, 409)`, res.status === 409, `${res.status} ${res.text.slice(0, 200)}`);
  check(`identity (${name}): the published record stays public and untouched`, isPublicRow(after) && JSON.stringify(after) === JSON.stringify(before), `public=${isPublicRow(after)}`);
  check(`identity (${name}): the refusal names the explicit workflows (withdrawal / identity resolution)`, /withdraw/i.test(res.data?.error ?? "") && /identity/i.test(res.data?.error ?? ""), res.data?.error);
  check(`identity (${name}): nothing pending and no edit recorded`, !(await pendingRev(f.id)) && !(await one("SELECT 1 AS x FROM coa_audit WHERE record_id = $1 AND action = 'edited'", [f.id])));
  if (name === "lot") {
    // The explicit route: a withdrawal with a reason (audited), then the association can be corrected as a draft.
    check("identity (lot): withdrawal needs a reason", (await act(f.id, "unpublish")).status === 400);
    const w = await act(f.id, "unpublish", { reason: "documentation attached to the wrong lot" });
    const aud = await one("SELECT details FROM coa_audit WHERE record_id = $1 AND action = 'unpublished' ORDER BY at DESC LIMIT 1", [f.id]);
    check("identity (lot): explicit withdrawal is audited with its reason", w.status === 200 && aud?.details?.reason === "documentation attached to the wrong lot");
    const e2 = await edit(f.id, fields());
    const r2 = await row(f.id);
    check("identity (lot): after withdrawal the association is corrected as a draft — approval withdrawn, review needed again", e2.status === 200 && r2.lot_number === `VC-${tag}-MOVED` && r2.approval_status === "pending" && !isPublicRow(r2) && (await get(f.id)).reviewStatus === "needs_review");
  }
}

console.log(`\n[MAT-EDIT] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`FAILED: ${failures.join(" | ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
