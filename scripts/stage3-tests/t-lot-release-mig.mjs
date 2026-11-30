// LOCAL ONLY (127.0.0.1:5491 test Postgres). Phase 5 migration (scripts/lot-release-certificate.mjs): the dry run
// writes nothing; apply changes only the function + new table; the tightened gate refuses what it must and allows what
// it must; an already-released lot is untouched; rollback restores the previous function; re-apply is clean.
import pg from "pg";
import { randomUUID } from "crypto";
// Run from the local test environment folder (where pg is installed), like the other suites; the migration is the
// repository's own script.
const { run } = await import("file:///C:/Users/NateR/OneDrive/Desktop/VeriCert/scripts/lot-release-certificate.mjs");

const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
// A neon-shaped adapter over pg for run(): statements execute only when awaited, or inside .transaction([...]).
const lazy = (text, values) => ({ __stmt: { text, values }, then(res, rej) { return q(text, values).then(res, rej); } });
const sql = (strings, ...vals) => lazy(strings.reduce((a, s, i) => a + s + (i < vals.length ? `$${i + 1}` : ""), ""), vals);
sql.query = (text, values = []) => lazy(text, values);
sql.transaction = async (stmts) => {
  const c = await pool.connect();
  try { await c.query("BEGIN"); for (const s of stmts) await c.query(s.__stmt.text, s.__stmt.values); await c.query("COMMIT"); }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
};
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [LOT-MIG] ${n}${d ? `  — ${d}` : ""}`); };
const quiet = () => {};
const tag = randomUUID().slice(0, 6).toUpperCase();
const [S, S2] = await q("SELECT id, sku FROM product_strengths WHERE active AND price_usd IS NOT NULL ORDER BY sku LIMIT 2");
const receive = async (strength, vc) => (await q("SELECT vc_lot_receive($1, 3, $2, $3, NULL, NULL, NULL, NULL, 'local-test', $4) AS r", [strength.id, `MFR-${tag}`, vc, randomUUID()]))[0].r.lot_id;
const update = (lot, release, testing, vc = null, reason = null) =>
  q("SELECT vc_lot_update($1, $2, $3, NULL, $4, NULL, NULL, NULL, $5, 'local-test', $6) AS r", [lot, release, testing, vc, reason, randomUUID()]).then((r) => ({ ok: true, r: r[0].r }), (e) => ({ ok: false, msg: e.message }));
const lotRow = async (id) => (await q("SELECT release_status, testing_status, vc_lot_eligible(release_status, testing_status, expires_on) AS eligible FROM inventory_lots WHERE id = $1", [id]))[0];
async function publish(strength, lot, extra = {}) {
  const id = randomUUID();
  const st = { approval: "approved", visibility: "public", published: true, deleted: false, test: false, ...extra };
  await q(`INSERT INTO coa_records (id, lot_number, strength_id, product_slug, size_label, approval_status, public_visibility, published_at, deleted_at, is_test, created_at, created_by, updated_at, updated_by)
           SELECT $1, $2, s.id, s.product_slug, s.label, $3, $4, $5, $6, $7, now()::text, 'local-test', now()::text, 'local-test' FROM product_strengths s WHERE s.id = $8`,
    [id, lot, st.approval, st.visibility, st.published ? new Date().toISOString() : null, st.deleted ? new Date().toISOString() : null, st.test, strength.id]);
  return id;
}

// --- dry run ---
const dry = await run(sql, { log: quiet });
check("dry run: live function is the expected original; nothing applied", dry.before.fnState === "original" && dry.applied === false && !dry.before.table);
check("dry run: wrote nothing", JSON.stringify((await run(sql, { log: quiet })).before.fp) === JSON.stringify(dry.before.fp));

// Before the migration (old gate): a lot released WITHOUT a certificate — must stay released afterwards.
const legacyLot = await receive(S, `VC-LEG-${tag}`);
const pre = await update(legacyLot, "approved", "passed");
check("old gate (before): a received lot could be released without a certificate", pre.ok && (await lotRow(legacyLot)).release_status === "approved", pre.msg);

// --- apply ---
const ap = await run(sql, { apply: true, log: quiet });
check("apply: checks passed (function updated, table created empty, all data fingerprints unchanged)", ap.applied && ap.problems.length === 0, ap.problems?.join("; "));
check("apply: the previously released lot is untouched — still approved and eligible", (await lotRow(legacyLot)).release_status === "approved" && (await lotRow(legacyLot)).eligible === true);

// --- the tightened gate ---
const recon = (await q("SELECT id FROM inventory_lots WHERE kind = 'reconciliation' LIMIT 1"))[0];
if (recon) {
  const r = await update(recon.id, "approved", "passed", `VC-RC-${tag}`, "a written justification here");
  check("reconciliation lot: can never be released, message says why", !r.ok && /reconciliation lot/.test(r.msg) && (await lotRow(recon.id)).release_status !== "approved", r.msg);
} else check("reconciliation lot exists locally to test", false);
const noVc = await receive(S, null);
const rNoVc = await update(noVc, "approved", "passed");
check("no VeriCert lot number: the existing D4 message still comes first", !rNoVc.ok && /without a VeriCert lot number/.test(rNoVc.msg), rNoVc.msg);
const lotA = await receive(S, `VC-A-${tag}`);
const rA = await update(lotA, "approved", "passed");
check("no published certificate: refused, naming the VeriCert lot and SKU", !rA.ok && rA.msg.includes(`VC-A-${tag}`) && rA.msg.includes(S.sku) && /no published certificate/.test(rA.msg), rA.msg);
check("refused lot stays unreleased and not eligible for FIFO", (await lotRow(lotA)).release_status !== "approved" && (await lotRow(lotA)).eligible === false);
for (const [label, extra] of [["draft (pending, hidden)", { approval: "pending", visibility: "hidden", published: false }], ["rejected", { approval: "rejected", visibility: "hidden", published: false }],
  ["approved but unpublished", { visibility: "hidden", published: false }], ["deleted", { deleted: true }], ["test data", { test: true }]]) {
  const id = await publish(S, `VC-A-${tag}`, extra);
  const r = await update(lotA, "approved", "passed");
  check(`a ${label} certificate does not count`, !r.ok, r.msg);
  await q("DELETE FROM coa_records WHERE id = $1", [id]);
}
const wrong = await publish(S2, `VC-A-${tag}`);
const rWrong = await update(lotA, "approved", "passed");
check("a published certificate for the same lot number but a DIFFERENT strength does not count", !rWrong.ok, rWrong.msg);
await q("DELETE FROM coa_records WHERE id = $1", [wrong]);
const good = await publish(S, `vc-a-${tag}`.toLowerCase());
const rGood = await update(lotA, "approved", "passed");
check("published certificate for this strength + lot (case-insensitive lot match): released", rGood.ok && (await lotRow(lotA)).release_status === "approved" && (await lotRow(lotA)).eligible === true, rGood.msg);
const lotB = await receive(S, null);
const goodB = await publish(S, `VC-B-${tag}`);
const rB = await update(lotB, "approved", "passed", `VC-B-${tag}`);
check("VeriCert lot number entered in the same save as the release: certificate checked against it", rB.ok, rB.msg);
const lotC = await receive(S, `VC-C-${tag}`);
const goodC = await publish(S, `VC-C-${tag}`);
const rC = await update(lotC, "approved", "untested");
check("existing justification rule still applies on top (untested lot, no reason → refused)", !rC.ok && /justification/.test(rC.msg), rC.msg);
const rC2 = await update(lotC, "approved", "untested", null, "justified by owner for test");
check("…and with a justification it is released (certificate present)", rC2.ok, rC2.msg);
const rUn = await update(lotA, "quarantined", null, null, "quarantine test");
check("taking a released lot out of release still works (no new restriction)", rUn.ok && (await lotRow(lotA)).release_status === "quarantined", rUn.msg);
await q("DELETE FROM coa_records WHERE id = $1", [good]);
const rLegacyEdit = await update(legacyLot, null, null, null, null);
check("an already-released lot without a certificate is not blocked by unrelated saves", rLegacyEdit.ok, rLegacyEdit.msg);
check("the alert table accepts only a complete acknowledgment (note ≥ 3 chars)",
  await q("INSERT INTO lot_certificate_alerts (id, lot_id, strength_id, lot_code, reason, created_at, created_by, acknowledged_at, acknowledged_by, acknowledgment_note) SELECT $1, id, strength_id, lot_code, 'x', now()::text, 't', now()::text, 't', 'no' FROM inventory_lots WHERE id = $2", [randomUUID(), legacyLot]).then(() => false, () => true));
await q("DELETE FROM coa_records WHERE id = ANY($1)", [[goodB, goodC]]);

// --- rollback, then re-apply ---
const rb = await run(sql, { rollback: true, log: quiet });
check("rollback: previous function restored, empty alert table dropped", rb.applied && rb.after.fnState === "original" && !rb.after.table);
const re = await run(sql, { apply: true, log: quiet });
check("re-apply after rollback: clean", re.applied && re.problems.length === 0 && re.after.fnState === "updated");
const again = await run(sql, { apply: true, log: quiet });
check("apply again (idempotent): checks still pass", again.problems.length === 0);

await pool.end();
console.log(`\n[LOT-MIG] ${pass} passed, ${fail} failed (${pass + fail} checks)${failures.length ? `\nFAILED: ${failures.join(" | ")}` : ""}`);
process.exit(fail ? 1 : 0);
