// Certificate connectivity, Phase 1: the permanent strength ID on each certificate record. Additive only. Run against
// production only once the owner has approved, and BEFORE pushing the code that reads it.
//
//   node scripts/coa-strength-id.mjs           # dry run: prints the current state, every record's resolution and the plan
//   node scripts/coa-strength-id.mjs --apply   # applies everything below in one transaction
//
// What it does
// - coa_records: adds strength_id TEXT, NULLABLE, NO DEFAULT, REFERENCES product_strengths(id) ON DELETE RESTRICT,
//   plus an index. Existing rows keep every value; the new column starts NULL.
// - Backfill: strength_id is set ONLY where the record's product_slug + size_label match exactly one strength
//   (product_strengths has a unique (product_slug, label), so an exact match is at most one). No normalising, no
//   guessing: a record without an exact match keeps strength_id NULL and is listed individually for a decision.
//   Only NULL strength_id values are written; size_label, sku and every other column are left as they are.
// - Covers every record — draft, pending, rejected, published, deleted and test — so none is matched by name later.
// Nothing is published, approved, unhidden or deleted. product_strengths is read, never written. Safe to re-run.
import { pathToFileURL } from "url";

async function state(sql) {
  const hasCol = (await sql`SELECT 1 FROM information_schema.columns WHERE table_name = 'coa_records' AND column_name = 'strength_id'`).length > 0;
  const strip = hasCol ? " - 'strength_id'" : "";
  const [fp] = await sql.query(`
    SELECT
      (SELECT md5(coalesce(string_agg((to_jsonb(r)${strip})::text, '|' ORDER BY id), '')) FROM coa_records r) AS records,
      (SELECT md5(coalesce(string_agg(to_jsonb(s)::text, '|' ORDER BY id), '')) FROM product_strengths s) AS strengths,
      (SELECT md5(coalesce(string_agg(id || ':' || sha256 || ':' || size_bytes, '|' ORDER BY id), '')) FROM coa_files) AS files,
      (SELECT md5(coalesce(string_agg(to_jsonb(a)::text, '|' ORDER BY id), '')) FROM coa_audit a) AS audit,
      (SELECT md5(coalesce(string_agg(to_jsonb(l)::text, '|' ORDER BY id), '')) FROM coa_lots l) AS lots,
      (SELECT md5(coalesce(string_agg(to_jsonb(v)::text, '|' ORDER BY id), '')) FROM coa_revisions v) AS revisions,
      (SELECT md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '')) FROM coa_inventory_alerts x) AS alerts`);
  const [counts] = await sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE is_test)::int AS test,
           count(*) FILTER (WHERE approval_status = 'approved')::int AS approved,
           count(*) FILTER (WHERE public_visibility = 'public')::int AS public,
           count(*) FILTER (WHERE published_at IS NOT NULL AND deleted_at IS NULL AND NOT is_test)::int AS published,
           count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted
      FROM coa_records`;
  const records = await sql.query(`
    SELECT r.id, r.lot_number, r.product_slug, r.size_label, r.sku, r.is_test, r.approval_status, r.public_visibility,
           r.published_at IS NOT NULL AS published, r.deleted_at IS NOT NULL AS deleted,
           ${hasCol ? "r.strength_id" : "NULL::text AS strength_id"},
           (SELECT json_agg(json_build_object('id', s.id, 'label', s.label, 'sku', s.sku, 'active', s.active))
              FROM product_strengths s WHERE s.product_slug = r.product_slug AND s.label = r.size_label) AS exact,
           (SELECT json_agg(json_build_object('id', s.id, 'label', s.label, 'sku', s.sku, 'active', s.active) ORDER BY s.position)
              FROM product_strengths s WHERE s.product_slug = r.product_slug) AS product_strengths
      FROM coa_records r ORDER BY r.created_at, r.id`);
  return { hasCol, fp, counts, records };
}

function resolution(r) {
  if (r.strength_id) return { kind: "already", id: r.strength_id };
  if (!r.product_slug) return { kind: "unresolved", why: "no product on the record" };
  if (!r.size_label) return { kind: "unresolved", why: "no strength on the record" };
  const exact = r.exact ?? [];
  if (exact.length === 1) return { kind: "resolves", id: exact[0].id, strength: exact[0] };
  if (!r.product_strengths) return { kind: "unresolved", why: `product "${r.product_slug}" has no strengths (or doesn't exist)` };
  return { kind: "unresolved", why: `"${r.size_label}" is not exactly one of ${r.product_slug}'s strengths` };
}

function show(label, s, print) {
  print(`\n${label}`);
  print(`  strength_id column present: ${s.hasCol ? "yes" : "no"}`);
  print(`  coa_records: ${s.counts.total} total (${s.counts.test} test, ${s.counts.deleted} deleted), ${s.counts.approved} approved, ${s.counts.public} public, ${s.counts.published} published (not test, not deleted)`);
  print(`  fingerprints: records(excl. strength_id) ${s.fp.records} | strengths ${s.fp.strengths} | files ${s.fp.files} | audit ${s.fp.audit} | lots ${s.fp.lots} | revisions ${s.fp.revisions} | alerts ${s.fp.alerts}`);
  for (const r of s.records) {
    const res = resolution(r);
    const st = `${r.approval_status}/${r.public_visibility}${r.published ? "/published" : ""}${r.deleted ? "/DELETED" : ""}${r.is_test ? "/TEST" : ""}`;
    const head = `    ${r.id} · lot ${r.lot_number ?? "—"} · ${r.product_slug ?? "—"} "${r.size_label ?? "—"}" (sku ${r.sku ?? "—"}) · ${st}`;
    if (res.kind === "already") print(`${head}\n        strength_id already set: ${res.id}`);
    else if (res.kind === "resolves") print(`${head}\n        RESOLVES → ${res.strength.id} (${res.strength.label}, ${res.strength.sku}${res.strength.active ? "" : ", inactive"})`);
    else print(`${head}\n        DOES NOT RESOLVE: ${res.why}. Left NULL. Strengths of that product: ${(r.product_strengths ?? []).map((x) => `${x.label} ${x.sku} ${x.id}${x.active ? "" : " (inactive)"}`).join("; ") || "none"}`);
  }
}

export async function run(sql, { apply = false, log: print = console.log } = {}) {
  const before = await state(sql);
  show("BEFORE", before, print);
  const plan = before.records.map((r) => ({ r, res: resolution(r) }));
  const toSet = plan.filter((p) => p.res.kind === "resolves");
  const unresolved = plan.filter((p) => p.res.kind === "unresolved");
  print(
    `\nPlan:` +
      `\n  1. ${before.hasCol ? "(column exists — skipped)" : "ALTER TABLE coa_records ADD COLUMN strength_id TEXT REFERENCES product_strengths(id) ON DELETE RESTRICT  (nullable, no default)"}` +
      `\n  2. CREATE INDEX IF NOT EXISTS coa_records_strength ON coa_records (strength_id) WHERE strength_id IS NOT NULL` +
      `\n  3. backfill: ${toSet.length} record(s) get strength_id from an exact product + strength-name match; ${unresolved.length} left NULL (listed above); ` +
      `${plan.filter((p) => p.res.kind === "already").length} already set` +
      `\n  Existing values overwritten: NONE (only strength_id IS NULL rows, only the new column). Records published/approved/unhidden: NONE.`
  );
  if (!apply) {
    print("\nDry run: nothing executed. Re-run with --apply.");
    return { before, after: before, applied: false, resolved: toSet.length, unresolved: unresolved.length };
  }
  const stmts = [
    sql`ALTER TABLE coa_records ADD COLUMN IF NOT EXISTS strength_id TEXT REFERENCES product_strengths(id) ON DELETE RESTRICT`,
    sql`CREATE INDEX IF NOT EXISTS coa_records_strength ON coa_records (strength_id) WHERE strength_id IS NOT NULL`,
    ...toSet.map(({ r, res }) => sql`UPDATE coa_records SET strength_id = ${res.id}
                                      WHERE id = ${r.id} AND strength_id IS NULL AND product_slug = ${r.product_slug} AND size_label = ${r.size_label}`),
  ];
  await sql.transaction(stmts);
  const after = await state(sql);
  show("AFTER", after, print);
  const problems = [];
  for (const k of Object.keys(before.fp)) if (after.fp[k] !== before.fp[k]) problems.push(`${k} changed`);
  if (JSON.stringify(after.counts) !== JSON.stringify(before.counts)) problems.push("record counts/states changed");
  if (!after.hasCol) problems.push("column missing");
  for (const { r, res } of toSet) if (after.records.find((x) => x.id === r.id)?.strength_id !== res.id) problems.push(`${r.id} not backfilled`);
  for (const { r } of unresolved) if (after.records.find((x) => x.id === r.id)?.strength_id) problems.push(`${r.id} unexpectedly set`);
  print(problems.length ? `\nCHECK FAILED: ${problems.join("; ")}` : `\nChecks passed: every other column of every record, strengths, files, audit, lots, revisions and alerts unchanged; ${toSet.length} backfilled; ${unresolved.length} left NULL.`);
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
  run(neon(process.env.DATABASE_URL), { apply: process.argv.includes("--apply") }).catch((err) => {
    console.error("[coa-strength-id] Failed:", err.message ?? err);
    process.exit(1);
  });
}
