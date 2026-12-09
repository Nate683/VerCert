// LOCAL ONLY (127.0.0.1:5491 disposable test Postgres). Certificates Phase 1 migration (scripts/coa-phase1.mjs):
// preconditions, dry run writes nothing, a failing statement leaves nothing behind (one transaction), apply adds only the
// new certificate columns and keeps every existing value, exact-only backfill (agreeing lots linked, conflicting lots
// flagged, never guessed), idempotent re-run, rollback refused while Phase 1 data exists, clean rollback otherwise,
// re-apply. Inventory, orders, vc_lot_update and lot_certificate_alerts are fingerprinted untouched throughout.
// Run from the test environment on a fresh snap_cc2 (cc2 = everything production has today).
import pg from "pg";
import { randomUUID } from "crypto";
const { run, RECORD_COLUMNS, LOT_COLUMNS, REVISION_COLUMNS } = await import("file:///C:/Users/NateR/OneDrive/Desktop/VeriCert/scripts/coa-phase1.mjs");

const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const lazy = (text, values) => ({ __stmt: { text, values }, then(res, rej) { return q(text, values).then(res, rej); } });
const sql = (strings, ...vals) => lazy(strings.reduce((a, s, i) => a + s + (i < vals.length ? `$${i + 1}` : ""), ""), vals);
sql.query = (text, values = []) => lazy(text, values);
sql.transaction = async (stmts) => {
  const c = await pool.connect();
  try { await c.query("BEGIN"); for (const s of stmts) await c.query(s.__stmt.text, s.__stmt.values); await c.query("COMMIT"); }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
};
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  [P1-MIG] ${n}${d ? `  — ${d}` : ""}`); };
const quiet = () => {};
const colsOf = async (t) => (await q("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [t])).map((r) => r.column_name);
const hasAll = async () => {
  const rc = await colsOf("coa_records"), lc = await colsOf("coa_lots"), vc = await colsOf("coa_revisions");
  return RECORD_COLUMNS.every(([c]) => rc.includes(c)) && LOT_COLUMNS.every(([c]) => lc.includes(c)) && REVISION_COLUMNS.every(([c]) => vc.includes(c));
};
const hasNone = async () => {
  const rc = await colsOf("coa_records"), lc = await colsOf("coa_lots"), vc = await colsOf("coa_revisions");
  return RECORD_COLUMNS.every(([c]) => !rc.includes(c)) && LOT_COLUMNS.every(([c]) => !lc.includes(c)) && REVISION_COLUMNS.every(([c]) => !vc.includes(c));
};

// --- Legacy fixture data (disposable): three lots — one whose records agree on a strength, one whose records DISAGREE
// (a genuine legacy conflict), one with no permanent strength. Plus a published, link-confirmed record.
const tag = randomUUID().slice(0, 6).toUpperCase();
const [A, B] = await q("SELECT id, product_slug, label FROM product_strengths WHERE active ORDER BY sku LIMIT 2");
const file = randomUUID();
await q("INSERT INTO coa_files (id, sha256, file_name, content_type, size_bytes, page_count, data_base64, text_layer, uploaded_by, uploaded_at) VALUES ($1, $2, 'x.pdf', 'application/pdf', 4, 1, 'JVBERg==', NULL, 'local-test', now()::text)", [file, `sha-${tag}`]);
const rec = async (lot, strength, extra = {}) => {
  const id = randomUUID();
  await q(`INSERT INTO coa_records (id, lot_number, strength_id, product_slug, size_label, lab_report_id, approval_status, public_visibility, published_at, link_confirmed_url, link_confirmed_at, link_confirmed_report_id, verification_url, file_id, created_at, created_by, updated_at, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $10, $13, now()::text, 'local-test', now()::text, 'local-test')`,
    [id, lot, strength?.id ?? null, strength?.product_slug ?? null, strength?.label ?? null, `R-${randomUUID().slice(0, 6)}`,
      extra.published ? "approved" : "pending", extra.published ? "public" : "hidden", extra.published ? new Date().toISOString() : null,
      extra.published ? "https://verify.example.test/verify/x" : null, extra.published ? new Date().toISOString() : null, extra.published ? "R" : null, extra.file ?? null]);
  return id;
};
const lotRow = (n) => q("INSERT INTO coa_lots (id, lot_key, lot_number, product_slug, size_label, first_uploaded_at, chronology_source, needs_review, created_at) VALUES ($1, upper($2), $2, NULL, NULL, now()::text, 'upload', FALSE, now()::text)", [randomUUID(), n]);
const AGREE = `AGR-${tag}`, CONFLICT = `CNF-${tag}`, NONE = `NON-${tag}`;
const publishedId = await rec(AGREE, A, { published: true, file }); await rec(AGREE, A); await lotRow(AGREE);
// A correction already pending before the migration (it must keep every value and gain NO approval).
const revId = randomUUID();
await q("INSERT INTO coa_revisions (id, record_id, kind, file_id, patch, status, created_at, created_by) VALUES ($1, $2, 'correction', NULL, '{\"labReportId\":\"R-CORR\"}'::jsonb, 'pending', now()::text, 'local-test')", [revId, publishedId]);
const revBefore = await q("SELECT md5(to_jsonb(v)::text) AS fp FROM coa_revisions v WHERE id = $1", [revId]);
await rec(CONFLICT, A); await rec(CONFLICT, B); await lotRow(CONFLICT);
await rec(NONE, null); await lotRow(NONE);
const recordsBefore = await q("SELECT md5(string_agg(to_jsonb(r)::text, '|' ORDER BY id)) AS fp FROM coa_records r");

// --- Preconditions: missing strength_id column → STOP, nothing changed. (Simulated by passing a fake sql that reports
// the column absent would be invasive; instead check the real precondition text path on a temporary rename.)
await q("ALTER TABLE coa_records RENAME COLUMN strength_id TO strength_id_tmp");
const pre = await run(sql, { log: quiet });
await q("ALTER TABLE coa_records RENAME COLUMN strength_id_tmp TO strength_id");
check("precondition: without coa_records.strength_id the migration stops and changes nothing", pre.applied === false && pre.problems?.includes("preconditions") && (await hasNone()));

// --- Dry run ---
const dry = await run(sql, { log: quiet });
check("dry run writes nothing (no new column)", dry.applied === false && (await hasNone()));
check("dry run plans exactly: agreeing lot linked, conflicting lot flagged, no-strength lot left NULL", (() => {
  const by = (n) => dry.before.lots.find((l) => l.lot_number === n);
  const s = (n) => JSON.parse(JSON.stringify(by(n).strengths));
  return s(AGREE).length === 1 && s(CONFLICT).length === 2 && s(NONE).length === 0;
})());

// --- Failure in the middle: the whole transaction rolls back ---
let threw = false;
try { await run(sql, { apply: true, log: quiet, failAfterStatements: 5 }); } catch { threw = true; }
check("a failing statement mid-migration leaves NOTHING behind (one transaction)", threw && (await hasNone()));

// --- Apply ---
const out = await run(sql, { apply: true, log: quiet });
check("apply: checks passed (no fingerprint changed)", out.applied && out.problems.length === 0, out.problems.join("; "));
check("apply: every new column exists", await hasAll());
const lots = Object.fromEntries((await q("SELECT lot_number, strength_id, needs_review, review_note FROM coa_lots WHERE lot_number = ANY($1)", [[AGREE, CONFLICT, NONE]])).map((r) => [r.lot_number, r]));
check("backfill: the lot whose records agree is linked to that strength", lots[AGREE].strength_id === A.id);
check("backfill: the conflicting lot is NOT linked and is flagged for review", lots[CONFLICT].strength_id === null && lots[CONFLICT].needs_review === true && /^\[coa-phase1\]/.test(lots[CONFLICT].review_note));
check("backfill: a lot without a permanent strength stays NULL, unflagged", lots[NONE].strength_id === null && lots[NONE].needs_review === false);
const recAfter = await q(`SELECT md5(string_agg((to_jsonb(r) ${RECORD_COLUMNS.map(([c]) => `- '${c}'`).join(" ")})::text, '|' ORDER BY id)) AS fp FROM coa_records r`);
check("every pre-existing record value is unchanged (incl. the published, link-confirmed one)", recAfter[0].fp === recordsBefore[0].fp);
const newVals = await q(`SELECT count(*)::int AS n FROM coa_records WHERE ${RECORD_COLUMNS.map(([c]) => `${c} IS NOT NULL`).join(" OR ")}`);
check("no record value invented: every new record column is NULL (no confirmation bound retroactively)", newVals[0].n === 0);
const colorVals = await q("SELECT count(*)::int AS n FROM coa_lots WHERE cap_color IS NOT NULL OR crimp_color IS NOT NULL OR effective_ordering_at IS NOT NULL");
check("no color or effective date invented", colorVals[0].n === 0);
const revAfter = await q(`SELECT md5((to_jsonb(v) ${REVISION_COLUMNS.map(([c]) => `- '${c}'`).join(" ")})::text) AS fp, approved_at, approved_by FROM coa_revisions v WHERE id = $1`, [revId]);
check("a correction pending before the migration keeps every value and gains NO approval (it must be approved like any other)", revAfter[0].fp === revBefore[0].fp && revAfter[0].approved_at === null && revAfter[0].approved_by === null);
check("protected inventory objects untouched (inventory lots, lot alerts, orders, vc_lot_update)", ["inventoryLots", "lotCertAlerts", "orders", "vcLotUpdate"].every((k) => out.before.fp[k] === out.after.fp[k]));

// --- Constraints ---
const bad = await q("UPDATE coa_lots SET cap_color = 'Red', cap_swatch = 'red' WHERE lot_number = $1", [AGREE]).then(() => "accepted", (e) => e.message);
check("constraint: a swatch must be #rrggbb", /check constraint/.test(bad), bad);
const half = await q("UPDATE coa_lots SET cap_color = 'Red' WHERE lot_number = $1", [AGREE]).then(() => "accepted", (e) => e.message);
check("constraint: a color name needs its swatch", /check constraint/.test(half), half);
const kind = await q("UPDATE coa_records SET entry_kind = 'replacement' WHERE lot_number = $1", [AGREE]).then(() => "accepted", (e) => e.message);
check("constraint: entry_kind is one of new_lot / historical_lot / retest", /check constraint/.test(kind), kind);

// --- Idempotent ---
const again = await run(sql, { apply: true, log: quiet });
check("re-running apply is a no-op (checks pass, nothing changes)", again.applied && again.problems.length === 0);

// --- Rollback refused while Phase 1 data exists ---
await q("UPDATE coa_lots SET cap_color = 'Red', cap_swatch = '#c62828' WHERE lot_number = $1", [AGREE]);
const refused = await run(sql, { rollback: true, log: quiet });
check("rollback REFUSES while Phase 1 data is recorded (cap color), and keeps it", refused.applied === false && (await hasAll()) && (await q("SELECT cap_color FROM coa_lots WHERE lot_number = $1", [AGREE]))[0].cap_color === "Red");
await q("UPDATE coa_lots SET cap_color = NULL, cap_swatch = NULL WHERE lot_number = $1", [AGREE]);

// --- Clean rollback ---
const rb = await run(sql, { rollback: true, log: quiet });
check("rollback with no Phase 1 data removes the columns and leaves every pre-existing value", rb.applied && rb.problems.length === 0 && (await hasNone()));
const flagAfter = await q("SELECT needs_review, review_note FROM coa_lots WHERE lot_number = $1", [CONFLICT]);
check("rollback clears only the review flags the migration set", flagAfter[0].needs_review === false && flagAfter[0].review_note === null);

// --- Re-apply (the state the app suites run on) ---
const re = await run(sql, { apply: true, log: quiet });
check("re-apply after rollback: checks passed", re.applied && re.problems.length === 0 && (await hasAll()));

// Clean up the disposable fixture rows (the snapshot is restored by the runner anyway).
await q("DELETE FROM coa_revisions WHERE id = $1", [revId]);
await q("DELETE FROM coa_records WHERE lot_number = ANY($1)", [[AGREE, CONFLICT, NONE]]);
await q("DELETE FROM coa_lots WHERE lot_number = ANY($1)", [[AGREE, CONFLICT, NONE]]);
await q("DELETE FROM coa_files WHERE id = $1", [file]);
console.log(`\n[P1-MIG] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
await pool.end();
process.exit(fail ? 1 : 0);
