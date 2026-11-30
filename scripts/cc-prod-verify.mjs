// READ-ONLY production check after the Certificate Connectivity deploy (Phases 1–5). One transaction opened READ ONLY
// (Postgres refuses any write in it), against the database in .env.local. Confirms both migrations are in place and
// that nothing in certificates, lots or alerts was changed by the deploy. Prints counts only; no customer data.
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";

config({ path: ".env.local", quiet: true });
const sql = neon(process.env.DATABASE_URL);
console.log("database host:", new URL(process.env.DATABASE_URL).hostname);
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  [PROD-CC] ${n}${d ? `  — ${d}` : ""}`); };

const [col, recs, fn, alerts, lots, idx] = await sql.transaction((tx) => [
  tx`SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = 'coa_records' AND column_name = 'strength_id'`,
  tx`SELECT r.lot_number, r.approval_status, r.public_visibility, r.published_at IS NOT NULL AS published, r.is_test, r.strength_id, s.sku
       FROM coa_records r LEFT JOIN product_strengths s ON s.id = r.strength_id`,
  tx`SELECT prosrc FROM pg_proc WHERE proname = 'vc_lot_update'`,
  tx`SELECT count(*)::int AS total, count(*) FILTER (WHERE acknowledged_at IS NULL)::int AS open FROM lot_certificate_alerts`,
  tx`SELECT count(*)::int AS total, count(*) FILTER (WHERE release_status = 'approved')::int AS released,
            count(*) FILTER (WHERE lot_code LIKE 'RECON-%')::int AS recon FROM inventory_lots`,
  tx`SELECT indexname FROM pg_indexes WHERE indexname IN ('coa_records_strength', 'lot_certificate_alerts_one_open') ORDER BY indexname`,
], { readOnly: true });

check("Phase 1: coa_records.strength_id present (text, nullable)", col[0]?.data_type === "text" && col[0]?.is_nullable === "YES");
check("indexes present (coa_records_strength, lot_certificate_alerts_one_open)", idx.length === 2, idx.map((i) => i.indexname).join(", "));
check(`certificate records unchanged: ${recs.length} record — the KPV 10mg TEST record, pending and hidden, linked to its strength`,
  recs.length === 1 && recs[0].is_test && recs[0].approval_status === "pending" && !recs[0].published && recs[0].sku === "KPV-10MG",
  JSON.stringify(recs.map((r) => ({ lot: r.lot_number, status: r.approval_status, vis: r.public_visibility, published: r.published, test: r.is_test, sku: r.sku }))));
check("Phase 5: vc_lot_update has the reconciliation and published-certificate rules", fn.length === 1 && /reconciliation lot/i.test(fn[0].prosrc) && /coa_records/.test(fn[0].prosrc));
check("Phase 5: no lot certificate alerts raised", alerts[0].total === 0, JSON.stringify(alerts[0]));
check("lots unchanged: none released", lots[0].released === 0, JSON.stringify(lots[0]));
console.log(`\n[PROD-CC] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
process.exit(fail ? 1 : 0);
