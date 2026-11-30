// Certificate connectivity, Phase 5: lot release requires a published certificate. Run against production only once
// the owner has approved, and BEFORE pushing the code that reads the new table.
//
//   node scripts/lot-release-certificate.mjs              # dry run: current state, effect on every lot, the plan; writes nothing
//   node scripts/lot-release-certificate.mjs --apply      # applies everything below in one transaction
//   node scripts/lot-release-certificate.mjs --rollback   # restores the previous vc_lot_update; drops the alert table only if empty
//
// What it does — a TIGHTENING of the existing lot approval gate, not a new eligibility system:
// 1. CREATE OR REPLACE FUNCTION vc_lot_update: the existing function, byte-for-byte, with two checks added on the
//    transition to 'approved' (and only on that transition — a lot already approved is never touched):
//      a. a reconciliation lot can never be released (owner decision 6: it holds recorded quantities that were never
//         received as a real lot);
//      b. a lot can't be released unless a PUBLISHED certificate exists for the same strength (permanent strength_id)
//         and the same VeriCert lot number — approved + public + published_at, not deleted, not test data.
//    Both raise P0004 with a message naming what is missing, which the Executive Office already shows. Every existing
//    check stays and runs first, unchanged (failed testing, D4 VeriCert lot number, the written justification).
//    vc_lot_eligible, vc_sellable, FIFO allocation and checkout are NOT changed: purchasing eligibility of anything
//    already releasable is unaffected, and an approved lot stays approved.
// 2. CREATE TABLE lot_certificate_alerts: the persistent "released lot without a published certificate" alert (owner
//    decision 5), one open alert per lot, acknowledged by an administrator with a note — the same pattern as the
//    certificate QUALITY ALERT (coa_inventory_alerts), which can't hold it because that table requires a certificate.
//    Nothing writes it in this migration; the application raises alerts.
// Existing rows in every table are left exactly as they are. Safe to re-run.
import { pathToFileURL } from "url";
import { FUNCTIONS } from "./stage3-sql.mjs";

const ORIGINAL = FUNCTIONS.find((f) => /FUNCTION vc_lot_update\(/.test(f));
if (!ORIGINAL) throw new Error("vc_lot_update not found in stage3-sql.mjs");

const RECON_ANCHOR = "       -- Owner decision D4 (2026-11-18)";
const RECON_BLOCK = `       -- Certificate connectivity, owner decision 6 (2026-11-27): a reconciliation lot holds recorded quantities that were
       -- never received as a real lot, so it can never be released. Real stock is received into a real lot.
       IF rel = 'approved' AND l.release_status <> 'approved' AND l.kind = 'reconciliation' THEN
         RAISE EXCEPTION 'Lot % can''t be released: it is a reconciliation lot (recorded quantities never received as a real lot). Receive the stock into a lot with its VeriCert lot number.', l.lot_code USING ERRCODE = 'P0004';
       END IF;
`;
const CERT_ANCHOR = "Enter the VeriCert lot number first.' USING ERRCODE = 'P0004';\n       END IF;\n";
const CERT_BLOCK = `       -- Certificate connectivity, Phase 5 (2026-11-27): no lot is released without a PUBLISHED certificate for this
       -- strength (permanent id) and this VeriCert lot number. Checked only on the transition to approved, so a lot that
       -- is already released is unaffected. Drafts, pending, rejected, hidden, deleted and test records don't count.
       IF rel = 'approved' AND l.release_status <> 'approved' AND NOT EXISTS (
            SELECT 1 FROM coa_records r
             WHERE r.strength_id = l.strength_id
               AND upper(trim(r.lot_number)) = upper(trim(COALESCE(NULLIF(trim(p_vericert_lot), ''), l.vericert_lot_number)))
               AND r.approval_status = 'approved' AND r.public_visibility = 'public' AND r.published_at IS NOT NULL
               AND r.deleted_at IS NULL AND NOT r.is_test) THEN
         RAISE EXCEPTION 'Lot % can''t be released: there is no published certificate for VeriCert lot % (%). Publish the certificate for this lot and strength in Certificates first.',
           l.lot_code, COALESCE(NULLIF(trim(p_vericert_lot), ''), l.vericert_lot_number), l.sku USING ERRCODE = 'P0004';
       END IF;
`;
function insertOnce(text, anchor, block, after) {
  const n = text.split(anchor).length - 1;
  if (n !== 1) throw new Error(`anchor found ${n} times: ${anchor.slice(0, 60)}`);
  return after ? text.replace(anchor, () => anchor + block) : text.replace(anchor, () => block + anchor);
}
export const UPDATED = insertOnce(insertOnce(ORIGINAL, RECON_ANCHOR, RECON_BLOCK, false), CERT_ANCHOR, CERT_BLOCK, true);
const bodyOf = (fn) => fn.slice(fn.indexOf("$$") + 2, fn.lastIndexOf("$$"));
const norm = (s) => s.replace(/\r\n/g, "\n").trim();

const ALERT_TABLE = `CREATE TABLE IF NOT EXISTS lot_certificate_alerts (
     id TEXT PRIMARY KEY,
     lot_id TEXT NOT NULL REFERENCES inventory_lots(id) ON DELETE RESTRICT,
     strength_id TEXT NOT NULL REFERENCES product_strengths(id) ON DELETE RESTRICT,
     lot_code TEXT NOT NULL,
     vericert_lot_number TEXT,
     reason TEXT NOT NULL,
     details JSONB,
     created_at TEXT NOT NULL,
     created_by TEXT NOT NULL,
     acknowledged_at TEXT,
     acknowledged_by TEXT,
     acknowledgment_note TEXT,
     CONSTRAINT lot_certificate_alerts_ack_complete CHECK (
       (acknowledged_at IS NULL AND acknowledged_by IS NULL AND acknowledgment_note IS NULL)
       OR (acknowledged_at IS NOT NULL AND acknowledged_by IS NOT NULL AND length(trim(acknowledgment_note)) >= 3))
   )`;
const ALERT_INDEX = "CREATE UNIQUE INDEX IF NOT EXISTS lot_certificate_alerts_one_open ON lot_certificate_alerts (lot_id) WHERE acknowledged_at IS NULL";

async function state(sql) {
  const [fn] = await sql`SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.proname = 'vc_lot_update' AND n.nspname = 'public'`;
  const table = (await sql`SELECT 1 FROM information_schema.tables WHERE table_name = 'lot_certificate_alerts'`).length > 0;
  const [fp] = await sql.query(`
    SELECT
      (SELECT md5(coalesce(string_agg(to_jsonb(l)::text, '|' ORDER BY id), '')) FROM inventory_lots l) AS lots,
      (SELECT md5(coalesce(string_agg(to_jsonb(s)::text, '|' ORDER BY strength_id), '')) FROM strength_inventory s) AS stock,
      (SELECT count(*)::text || ':' || coalesce(max(created_at), '') FROM inventory_movements) AS movements,
      (SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) FROM inventory_allocations a) AS allocations,
      (SELECT md5(coalesce(string_agg(to_jsonb(o)::text, '|' ORDER BY id), '')) FROM orders o) AS orders,
      (SELECT md5(coalesce(string_agg(to_jsonb(r)::text, '|' ORDER BY id), '')) FROM coa_records r) AS certificates,
      (SELECT md5(coalesce(string_agg(to_jsonb(s)::text, '|' ORDER BY id), '')) FROM product_strengths s) AS strengths,
      (SELECT md5(coalesce(string_agg(sellable::text || ':' || strength_id, '|' ORDER BY strength_id), '')) FROM vc_sellable()) AS sellable`);
  const lots = await sql`
    SELECT l.lot_code, l.kind, l.sku, l.vericert_lot_number, l.release_status, l.testing_status, l.physical_quantity::int AS physical,
           vc_lot_eligible(l.release_status, l.testing_status, l.expires_on) AS eligible,
           EXISTS (SELECT 1 FROM coa_records r WHERE r.strength_id = l.strength_id AND l.vericert_lot_number IS NOT NULL
                     AND upper(trim(r.lot_number)) = upper(trim(l.vericert_lot_number)) AND r.approval_status = 'approved'
                     AND r.public_visibility = 'public' AND r.published_at IS NOT NULL AND r.deleted_at IS NULL AND NOT r.is_test) AS certified
      FROM inventory_lots l ORDER BY l.kind, l.sku, l.received_at`;
  const alerts = table ? (await sql`SELECT count(*)::int AS n FROM lot_certificate_alerts`)[0].n : null;
  const live = fn ? norm(fn.prosrc) : null;
  return {
    fp, lots, table, alerts,
    fnState: !live ? "missing" : live === norm(bodyOf(UPDATED)) ? "updated" : live === norm(bodyOf(ORIGINAL)) ? "original" : "DIFFERENT",
  };
}

function show(label, s, print) {
  print(`\n${label}`);
  print(`  vc_lot_update: ${s.fnState}${s.fnState === "original" ? " (identical to scripts/stage3-sql.mjs — the expected starting point)" : ""}`);
  print(`  lot_certificate_alerts: ${s.table ? `present (${s.alerts} row(s))` : "absent"}`);
  print(`  fingerprints: lots ${s.fp.lots} | stock ${s.fp.stock} | movements ${s.fp.movements} | allocations ${s.fp.allocations} | orders ${s.fp.orders} | certificates ${s.fp.certificates} | strengths ${s.fp.strengths} | sellable ${s.fp.sellable}`);
  const by = (f) => s.lots.reduce((m, l) => ((m[f(l)] = (m[f(l)] ?? 0) + 1), m), {});
  print(`  inventory lots: ${s.lots.length} — by kind ${JSON.stringify(by((l) => l.kind))}, by release/testing ${JSON.stringify(by((l) => `${l.release_status}/${l.testing_status}`))}`);
  print(`  released (approved): ${s.lots.filter((l) => l.release_status === "approved").length}; eligible for FIFO: ${s.lots.filter((l) => l.eligible).length}; units ${s.lots.reduce((a, l) => a + l.physical, 0)}`);
}

function effect(s, print) {
  print(`\nEffect of the new rule on every lot (it applies only when a lot is next RELEASED; nothing is changed on any lot now):`);
  const groups = new Map();
  for (const l of s.lots) {
    const outcome = l.release_status === "approved"
      ? (l.certified ? "already released, has a published certificate — unaffected" : "already released WITHOUT a published certificate — stays released; an alert would be raised for an administrator")
      : l.kind === "reconciliation" ? "not released; can NEVER be released (reconciliation lot)"
      : !l.vericert_lot_number ? "not released; needs a VeriCert lot number (existing rule) and then a published certificate"
      : l.certified ? "not released; COULD be released (published certificate exists)" : "not released; can't be released until its certificate is published";
    groups.set(outcome, [...(groups.get(outcome) ?? []), l]);
  }
  for (const [outcome, ls] of groups) {
    print(`  ${ls.length} lot(s): ${outcome}`);
    if (ls.length <= 40) for (const l of ls) print(`      ${l.lot_code} · ${l.kind} · ${l.release_status}/${l.testing_status} · VeriCert ${l.vericert_lot_number ?? "—"} · ${l.physical} units`);
  }
  const changed = s.lots.filter((l) => l.release_status === "approved" && !l.certified);
  print(`  → lots whose status, eligibility or sellable stock changes now: 0. Released lots without a certificate (alerts): ${changed.length}.`);
}

export async function run(sql, { apply = false, rollback = false, log: print = console.log } = {}) {
  const before = await state(sql);
  show("BEFORE", before, print);
  if (before.fnState === "DIFFERENT" || before.fnState === "missing") {
    print(`\nSTOP: the live vc_lot_update is ${before.fnState} — not the version in scripts/stage3-sql.mjs. Nothing will be changed.`);
    return { before, applied: false, problems: ["function drift"] };
  }
  if (rollback) {
    if (before.table && before.alerts > 0) { print("\nSTOP: lot_certificate_alerts has rows; it is kept. Only the function would be restored — re-run after deciding."); return { before, applied: false }; }
    await sql.transaction([sql.query(ORIGINAL), ...(before.table ? [sql`DROP TABLE lot_certificate_alerts`] : [])]);
    const after = await state(sql);
    show("AFTER ROLLBACK", after, print);
    return { before, after, applied: true };
  }
  effect(before, print);
  print(
    `\nPlan:` +
      `\n  1. ${before.fnState === "updated" ? "(vc_lot_update already updated — skipped)" : "CREATE OR REPLACE FUNCTION vc_lot_update — the existing function plus the two checks below (diff)"}` +
      `\n  2. ${before.table ? "(lot_certificate_alerts exists — skipped)" : "CREATE TABLE lot_certificate_alerts + unique index (one open alert per lot)"}` +
      `\n  Rows written to existing tables: NONE. vc_lot_eligible / vc_sellable / allocation / checkout: unchanged.`
  );
  print(`\n--- vc_lot_update: inserted before the D4 check ---\n${RECON_BLOCK}--- vc_lot_update: inserted after the D4 check ---\n${CERT_BLOCK}--- new table ---\n${ALERT_TABLE};\n${ALERT_INDEX};`);
  if (!apply) {
    print("\nDry run: nothing executed. Re-run with --apply.");
    return { before, applied: false };
  }
  await sql.transaction([sql.query(UPDATED), sql.query(ALERT_TABLE), sql.query(ALERT_INDEX)]);
  const after = await state(sql);
  show("AFTER", after, print);
  const problems = [];
  if (after.fnState !== "updated") problems.push(`function is ${after.fnState}`);
  if (!after.table || after.alerts !== 0) problems.push("alert table missing or not empty");
  for (const k of Object.keys(before.fp)) if (after.fp[k] !== before.fp[k]) problems.push(`${k} changed`);
  print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : "\nChecks passed: function updated; alert table created and empty; lots, stock, movements, allocations, orders, certificates, strengths and sellable stock unchanged.");
  return { before, after, applied: true, problems };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { config } = await import("dotenv");
  config({ path: ".env.local", quiet: true });
  const { neon } = await import("@neondatabase/serverless");
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set in .env.local.");
    process.exit(1);
  }
  console.log("database host:", new URL(process.env.DATABASE_URL).hostname);
  run(neon(process.env.DATABASE_URL), { apply: process.argv.includes("--apply"), rollback: process.argv.includes("--rollback") }).catch((err) => {
    console.error("[lot-release-certificate] Failed:", err.message ?? err);
    process.exit(1);
  });
}
