// Certificates Phase 1: certificate-only, ADDITIVE schema for the Phase 1 foundation. Run against production only after
// the owner has approved it, and BEFORE deploying the Phase 1 code that reads the new columns.
//
//   node scripts/coa-phase1.mjs              # dry run: preconditions, current state, backfill decisions, the plan; writes nothing
//   node scripts/coa-phase1.mjs --apply      # applies everything below in ONE transaction, then verifies
//   node scripts/coa-phase1.mjs --rollback   # removes the new columns ONLY if no Phase 1 data has been recorded in them
//
// What it adds (nullable, no defaults — every existing row keeps every value; new columns read NULL):
// - coa_records:
//     link_confirmed_file_sha        the PDF (SHA-256) a laboratory-link confirmation was made against
//     verification_disabled_at/_by/_reason   a laboratory domain withdrawn for security (link disabled, PDF kept)
//     entry_kind                     new_lot | historical_lot | retest (CHECK); NULL = entered before Phase 1
//     identity_resolutions JSONB     resolved identity findings (extraction incorrect / documented association)
//     link_confirmed_laboratory_id   the laboratory record a laboratory-link confirmation was made under (Section 15.4)
// - coa_revisions:
//     approved_at, approved_by       the revision's own explicit approval — required for EVERY revision of a published
//                                    report, a corrected report or an ordinary edit (Sections 24, 25.1; final corrections)
// - coa_lots:
//     strength_id → product_strengths(id) ON DELETE RESTRICT (+ index): the lot's permanent strength
//     effective_ordering_at, effective_reason, effective_set_by, effective_set_at: a late historical entry's effective
//       chronological date (first_uploaded_at stays the truthful first entry, untouched)
//     cap_color, cap_swatch, crimp_color, crimp_swatch (+ CHECKs: swatch is #rrggbb; name and swatch both or neither)
//     metadata_updated_at, metadata_updated_by
//
// Backfill — deterministic and exact only (owner decision 19):
// - coa_lots.strength_id is set only where EVERY certificate record under that lot that has a permanent strength agrees
//   on one strength. Lots whose records disagree are NOT linked: they are flagged needs_review with a "[coa-phase1]"
//   note for a manual decision (only lots not already flagged). Lots with no linked record stay NULL.
// - Nothing else is backfilled. No date, color, finding, report identity or confirmation is inferred; existing link
//   confirmations are NOT bound to a PDF retroactively (a new publication re-confirms; already-published links keep
//   showing — lib/coa/validate.ts linkConfirmed).
//
// Never touched: any other column of any certificate table, coa_files (PDF bytes, hashes), coa_audit, the existing
// columns of coa_revisions (pending revisions keep no approval: one made before this needs its approval like any other),
// coa_inventory_alerts, laboratories, criteria, product_strengths, and every inventory/order object — including the
// protected vc_lot_update function and lot_certificate_alerts (fingerprinted before and after to prove it).
// Safe to re-run: every statement is IF NOT EXISTS / exact-match guarded.
import { pathToFileURL } from "url";

export const RECORD_COLUMNS = [
  ["link_confirmed_file_sha", "TEXT"],
  ["verification_disabled_at", "TEXT"],
  ["verification_disabled_by", "TEXT"],
  ["verification_disabled_reason", "TEXT"],
  ["entry_kind", "TEXT"],
  ["identity_resolutions", "JSONB"],
  ["link_confirmed_laboratory_id", "TEXT"],
];
export const REVISION_COLUMNS = [
  ["approved_at", "TEXT"],
  ["approved_by", "TEXT"],
];
export const LOT_COLUMNS = [
  ["strength_id", "TEXT REFERENCES product_strengths(id) ON DELETE RESTRICT"],
  ["effective_ordering_at", "TEXT"],
  ["effective_reason", "TEXT"],
  ["effective_set_by", "TEXT"],
  ["effective_set_at", "TEXT"],
  ["cap_color", "TEXT"],
  ["cap_swatch", "TEXT"],
  ["crimp_color", "TEXT"],
  ["crimp_swatch", "TEXT"],
  ["metadata_updated_at", "TEXT"],
  ["metadata_updated_by", "TEXT"],
];
const CONSTRAINTS = [
  ["coa_records", "coa_records_entry_kind_check", "CHECK (entry_kind IS NULL OR entry_kind IN ('new_lot', 'historical_lot', 'retest'))"],
  ["coa_lots", "coa_lots_cap_swatch_check", "CHECK (cap_swatch IS NULL OR cap_swatch ~ '^#[0-9a-f]{6}$')"],
  ["coa_lots", "coa_lots_crimp_swatch_check", "CHECK (crimp_swatch IS NULL OR crimp_swatch ~ '^#[0-9a-f]{6}$')"],
  ["coa_lots", "coa_lots_cap_pair_check", "CHECK ((cap_color IS NULL) = (cap_swatch IS NULL))"],
  ["coa_lots", "coa_lots_crimp_pair_check", "CHECK ((crimp_color IS NULL) = (crimp_swatch IS NULL))"],
];
const INDEX = "CREATE INDEX IF NOT EXISTS coa_lots_strength ON coa_lots (strength_id) WHERE strength_id IS NOT NULL";
const FLAG = "[coa-phase1]";

const cols = async (sql, table) => (await sql.query("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [table])).map((r) => r.column_name);

async function state(sql) {
  const tables = (await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => r.table_name);
  const has = (t) => tables.includes(t);
  const recCols = has("coa_records") ? await cols(sql, "coa_records") : [];
  const lotCols = has("coa_lots") ? await cols(sql, "coa_lots") : [];
  const revCols = has("coa_revisions") ? await cols(sql, "coa_revisions") : [];
  const newRec = RECORD_COLUMNS.map(([c]) => c).filter((c) => recCols.includes(c));
  const newLot = LOT_COLUMNS.map(([c]) => c).filter((c) => lotCols.includes(c));
  const newRev = REVISION_COLUMNS.map(([c]) => c).filter((c) => revCols.includes(c));
  const strip = (cs) => cs.map((c) => ` - '${c}'`).join("");
  const fpOf = async (q) => (await sql.query(q))[0]?.fp ?? "absent";
  const fp = {
    // Every pre-existing column of every record / lot (the new columns are stripped; needs_review/review_note of lots
    // are fingerprinted separately because the backfill may flag a lot for review).
    records: await fpOf(`SELECT md5(coalesce(string_agg((to_jsonb(r)${strip(newRec)})::text, '|' ORDER BY id), '')) AS fp FROM coa_records r`),
    lots: await fpOf(`SELECT md5(coalesce(string_agg((to_jsonb(l)${strip(newLot)} - 'needs_review' - 'review_note')::text, '|' ORDER BY id), '')) AS fp FROM coa_lots l`),
    files: await fpOf("SELECT md5(coalesce(string_agg(id || ':' || sha256 || ':' || size_bytes || ':' || md5(data_base64), '|' ORDER BY id), '')) AS fp FROM coa_files"),
    audit: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) AS fp FROM coa_audit a"),
    revisions: await fpOf(`SELECT md5(coalesce(string_agg((to_jsonb(v)${strip(newRev)})::text, '|' ORDER BY id), '')) AS fp FROM coa_revisions v`),
    alerts: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '')) AS fp FROM coa_inventory_alerts x"),
    labs: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '')) AS fp FROM coa_laboratories x"),
    criteria: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY product_slug), '')) AS fp FROM coa_acceptance_criteria x"),
    strengths: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(s)::text, '|' ORDER BY id), '')) AS fp FROM product_strengths s"),
    inventoryLots: has("inventory_lots") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(l)::text, '|' ORDER BY id), '')) AS fp FROM inventory_lots l") : "absent",
    lotCertAlerts: has("lot_certificate_alerts") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) AS fp FROM lot_certificate_alerts a") : "absent",
    orders: has("orders") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(o)::text, '|' ORDER BY id), '')) AS fp FROM orders o") : "absent",
    vcLotUpdate: await fpOf("SELECT md5(coalesce(string_agg(p.prosrc, '|'), '')) AS fp FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.proname = 'vc_lot_update' AND n.nspname = 'public'"),
  };
  const [counts] = has("coa_records") ? await sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE is_test)::int AS test,
           count(*) FILTER (WHERE published_at IS NOT NULL AND deleted_at IS NULL AND NOT is_test AND public_visibility = 'public' AND approval_status = 'approved')::int AS published,
           count(*) FILTER (WHERE strength_id IS NULL)::int AS no_strength
      FROM coa_records` : [{}];
  // Per lot: the permanent strengths its records carry.
  const lots = has("coa_lots") ? await sql.query(`
    SELECT l.id, l.lot_key, l.lot_number, l.needs_review, l.review_note, ${newLot.includes("strength_id") ? "l.strength_id" : "NULL::text AS strength_id"},
           (SELECT count(*)::int FROM coa_records r WHERE upper(trim(r.lot_number)) = l.lot_key) AS records,
           (SELECT coalesce(json_agg(DISTINCT r.strength_id), '[]') FROM coa_records r WHERE upper(trim(r.lot_number)) = l.lot_key AND r.strength_id IS NOT NULL) AS strengths
      FROM coa_lots l ORDER BY l.first_uploaded_at, l.lot_key`) : [];
  // Phase 1 data recorded in the new columns (rollback refuses while any exists, except the derivable lot strength).
  const data = {};
  for (const c of newRec) data[`coa_records.${c}`] = Number((await sql.query(`SELECT count(*)::int AS n FROM coa_records WHERE ${c} IS NOT NULL${c === "identity_resolutions" ? " AND " + c + " <> '[]'::jsonb" : ""}`))[0].n);
  for (const c of newLot) data[`coa_lots.${c}`] = Number((await sql.query(`SELECT count(*)::int AS n FROM coa_lots WHERE ${c} IS NOT NULL`))[0].n);
  for (const c of newRev) data[`coa_revisions.${c}`] = Number((await sql.query(`SELECT count(*)::int AS n FROM coa_revisions WHERE ${c} IS NOT NULL`))[0].n);
  const flagged = has("coa_lots") ? Number((await sql.query(`SELECT count(*)::int AS n FROM coa_lots WHERE review_note LIKE '${FLAG}%'`))[0].n) : 0;
  return { tables, has, recCols, lotCols, revCols, newRec, newLot, newRev, fp, counts, lots, data, flagged };
}

function decide(l) {
  const s = Array.isArray(l.strengths) ? l.strengths : JSON.parse(l.strengths ?? "[]");
  if (l.strength_id) return { kind: "already", id: l.strength_id };
  if (s.length === 1) return { kind: "link", id: s[0] };
  if (s.length > 1) return { kind: "conflict", ids: s };
  return { kind: "none" };
}

function show(label, s, print) {
  print(`\n${label}`);
  print(`  coa_records: ${s.counts.total ?? 0} total (${s.counts.test ?? 0} test), ${s.counts.published ?? 0} published (non-test), ${s.counts.no_strength ?? 0} without a permanent strength`);
  print(`  new coa_records columns present: ${s.newRec.length}/${RECORD_COLUMNS.length}; new coa_lots columns present: ${s.newLot.length}/${LOT_COLUMNS.length}; new coa_revisions columns present: ${s.newRev.length}/${REVISION_COLUMNS.length}`);
  print(`  Phase 1 data in new columns: ${JSON.stringify(s.data)}; lots flagged ${FLAG}: ${s.flagged}`);
  print(`  fingerprints: ${Object.entries(s.fp).map(([k, v]) => `${k} ${String(v).slice(0, 12)}`).join(" | ")}`);
  for (const l of s.lots) {
    const d = decide(l);
    const what = d.kind === "already" ? `strength_id already ${d.id}` : d.kind === "link" ? `LINK → ${d.id}` : d.kind === "conflict" ? `CONFLICT: records carry ${d.ids.join(", ")} — not linked, flagged for review` : "no record with a permanent strength — left NULL";
    print(`    lot ${l.lot_number} (${l.records} record(s)): ${what}`);
  }
}

export async function run(sql, { apply = false, rollback = false, log: print = console.log, failAfterStatements = null } = {}) {
  // Preconditions — checked before anything else is read.
  const tables = (await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => r.table_name);
  const missing = ["coa_records", "coa_lots", "coa_files", "coa_audit", "coa_revisions", "coa_inventory_alerts", "coa_laboratories", "coa_acceptance_criteria", "product_strengths"].filter((t) => !tables.includes(t));
  if (missing.length) { print(`\nSTOP: missing table(s): ${missing.join(", ")}. Nothing changed.`); return { applied: false, problems: ["preconditions"] }; }
  if (!(await cols(sql, "coa_records")).includes("strength_id")) { print("\nSTOP: coa_records.strength_id is missing — apply scripts/coa-strength-id.mjs first. Nothing changed."); return { applied: false, problems: ["preconditions"] }; }
  const before = await state(sql);
  show("BEFORE", before, print);

  if (rollback) {
    const blocking = Object.entries(before.data).filter(([k, n]) => n > 0 && k !== "coa_lots.strength_id");
    if (blocking.length) {
      print(`\nSTOP: Phase 1 data has been recorded (${blocking.map(([k, n]) => `${k}: ${n}`).join(", ")}). Dropping the columns would discard it.`);
      print("Recovery: keep the columns (the pre-Phase-1 code ignores them), or export those values, decide with the owner, and clear them deliberately before rolling back.");
      return { before, applied: false, problems: ["data present"] };
    }
    const stmts = [
      ...CONSTRAINTS.map(([t, name]) => sql.query(`ALTER TABLE ${t} DROP CONSTRAINT IF EXISTS ${name}`)),
      sql.query("DROP INDEX IF EXISTS coa_lots_strength"),
      ...RECORD_COLUMNS.map(([c]) => sql.query(`ALTER TABLE coa_records DROP COLUMN IF EXISTS ${c}`)),
      ...LOT_COLUMNS.map(([c]) => sql.query(`ALTER TABLE coa_lots DROP COLUMN IF EXISTS ${c}`)),
      ...REVISION_COLUMNS.map(([c]) => sql.query(`ALTER TABLE coa_revisions DROP COLUMN IF EXISTS ${c}`)),
      // Undo only the review flags this migration set.
      sql.query(`UPDATE coa_lots SET needs_review = FALSE, review_note = NULL WHERE review_note LIKE '${FLAG}%'`),
    ];
    await sql.transaction(stmts);
    const after = await state(sql);
    show("AFTER ROLLBACK", after, print);
    const problems = ["records", "files", "audit", "revisions", "alerts", "labs", "criteria", "strengths", "inventoryLots", "lotCertAlerts", "orders", "vcLotUpdate"].filter((k) => after.fp[k] !== before.fp[k]).map((k) => `${k} changed`);
    print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : "\nRollback done: new columns removed; every pre-existing value unchanged.");
    return { before, after, applied: true, problems };
  }

  const plan = before.lots.map((l) => ({ l, d: decide(l) }));
  const links = plan.filter((p) => p.d.kind === "link");
  const conflicts = plan.filter((p) => p.d.kind === "conflict");
  print(
    `\nPlan:` +
      `\n  1. coa_records: add ${RECORD_COLUMNS.length - before.newRec.length} column(s) (nullable, no default): ${RECORD_COLUMNS.filter(([c]) => !before.newRec.includes(c)).map(([c, t]) => `${c} ${t}`).join(", ") || "none"}` +
      `\n  2. coa_lots: add ${LOT_COLUMNS.length - before.newLot.length} column(s) (nullable, no default): ${LOT_COLUMNS.filter(([c]) => !before.newLot.includes(c)).map(([c]) => c).join(", ") || "none"}; index coa_lots_strength` +
      `
  2b. coa_revisions: add ${REVISION_COLUMNS.length - before.newRev.length} column(s) (nullable, no default): ${REVISION_COLUMNS.filter(([c]) => !before.newRev.includes(c)).map(([c, t]) => `${c} ${t}`).join(", ") || "none"}` +
      `\n  3. CHECK constraints: ${CONSTRAINTS.map(([, n]) => n).join(", ")}` +
      `\n  4. backfill coa_lots.strength_id: ${links.length} lot(s) linked; ${conflicts.length} conflicting lot(s) flagged ${FLAG} for review` +
      `\n  Writes to existing columns: only needs_review/review_note of conflicting lots not already flagged. Records published/approved/hidden: NONE.` +
      `\n  Inventory, orders, vc_lot_update, lot_certificate_alerts: NOT touched.`
  );
  if (!apply) { print("\nDry run: nothing executed. Re-run with --apply."); return { before, applied: false }; }

  const stmts = [
    ...RECORD_COLUMNS.map(([c, t]) => sql.query(`ALTER TABLE coa_records ADD COLUMN IF NOT EXISTS ${c} ${t}`)),
    ...LOT_COLUMNS.map(([c, t]) => sql.query(`ALTER TABLE coa_lots ADD COLUMN IF NOT EXISTS ${c} ${t}`)),
    ...REVISION_COLUMNS.map(([c, t]) => sql.query(`ALTER TABLE coa_revisions ADD COLUMN IF NOT EXISTS ${c} ${t}`)),
    ...CONSTRAINTS.map(([t, name, def]) => sql.query(`DO $m$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${name}') THEN ALTER TABLE ${t} ADD CONSTRAINT ${name} ${def}; END IF; END $m$`)),
    sql.query(INDEX),
    ...links.map(({ l, d }) => sql.query("UPDATE coa_lots SET strength_id = $2 WHERE id = $1 AND strength_id IS NULL", [l.id, d.id])),
    ...conflicts.map(({ l, d }) => sql.query("UPDATE coa_lots SET needs_review = TRUE, review_note = $2 WHERE id = $1 AND NOT needs_review AND review_note IS NULL",
      [l.id, `${FLAG} records under this lot carry different strengths (${d.ids.join(", ")}); one VeriCert lot belongs to one strength — decide which is right.`])),
  ];
  // Test hook only: proves the whole migration is one transaction (a failing statement leaves nothing behind).
  if (failAfterStatements !== null) stmts.splice(failAfterStatements, 0, sql.query("SELECT 1/0"));
  await sql.transaction(stmts);
  const after = await state(sql);
  show("AFTER", after, print);
  const problems = [];
  for (const k of Object.keys(before.fp)) if (after.fp[k] !== before.fp[k]) problems.push(`${k} changed`);
  if (JSON.stringify(after.counts) !== JSON.stringify(before.counts)) problems.push("record counts/states changed");
  if (after.newRec.length !== RECORD_COLUMNS.length || after.newLot.length !== LOT_COLUMNS.length || after.newRev.length !== REVISION_COLUMNS.length) problems.push("columns missing");
  for (const { l, d } of links) if (after.lots.find((x) => x.id === l.id)?.strength_id !== d.id) problems.push(`lot ${l.lot_number} not linked`);
  for (const { l } of conflicts) if (after.lots.find((x) => x.id === l.id)?.strength_id) problems.push(`lot ${l.lot_number} unexpectedly linked`);
  print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : `\nChecks passed: every pre-existing value of every certificate, file, audit, revision, alert, laboratory, criterion, strength, inventory lot, lot alert and order unchanged; vc_lot_update unchanged; ${links.length} lot(s) linked; ${conflicts.length} flagged for review.`);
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
    console.error("[coa-phase1] Failed:", err.message ?? err);
    process.exit(1);
  });
}
