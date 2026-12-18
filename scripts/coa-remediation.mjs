// Certificates Phase 1 Remediation: certificate-only, ADDITIVE schema. LOCAL TESTING ONLY until the owner separately
// authorizes it for production; there it must run BEFORE the remediation code is deployed (the code reads the new columns).
//
//   node scripts/coa-remediation.mjs              # dry run: preconditions, current state, the plan, owner-review list; writes nothing
//   node scripts/coa-remediation.mjs --apply      # applies everything below in ONE transaction, then verifies
//   node scripts/coa-remediation.mjs --rollback   # removes what this added ONLY where nothing has been recorded in it
//
// What it adds (every existing row keeps every value; new columns read NULL):
// - coa_records:       purity_data JSONB, quantity_data JSONB   — structured purity / measured quantity (components ×
//                                                                  samples). NULL = recorded before the remediation:
//                                                                  the legacy single values are read as they are and
//                                                                  flagged where they can't be interpreted. NOTHING is
//                                                                  converted: no legacy quantity becomes a "complete
//                                                                  blend measurement", no component or analyte is created.
//                      removed_items JSONB                     — extracted items an administrator deliberately removed
// - coa_laboratories:  date_order TEXT (CHECK MDY | DMY)        — how the laboratory prints numeric dates; unset = an
//                                                                  ambiguous day/month date is left empty (never guessed)
// - coa_test_definitions (new table)                            — administrator-defined testing definitions
// - coa_test_aliases (new table)                                — administrator-added printed names for any definition
// One existing value changes — the owner-directed quantity policy (Section 11): the DEFAULT acceptance criterion
// (product_slug '*') loses its legacy 120% upper limit, ONLY where it still holds exactly the original default (120).
// Product-specific criteria are never changed: any that hold a maximum are LISTED for the owner's separate review.
//
// Never touched: any other column of any certificate table, coa_files (PDF bytes, hashes), coa_audit, coa_revisions,
// coa_lots, coa_inventory_alerts, product_strengths, blend compositions and every inventory/order object — including the
// protected vc_lot_update function and lot_certificate_alerts (fingerprinted before and after to prove it).
// Safe to re-run: every statement is IF NOT EXISTS / exact-match guarded.
import { pathToFileURL } from "url";

export const RECORD_COLUMNS = [
  ["purity_data", "JSONB"],
  ["quantity_data", "JSONB"],
  ["removed_items", "JSONB"],
];
export const LAB_COLUMNS = [["date_order", "TEXT"]];
const CONSTRAINTS = [
  ["coa_laboratories", "coa_laboratories_date_order_check", "CHECK (date_order IS NULL OR date_order IN ('MDY', 'DMY'))"],
];
const CATEGORIES = ["identity", "physical", "microbiological", "contaminants", "consistency", "packaging", "advanced"];
const FORMATS = ["qualitative", "numeric", "analytes", "text"];
const TABLES = [
  ["coa_test_definitions", `CREATE TABLE IF NOT EXISTS coa_test_definitions (
      id TEXT PRIMARY KEY CHECK (id ~ '^custom_[a-z0-9_]{1,48}$'),
      name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
      name_key TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK (category IN (${CATEGORIES.map((c) => `'${c}'`).join(", ")})),
      methods TEXT[] NOT NULL DEFAULT '{}',
      result_format TEXT NOT NULL CHECK (result_format IN (${FORMATS.map((c) => `'${c}'`).join(", ")})),
      units TEXT[] NOT NULL DEFAULT '{}',
      limits TEXT,
      analyte_mode BOOLEAN NOT NULL DEFAULT FALSE,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL
    )`],
  ["coa_test_aliases", `CREATE TABLE IF NOT EXISTS coa_test_aliases (
      alias_key TEXT PRIMARY KEY CHECK (length(alias_key) BETWEEN 2 AND 80),
      alias TEXT NOT NULL,
      definition_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL
    )`],
];
const POLICY_BY = "script:coa-remediation";

const cols = async (sql, table) => (await sql.query("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [table])).map((r) => r.column_name);

async function state(sql) {
  const tables = (await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => r.table_name);
  const has = (t) => tables.includes(t);
  const recCols = await cols(sql, "coa_records");
  const labCols = await cols(sql, "coa_laboratories");
  const newRec = RECORD_COLUMNS.map(([c]) => c).filter((c) => recCols.includes(c));
  const newLab = LAB_COLUMNS.map(([c]) => c).filter((c) => labCols.includes(c));
  const strip = (cs) => cs.map((c) => ` - '${c}'`).join("");
  const fpOf = async (q) => (await sql.query(q))[0]?.fp ?? "absent";
  const fp = {
    records: await fpOf(`SELECT md5(coalesce(string_agg((to_jsonb(r)${strip(newRec)})::text, '|' ORDER BY id), '')) AS fp FROM coa_records r`),
    lots: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(l)::text, '|' ORDER BY id), '')) AS fp FROM coa_lots l"),
    files: await fpOf("SELECT md5(coalesce(string_agg(id || ':' || sha256 || ':' || size_bytes || ':' || md5(data_base64), '|' ORDER BY id), '')) AS fp FROM coa_files"),
    audit: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) AS fp FROM coa_audit a"),
    revisions: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(v)::text, '|' ORDER BY id), '')) AS fp FROM coa_revisions v"),
    alerts: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '')) AS fp FROM coa_inventory_alerts x"),
    labs: await fpOf(`SELECT md5(coalesce(string_agg((to_jsonb(x)${strip(newLab)})::text, '|' ORDER BY id), '')) AS fp FROM coa_laboratories x`),
    // Every criterion except the one value the policy changes (the default row's maximum) is fingerprinted.
    criteria: await fpOf("SELECT md5(coalesce(string_agg((to_jsonb(x) - CASE WHEN product_slug = '*' THEN ARRAY['quantity_max_percent','updated_at','updated_by'] ELSE ARRAY[]::text[] END)::text, '|' ORDER BY product_slug), '')) AS fp FROM coa_acceptance_criteria x"),
    strengths: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(s)::text, '|' ORDER BY id), '')) AS fp FROM product_strengths s"),
    products: await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(p)::text, '|' ORDER BY slug), '')) AS fp FROM products p"),
    blends: has("blend_components") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(b)::text, '|' ORDER BY blend_strength_id, position), '')) AS fp FROM blend_components b") : "absent",
    inventoryLots: has("inventory_lots") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(l)::text, '|' ORDER BY id), '')) AS fp FROM inventory_lots l") : "absent",
    lotCertAlerts: has("lot_certificate_alerts") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) AS fp FROM lot_certificate_alerts a") : "absent",
    orders: has("orders") ? await fpOf("SELECT md5(coalesce(string_agg(to_jsonb(o)::text, '|' ORDER BY id), '')) AS fp FROM orders o") : "absent",
    vcLotUpdate: await fpOf("SELECT md5(coalesce(string_agg(p.prosrc, '|'), '')) AS fp FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.proname = 'vc_lot_update' AND n.nspname = 'public'"),
  };
  const [counts] = await sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE is_test)::int AS test,
           count(*) FILTER (WHERE published_at IS NOT NULL AND deleted_at IS NULL AND NOT is_test AND public_visibility = 'public' AND approval_status = 'approved')::int AS published,
           count(*) FILTER (WHERE quantity_result IS NOT NULL)::int AS legacy_quantity,
           count(*) FILTER (WHERE purity_result IS NOT NULL)::int AS legacy_purity
      FROM coa_records`;
  const criteria = await sql`SELECT product_slug, applies, min_purity_percent::text AS min_purity, quantity_min_percent::text AS qmin, quantity_max_percent::text AS qmax, required_tests, updated_by FROM coa_acceptance_criteria ORDER BY product_slug`;
  // Records whose legacy single quantity belongs to a blend strength (several components): never converted — flagged.
  const legacyBlends = has("blend_components") ? await sql`
    SELECT r.id, r.lot_number, r.product_slug, r.size_label, r.quantity_result, r.is_test
      FROM coa_records r
     WHERE r.quantity_result IS NOT NULL AND r.strength_id IS NOT NULL
       AND (SELECT count(*) FROM blend_components b WHERE b.blend_strength_id = r.strength_id) > 1
     ORDER BY r.created_at` : [];
  const data = {};
  for (const c of newRec) data[`coa_records.${c}`] = Number((await sql.query(`SELECT count(*)::int AS n FROM coa_records WHERE ${c} IS NOT NULL AND ${c} <> 'null'::jsonb AND ${c} <> '[]'::jsonb`))[0].n);
  for (const c of newLab) data[`coa_laboratories.${c}`] = Number((await sql.query(`SELECT count(*)::int AS n FROM coa_laboratories WHERE ${c} IS NOT NULL`))[0].n);
  for (const [t] of TABLES) data[t] = has(t) ? Number((await sql.query(`SELECT count(*)::int AS n FROM ${t}`))[0].n) : null;
  return { tables, has, newRec, newLab, fp, counts, criteria, legacyBlends, data };
}

function show(label, s, print) {
  print(`\n${label}`);
  print(`  coa_records: ${s.counts.total} total (${s.counts.test} test), ${s.counts.published} published (non-test); legacy single purity values: ${s.counts.legacy_purity}, legacy single quantity values: ${s.counts.legacy_quantity}`);
  print(`  new coa_records columns present: ${s.newRec.length}/${RECORD_COLUMNS.length}; coa_laboratories.date_order present: ${s.newLab.length === 1}; tables: ${TABLES.map(([t]) => `${t} ${s.has(t) ? "present" : "absent"}`).join(", ")}`);
  print(`  remediation data recorded: ${JSON.stringify(s.data)}`);
  print(`  acceptance criteria: ${s.criteria.map((c) => `${c.product_slug}: applies ${c.applies}, purity ≥ ${c.min_purity ?? "—"}, quantity ${c.qmin ?? "—"}–${c.qmax ?? "none"}% (${c.updated_by})`).join("; ")}`);
  print(`  legacy single quantity on a BLEND strength (left as is, flagged for review in the app): ${s.legacyBlends.length ? s.legacyBlends.map((r) => `${r.lot_number ?? "(no lot)"} ${r.product_slug} ${r.size_label} "${r.quantity_result}"${r.is_test ? " [test]" : ""}`).join("; ") : "none"}`);
  print(`  fingerprints: ${Object.entries(s.fp).map(([k, v]) => `${k} ${String(v).slice(0, 12)}`).join(" | ")}`);
}

// ---- Owner Decision 3 (2026-12-18): the maximum-quantity review listing. READ-ONLY (SELECTs only), printed by the dry
// run and by --apply before anything is applied. For the owner's review of every legacy internal maximum:
//   1. existing default maximum; 2. existing product-specific maximums; 3. affected products and their strengths;
//   4. proposed changes; 5. certificate records requiring administrator review.
// A record is listed for review when a maximum being removed could have been reached by it — CONSERVATIVELY: any
// printed "<n> mg" above (maximum% × the SMALLEST labeled amount of its strength — blend component amounts from the
// catalog composition, otherwise the mg figures of the strength label), or a quantity printed in a form this listing
// can't compare (no mg figure, no labeled amount). It may list a record that is not over the maximum; it never omits one
// that is, as long as the labeled amounts are those above. Deleted records are not listed. Only the quantity maximum is
// in scope — minimum purity, quantity minimums and required tests are never proposed for change.
const MG = /(\d+(?:\.\d+)?)\s*mg\b/gi;
const mgValues = (s) => [...String(s ?? "").matchAll(MG)].map((m) => Number(m[1])).filter((n) => Number.isFinite(n) && n > 0);

export async function maximumReview(sql, before) {
  const defaultRow = before.criteria.find((c) => c.product_slug === "*") ?? null;
  const own = new Map(before.criteria.filter((c) => c.product_slug !== "*").map((c) => [c.product_slug, c]));
  const productMax = [...own.values()].filter((c) => c.qmax !== null);
  const strengths = await sql`SELECT id, product_slug, label, sku, active FROM product_strengths ORDER BY product_slug, position`;
  const blend = before.has("blend_components") ? await sql`SELECT blend_strength_id, amount_mg::text AS mg FROM blend_components` : [];
  const blendMg = new Map();
  for (const b of blend) blendMg.set(b.blend_strength_id, [...(blendMg.get(b.blend_strength_id) ?? []), Number(b.mg)]);
  const strengthsOf = (slug) => strengths.filter((s) => s.product_slug === slug);
  // The maximum that governs a product today: its own row (even with no maximum), else the default.
  const governing = (slug) => (own.has(slug) ? own.get(slug) : defaultRow);
  const hasQd = before.newRec.includes("quantity_data");
  const records = await sql.query(`
    SELECT r.id, r.lot_number, r.lab_report_id, r.product_slug, r.size_label, r.strength_id, r.quantity_result, r.is_test,
           (r.published_at IS NOT NULL) AS published, s.label AS strength_label${hasQd ? ", r.quantity_data" : ""}
      FROM coa_records r LEFT JOIN product_strengths s ON s.id = r.strength_id
     WHERE r.deleted_at IS NULL ORDER BY r.product_slug, r.created_at`);
  const review = [];
  for (const r of records) {
    const g = governing(r.product_slug);
    if (!g || g.qmax === null) continue; // no maximum governs this product: nothing changes for it
    // The structured measurements when the record has them (after the migration), else the legacy single value.
    const structured = hasQd && Array.isArray(r.quantity_data?.measurements) ? r.quantity_data.measurements.map((m) => m.printed).filter(Boolean) : [];
    const printed = structured.length ? structured : [r.quantity_result].filter(Boolean);
    if (!printed.length) continue; // no measured quantity recorded: nothing a maximum could have flagged
    const labeled = (r.strength_id && blendMg.get(r.strength_id)) || mgValues(r.strength_label ?? r.size_label);
    const measured = printed.flatMap(mgValues);
    const src = g.product_slug === "*" ? `default maximum ${g.qmax}%` : `product-specific maximum ${g.qmax}%`;
    let why = null;
    if (!labeled.length) why = `no labeled mg amount for strength "${r.strength_label ?? r.size_label ?? "—"}" — compare by hand (${src})`;
    else if (!measured.length) why = `quantity printed without an mg figure ("${printed.join(" | ").slice(0, 60)}") — compare by hand (${src})`;
    else {
      const bound = (Number(g.qmax) / 100) * Math.min(...labeled);
      const over = measured.filter((m) => m > bound);
      if (over.length) why = `${over.join(", ")} mg above ${g.qmax}% of the smallest labeled amount ${Math.min(...labeled)} mg (${src})`;
    }
    if (why) review.push({ ...r, why });
  }
  const usingDefault = [...new Set(strengths.map((s) => s.product_slug))].filter((slug) => !own.has(slug));
  return { defaultRow, productMax, strengthsOf, usingDefault, review };
}

function showReview(m, policy, print) {
  const fmtStrengths = (slug, ss) => `${slug} [${ss.length ? ss.map((s) => `${s.label}${s.sku ? ` ${s.sku}` : ""}${s.active ? "" : " (inactive)"}`).join(", ") : "no strengths"}]`;
  print("\nMaximum-quantity review (owner Decision 3: minimum 100%, no maximum) — READ-ONLY listing");
  print(`  1. default maximum: ${m.defaultRow ? (m.defaultRow.qmax ?? "none") + (m.defaultRow.qmax !== null ? "%" : "") : "no default row"}`);
  print(`  2. product-specific maximums: ${m.productMax.length ? m.productMax.map((c) => `${c.product_slug} ${c.qmin ?? "—"}–${c.qmax}% (set by ${c.updated_by})`).join("; ") : "none"}`);
  print(`  3. affected products and strengths:`);
  if (m.defaultRow?.qmax !== null && m.defaultRow) print(`     under the default maximum (${m.usingDefault.length} product(s)): ${m.usingDefault.map((slug) => fmtStrengths(slug, m.strengthsOf(slug))).join("; ") || "none"}`);
  for (const c of m.productMax) print(`     under its own maximum: ${fmtStrengths(c.product_slug, m.strengthsOf(c.product_slug))}`);
  if (!m.productMax.length && !(m.defaultRow && m.defaultRow.qmax !== null)) print("     none (no maximum is stored)");
  print(`  4. proposed changes:`);
  print(`     default: ${m.defaultRow && m.defaultRow.qmax !== null ? (policy ? `${m.defaultRow.qmax}% → none — applied by --apply` : `holds ${m.defaultRow.qmax}%, not the original 120 — NOT changed by this script; owner review`) : "none (already no maximum)"}`);
  for (const c of m.productMax) print(`     ${c.product_slug}: ${c.qmax}% → none — PROPOSED, NOT applied by this script; removed only by an administrator in Certificates → Settings → Acceptance criteria after review (minimum ${c.qmin ?? "—"}%, purity ≥ ${c.min_purity ?? "—"}% and required tests unchanged)`);
  if (!m.productMax.length) print("     product-specific: none");
  print(`  5. records requiring administrator review (${m.review.length}):`);
  for (const r of m.review) print(`     - ${r.id} lot ${r.lot_number ?? "—"} report ${r.lab_report_id ?? "—"} ${r.product_slug} ${r.strength_label ?? r.size_label ?? ""}${r.published ? " [PUBLISHED]" : ""}${r.is_test ? " [test]" : ""}: ${r.why}`);
  if (!m.review.length) print("     none");
}

export async function run(sql, { apply = false, rollback = false, log: print = console.log, failAfterStatements = null } = {}) {
  const tables = (await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => r.table_name);
  const missing = ["coa_records", "coa_lots", "coa_files", "coa_audit", "coa_revisions", "coa_inventory_alerts", "coa_laboratories", "coa_acceptance_criteria", "product_strengths", "products"].filter((t) => !tables.includes(t));
  if (missing.length) { print(`\nSTOP: missing table(s): ${missing.join(", ")}. Nothing changed.`); return { applied: false, problems: ["preconditions"] }; }
  // The Phase 1 schema must already be in place (this builds on it).
  const recCols = await cols(sql, "coa_records");
  if (!recCols.includes("strength_id") || !recCols.includes("entry_kind")) { print("\nSTOP: the Phase 1 certificate schema is missing (coa_records.strength_id / entry_kind) — apply scripts/coa-strength-id.mjs and scripts/coa-phase1.mjs first. Nothing changed."); return { applied: false, problems: ["preconditions"] }; }
  const before = await state(sql);
  show("BEFORE", before, print);

  const defaultRow = before.criteria.find((c) => c.product_slug === "*");
  const productMax = before.criteria.filter((c) => c.product_slug !== "*" && c.qmax !== null);

  if (rollback) {
    const blocking = Object.entries(before.data).filter(([, n]) => n);
    if (blocking.length) {
      print(`\nSTOP: remediation data has been recorded (${blocking.map(([k, n]) => `${k}: ${n}`).join(", ")}). Removing it would discard it.`);
      print("Recovery: keep the schema (the pre-remediation code ignores it), or export those values, decide with the owner, and clear them deliberately before rolling back.");
      return { before, applied: false, problems: ["data present"] };
    }
    const stmts = [
      ...CONSTRAINTS.map(([t, name]) => sql.query(`ALTER TABLE ${t} DROP CONSTRAINT IF EXISTS ${name}`)),
      ...RECORD_COLUMNS.map(([c]) => sql.query(`ALTER TABLE coa_records DROP COLUMN IF EXISTS ${c}`)),
      ...LAB_COLUMNS.map(([c]) => sql.query(`ALTER TABLE coa_laboratories DROP COLUMN IF EXISTS ${c}`)),
      ...TABLES.map(([t]) => sql.query(`DROP TABLE IF EXISTS ${t}`)),
      // Restores the legacy default maximum ONLY where this script removed it and nobody has saved the row since.
      sql.query(`UPDATE coa_acceptance_criteria SET quantity_max_percent = 120 WHERE product_slug = '*' AND quantity_max_percent IS NULL AND updated_by = '${POLICY_BY}'`),
    ];
    await sql.transaction(stmts);
    const after = await state(sql);
    show("AFTER ROLLBACK", after, print);
    const problems = ["records", "lots", "files", "audit", "revisions", "alerts", "labs", "criteria", "strengths", "products", "blends", "inventoryLots", "lotCertAlerts", "orders", "vcLotUpdate"].filter((k) => after.fp[k] !== before.fp[k]).map((k) => `${k} changed`);
    print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : "\nRollback done: remediation schema removed; every pre-existing value unchanged.");
    return { before, after, applied: true, problems };
  }

  const policy = defaultRow && defaultRow.qmax !== null && Number(defaultRow.qmax) === 120;
  print(
    `\nPlan:` +
      `\n  1. coa_records: add ${RECORD_COLUMNS.length - before.newRec.length} column(s) (nullable, no default): ${RECORD_COLUMNS.filter(([c]) => !before.newRec.includes(c)).map(([c, t]) => `${c} ${t}`).join(", ") || "none"}` +
      `\n  2. coa_laboratories: ${before.newLab.length ? "date_order already present" : "add date_order TEXT (nullable) + CHECK MDY/DMY"}` +
      `\n  3. tables: ${TABLES.map(([t]) => `${t} ${before.has(t) ? "(exists)" : "(create)"}`).join(", ")}` +
      `\n  4. quantity policy (owner, Section 11): default criterion maximum ${policy ? "120 → none (NULL)" : defaultRow ? `left as is (holds ${defaultRow.qmax ?? "none"}, not the original 120)` : "— no default row"}` +
      `\n  Product-specific criteria holding a maximum (NOT changed — owner review): ${productMax.length ? productMax.map((c) => `${c.product_slug} ${c.qmin ?? "—"}–${c.qmax}%`).join("; ") : "none"}` +
      `\n  Legacy records converted: NONE. Records published/approved/hidden: NONE. Inventory, orders, vc_lot_update, lot_certificate_alerts: NOT touched.`
  );
  showReview(await maximumReview(sql, before), policy, print);
  if (!apply) { print("\nDry run: nothing executed. Re-run with --apply."); return { before, applied: false }; }

  const now = new Date().toISOString();
  const stmts = [
    ...RECORD_COLUMNS.map(([c, t]) => sql.query(`ALTER TABLE coa_records ADD COLUMN IF NOT EXISTS ${c} ${t}`)),
    ...LAB_COLUMNS.map(([c, t]) => sql.query(`ALTER TABLE coa_laboratories ADD COLUMN IF NOT EXISTS ${c} ${t}`)),
    ...CONSTRAINTS.map(([t, name, def]) => sql.query(`DO $m$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${name}') THEN ALTER TABLE ${t} ADD CONSTRAINT ${name} ${def}; END IF; END $m$`)),
    ...TABLES.map(([, ddl]) => sql.query(ddl)),
    sql.query(`UPDATE coa_acceptance_criteria SET quantity_max_percent = NULL, updated_at = $1, updated_by = '${POLICY_BY}' WHERE product_slug = '*' AND quantity_max_percent = 120`, [now]),
  ];
  if (failAfterStatements !== null) stmts.splice(failAfterStatements, 0, sql.query("SELECT 1/0"));
  await sql.transaction(stmts);
  const after = await state(sql);
  show("AFTER", after, print);
  const problems = [];
  for (const k of Object.keys(before.fp)) if (after.fp[k] !== before.fp[k]) problems.push(`${k} changed`);
  if (JSON.stringify(after.counts) !== JSON.stringify(before.counts)) problems.push("record counts/states changed");
  if (after.newRec.length !== RECORD_COLUMNS.length || after.newLab.length !== LAB_COLUMNS.length || TABLES.some(([t]) => !after.has(t))) problems.push("schema incomplete");
  const afterDefault = after.criteria.find((c) => c.product_slug === "*");
  if (policy && afterDefault?.qmax !== null) problems.push("default maximum not removed");
  if (!policy && defaultRow && afterDefault?.qmax !== defaultRow.qmax) problems.push("default maximum changed unexpectedly");
  for (const c of productMax) if (after.criteria.find((x) => x.product_slug === c.product_slug)?.qmax !== c.qmax) problems.push(`criteria ${c.product_slug} changed`);
  print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : `\nChecks passed: every pre-existing value of every certificate, lot, file, audit, revision, alert, laboratory, criterion (except the default maximum${policy ? ", removed per the owner's policy" : ""}), strength, product, blend composition, inventory lot, lot alert and order unchanged; vc_lot_update unchanged; ${productMax.length} product-specific maximum(s) listed for owner review.`);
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
    console.error("[coa-remediation] Failed:", err.message ?? err);
    process.exit(1);
  });
}
