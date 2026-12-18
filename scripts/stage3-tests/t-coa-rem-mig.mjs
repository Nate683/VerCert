// LOCAL ONLY (127.0.0.1:5491 disposable test Postgres). Phase 1 Remediation migration (scripts/coa-remediation.mjs):
// preconditions, dry run writes nothing, a failing statement leaves nothing behind (one transaction), apply adds only the
// remediation schema and keeps every existing value, the owner's quantity policy touches ONLY the default criterion's
// original 120% maximum, product-specific maxima are listed (never changed), legacy blend quantities are listed (never
// converted), constraints refuse unsafe values, idempotent re-run, rollback refused while remediation data exists, clean
// rollback otherwise (restoring the default maximum only if this script removed it), re-apply.
// Run from the test environment on a fresh snap_p1 (= everything production has after Phase 1).
import pg from "pg";
import { randomUUID } from "crypto";
const { run, RECORD_COLUMNS } = await import("file:///C:/Users/NateR/OneDrive/Desktop/VeriCert/scripts/coa-remediation.mjs");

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
const check = (n, ok, d = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  [REM-MIG] ${n}${d ? `  — ${d}` : ""}`); };
const colsOf = async (t) => (await q("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [t])).map((r) => r.column_name);
const tableExists = async (t) => (await q("SELECT 1 FROM information_schema.tables WHERE table_name = $1", [t])).length > 0;
const schemaState = async () => {
  const rc = await colsOf("coa_records"), lc = await colsOf("coa_laboratories");
  return {
    rec: RECORD_COLUMNS.filter(([c]) => rc.includes(c)).length, lab: lc.includes("date_order"),
    defs: await tableExists("coa_test_definitions"), aliases: await tableExists("coa_test_aliases"),
  };
};
const everything = async () => (await q(`SELECT md5(
    (SELECT coalesce(string_agg(to_jsonb(r)::text, '|' ORDER BY id), '') FROM coa_records r) ||
    (SELECT coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY product_slug), '') FROM coa_acceptance_criteria x) ||
    (SELECT coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '') FROM coa_laboratories x) ||
    (SELECT coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '') FROM coa_lots x) ||
    (SELECT coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '') FROM coa_revisions x) ||
    (SELECT coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY id), '') FROM coa_audit x)) AS fp`))[0].fp;
const logs = [];
const capture = (s) => logs.push(s);

// --- Legacy fixture data (disposable): a single-compound record with a legacy quantity, a BLEND record with a legacy
// single quantity (must be listed, never converted), a product-specific criterion holding a maximum (owner review).
const tag = randomUUID().slice(0, 6).toUpperCase();
const blend = (await q(`SELECT b.blend_strength_id AS id, s.product_slug, s.label FROM blend_components b JOIN product_strengths s ON s.id = b.blend_strength_id
                         GROUP BY b.blend_strength_id, s.product_slug, s.label HAVING count(*) > 1 ORDER BY b.blend_strength_id LIMIT 1`))[0];
const single = (await q("SELECT id, product_slug, label FROM product_strengths s WHERE active AND NOT EXISTS (SELECT 1 FROM blend_components b WHERE b.blend_strength_id = s.id) ORDER BY sku LIMIT 1"))[0];
check("fixture: the catalog copy has a structured blend composition and a single-compound strength", Boolean(blend && single), `blend ${blend?.product_slug} ${blend?.label}; single ${single?.product_slug} ${single?.label}`);
const rec = async (lot, s, quantity) => {
  const id = randomUUID();
  await q(`INSERT INTO coa_records (id, lot_number, strength_id, product_slug, size_label, lab_report_id, quantity_result, quantity_mg, purity_result, is_test, created_at, created_by, updated_at, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, '>99.50%', TRUE, now()::text, 'local-test', now()::text, 'local-test')`, [id, lot, s.id, s.product_slug, s.label, `R-${tag}`, quantity]);
  return id;
};
const singleId = await rec(`SGL-${tag}`, single, "10.84 mg");
const blendId = await rec(`BLD-${tag}`, blend, "18.79 mg");
const SLUG = `rem-test-${tag.toLowerCase()}`;
await q("INSERT INTO coa_acceptance_criteria (product_slug, applies, min_purity_percent, quantity_min_percent, quantity_max_percent, required_tests, updated_at, updated_by) VALUES ($1, TRUE, 99, 100, 130, '{}', now()::text, 'local-test')", [SLUG]);
const defaultBefore = (await q("SELECT quantity_max_percent::text AS m FROM coa_acceptance_criteria WHERE product_slug = '*'"))[0];
check("fixture: the default criterion holds the original 120% maximum", defaultBefore?.m === "120");

// --- Preconditions: the Phase 1 schema missing → STOP, nothing changed.
{
  const fake = (strings) => Promise.resolve([...["coa_records", "coa_lots", "coa_files", "coa_audit", "coa_revisions", "coa_inventory_alerts", "coa_laboratories", "coa_acceptance_criteria", "product_strengths", "products"].map((t) => ({ table_name: t }))]);
  fake.query = async (t) => (/information_schema\.columns/.test(t) ? [{ column_name: "id" }] : []);
  const out = await run(fake, { log: capture });
  check("precondition: Phase 1 schema missing → STOP, nothing applied", out.applied === false && out.problems?.[0] === "preconditions" && logs.some((l) => /Phase 1 certificate schema is missing/.test(l)));
}

// --- Dry run.
const fp0 = await everything();
logs.length = 0;
const dry = await run(sql, { log: capture });
const s0 = await schemaState();
check("dry run: applied = false", dry.applied === false);
check("dry run: no column or table created", s0.rec === 0 && !s0.lab && !s0.defs && !s0.aliases, JSON.stringify(s0));
check("dry run: every existing value unchanged (records, criteria, labs, lots, revisions, audit)", (await everything()) === fp0);
check("dry run plan: default maximum 120 → none", logs.some((l) => /default criterion maximum 120 → none/.test(l)));
check("dry run plan: the product-specific maximum is listed for owner review, not changed", logs.some((l) => new RegExp(`owner review\\): ${SLUG} 100–130%`).test(l)));
check("dry run state: the legacy BLEND quantity is listed (left as is), the single-compound one is not", logs.some((l) => l.includes(`BLD-${tag}`) && l.includes("18.79 mg")) && !logs.some((l) => /BLEND strength/.test(l) && l.includes(`SGL-${tag}`)));
check("dry run plan: legacy records converted: NONE", logs.some((l) => /Legacy records converted: NONE/.test(l)));

// --- One transaction: a failing statement after the first changes leaves nothing behind.
for (const at of [1, 6, 9]) {
  let threw = false;
  try { await run(sql, { apply: true, log: () => {}, failAfterStatements: at }); } catch { threw = true; }
  const s = await schemaState();
  check(`atomic: failure injected at statement ${at} → nothing applied`, threw && s.rec === 0 && !s.lab && !s.defs && !s.aliases && (await everything()) === fp0);
}

// --- Apply.
logs.length = 0;
const ap = await run(sql, { apply: true, log: capture });
const s1 = await schemaState();
check("apply: no check problems", ap.applied && ap.problems.length === 0, ap.problems?.join("; "));
check("apply: 3 record columns, laboratories.date_order, both tables", s1.rec === 3 && s1.lab && s1.defs && s1.aliases, JSON.stringify(s1));
const crit = await q("SELECT product_slug, quantity_min_percent::text AS mn, quantity_max_percent::text AS mx, min_purity_percent::text AS p, updated_by FROM coa_acceptance_criteria WHERE product_slug IN ('*', $1) ORDER BY product_slug", [SLUG]);
check("apply: default criterion maximum removed (minimum 100% kept, purity 99 kept)", crit[0].mx === null && Number(crit[0].mn) === 100 && Number(crit[0].p) === 99 && crit[0].updated_by === "script:coa-remediation", JSON.stringify(crit[0]));
check("apply: the product-specific maximum is untouched", crit[1].mx === "130" && crit[1].updated_by === "local-test");
const recs = await q("SELECT id, quantity_result, purity_result, quantity_data, purity_data, removed_items FROM coa_records WHERE id IN ($1, $2)", [singleId, blendId]);
check("apply: legacy quantity/purity values kept exactly; new structured columns NULL (nothing converted)", recs.length === 2 && recs.every((r) => r.quantity_data === null && r.purity_data === null && r.removed_items === null && r.purity_result === ">99.50%") && recs.find((r) => r.id === blendId).quantity_result === "18.79 mg");
check("apply: summary line 'Checks passed' with 1 maximum listed for review", logs.some((l) => /Checks passed: .*1 product-specific maximum\(s\) listed for owner review/.test(l)));

// --- Constraints refuse unsafe values.
const refused = async (text, params) => { try { await q(text, params); return false; } catch { return true; } };
const lab = (await q("SELECT id FROM coa_laboratories ORDER BY id LIMIT 1"))[0];
if (lab) {
  check("constraint: date_order 'YMD' refused", await refused("UPDATE coa_laboratories SET date_order = 'YMD' WHERE id = $1", [lab.id]));
  check("constraint: date_order 'MDY' accepted", !(await refused("UPDATE coa_laboratories SET date_order = 'MDY' WHERE id = $1", [lab.id])));
  await q("UPDATE coa_laboratories SET date_order = NULL WHERE id = $1", [lab.id]);
}
const def = (id, name, cat = "contaminants", fmt = "qualitative") => q("INSERT INTO coa_test_definitions (id, name, name_key, category, result_format, created_at, created_by, updated_at, updated_by) VALUES ($1, $2, lower($2), $3, $4, now()::text, 't', now()::text, 't')", [id, name, cat, fmt]);
check("constraint: a definition id not of the form custom_<slug> refused (built-in ids are code-owned)", await refused("INSERT INTO coa_test_definitions (id, name, name_key, category, result_format, created_at, created_by, updated_at, updated_by) VALUES ('sterility', 'Sterility', 'x', 'microbiological', 'qualitative', 'n', 't', 'n', 't')"));
check("constraint: unknown category refused", await refused("INSERT INTO coa_test_definitions (id, name, name_key, category, result_format, created_at, created_by, updated_at, updated_by) VALUES ('custom_a', 'Aa', 'aa', 'astrology', 'qualitative', 'n', 't', 'n', 't')"));
check("constraint: unknown result format refused", await refused("INSERT INTO coa_test_definitions (id, name, name_key, category, result_format, created_at, created_by, updated_at, updated_by) VALUES ('custom_b', 'Bb', 'bb', 'physical', 'html', 'n', 't', 'n', 't')"));
await def("custom_osmolality", "Osmolality", "physical", "numeric");
check("constraint: a duplicate definition name (same name_key) refused", await refused("INSERT INTO coa_test_definitions (id, name, name_key, category, result_format, created_at, created_by, updated_at, updated_by) VALUES ('custom_osmolality2', 'OSMOLALITY', 'osmolality', 'physical', 'numeric', 'n', 't', 'n', 't')"));

// --- Idempotent re-run (with a definition recorded).
const fp1 = await everything();
const again = await run(sql, { apply: true, log: () => {} });
check("re-run: no problems, nothing changed", again.problems.length === 0 && (await everything()) === fp1);

// --- Rollback refused while remediation data exists.
logs.length = 0;
const rb1 = await run(sql, { rollback: true, log: capture });
check("rollback refused while a custom definition exists", rb1.applied === false && logs.some((l) => /STOP: remediation data has been recorded .*coa_test_definitions: 1/.test(l)));
check("refused rollback changed nothing", (await everything()) === fp1 && (await schemaState()).defs);
await q("DELETE FROM coa_test_definitions");
await q("UPDATE coa_records SET quantity_data = '{\"components\":[],\"measurements\":[]}'::jsonb WHERE id = $1", [singleId]);
const rb2 = await run(sql, { rollback: true, log: () => {} });
check("rollback refused while a record holds structured quantity data", rb2.applied === false);
await q("UPDATE coa_records SET quantity_data = NULL WHERE id = $1", [singleId]);

// --- Clean rollback.
const rb = await run(sql, { rollback: true, log: () => {} });
const s2 = await schemaState();
check("rollback: no problems", rb.applied && rb.problems.length === 0, rb.problems?.join("; "));
check("rollback: remediation schema removed", s2.rec === 0 && !s2.lab && !s2.defs && !s2.aliases, JSON.stringify(s2));
check("rollback: the default maximum restored to 120 (this script removed it, nobody saved since)", (await q("SELECT quantity_max_percent::text AS m FROM coa_acceptance_criteria WHERE product_slug = '*'"))[0].m === "120");
check("rollback: the product-specific maximum still untouched", (await q("SELECT quantity_max_percent::text AS m FROM coa_acceptance_criteria WHERE product_slug = $1", [SLUG]))[0].m === "130");

// --- Rollback never restores a maximum an administrator chose after the policy (re-apply, owner saves the row, roll back).
await run(sql, { apply: true, log: () => {} });
await q("UPDATE coa_acceptance_criteria SET updated_by = 'owner@example.test', updated_at = now()::text WHERE product_slug = '*'");
await run(sql, { rollback: true, log: () => {} });
check("rollback: a default row saved by an administrator after the policy keeps its value (no maximum re-imposed)", (await q("SELECT quantity_max_percent FROM coa_acceptance_criteria WHERE product_slug = '*'"))[0].quantity_max_percent === null);

// --- Re-apply (final state = what the app suites run on): with no 120 default left, the policy step is a no-op.
logs.length = 0;
const re = await run(sql, { apply: true, log: capture });
check("re-apply after rollback: no problems; schema complete", re.problems.length === 0 && (await schemaState()).rec === 3);
check("re-apply: the default maximum stays none and is reported as 'left as is'", logs.some((l) => /left as is \(holds none/.test(l)));

await q("DELETE FROM coa_records WHERE id IN ($1, $2)", [singleId, blendId]);
await q("DELETE FROM coa_acceptance_criteria WHERE product_slug = $1", [SLUG]);
await pool.end();
console.log(`\n[REM-MIG] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
process.exit(fail ? 1 : 0);
