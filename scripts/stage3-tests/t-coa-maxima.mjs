// LOCAL ONLY — Phase 1 final owner-approved refinements, Decision 3 (minimum 100%, no maximum): the migration's
// READ-ONLY maximum-quantity review listing, and the authorized removal path for a legacy product-specific maximum.
// Runs against the local production build on :3300 and the local test Postgres (fresh snap_rem), via p1-app-one.sh:
//   SNAP=rem bash p1-app-one.sh rem3/maxima-run1.txt t-coa-maxima.mjs
// REPRESENTATIVE DATA, NOT PRODUCTION: snap_rem has no legacy maximum, so this suite SEEDS the legacy state the production
// dry run must detect — the original default maximum (120%) and a product-specific legacy maximum (KPV 100–125%) — and
// uploads representative fixture certificates. The production listing itself is UNVERIFIED (no production access).
//   M1  the dry run lists: the default maximum; product-specific maximums; affected products + strengths; proposed changes
//   M2  records requiring review: over a maximum (KPV 12.80 mg > 125% of 10 mg; blend 11.98 / 18.79 mg > 120% of 5 mg) and
//       a quantity it can't compare (no mg figure); NOT listed: within the maximum (Certificate A 11.05–11.32 mg of 10 mg
//       under 125%; BPC-157 10.62 mg of 10 mg under 120%)
//   M3  the dry run writes nothing (criteria and records byte-identical before / after); minimums and purity untouched
//   M4  authorized removal through Settings (the route the Settings screen uses): ONLY the maximum is removed, every other
//       criterion value unchanged, audited; a maximum can't be put back; the default row is untouched
//   M5  after removal the dry run lists no product-specific maximum and no longer lists the KPV records
import { spawnSync } from "child_process";
import { randomUUID } from "crypto";
import pg from "pg";
import { positionedPdf, CERT_A_PAGES, CERT_B_PAGES } from "./rem-fixtures.mjs";

const BASE = "http://localhost:3300";
const E = "C:/Users/NateR/vericert-test-env";
const pool = new pg.Pool({ host: "127.0.0.1", port: 5491, user: "demo", password: "demo", database: "demo", max: 3 });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
let pass = 0, fail = 0; const failures = [];
const check = (n, ok, d = "") => { if (ok) pass++; else { fail++; failures.push(n); } console.log(`${ok ? "PASS" : "FAIL"}  [MAXIMA] ${n}${d ? `  — ${String(d).slice(0, 400)}` : ""}`); };
const enc = new TextEncoder();
async function sign(v) { const d = await crypto.subtle.digest("SHA-256", enc.encode("demo-session-secret")); const k = await crypto.subtle.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Buffer.from(await crypto.subtle.sign("HMAC", k, enc.encode(v))).toString("hex"); }
async function token(p) { const s = `${p}.${Date.now() + 3600_000}`; return `${s}.${await sign(s)}`; }
const COOKIE = `vericert_customer_session=${await token(`demo-command~2fa~${Date.now()}`)}`;
async function api(p, { method = "GET", body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), Cookie: COOKIE }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data, text };
}
const upload = async (pdf) => { const f = new FormData(); f.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf"); f.set("mode", "new_lot"); const r = await api("/api/executive/certificates", { method: "POST", form: f }); if (r.status !== 201) throw new Error(r.text); return r.data.record; };
// The migration script exactly as it would be run, through local.sh (which refuses unless DATABASE_URL is the local test
// host; the network guard is preloaded). Dry run only — never --apply here.
const dryRun = () => {
  const r = spawnSync("bash", [`${E}/local.sh`, "node", "scripts/coa-remediation.mjs"], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};
const fpCriteria = async () => (await one("SELECT md5(coalesce(string_agg(to_jsonb(c)::text, '|' ORDER BY product_slug), '')) AS h FROM coa_acceptance_criteria c")).h;
const fpRecords = async () => (await one("SELECT md5(coalesce(string_agg(to_jsonb(r)::text, '|' ORDER BY id), '')) AS h FROM coa_records r")).h;

await q("DELETE FROM rate_limits");
const tag = randomUUID().slice(0, 4).toUpperCase();
// --- seed the LEGACY state (representative of what production may hold before the migration) ---------------------
await q("UPDATE coa_acceptance_criteria SET quantity_max_percent = 120, updated_by = 'legacy-fixture' WHERE product_slug = '*'");
await q("INSERT INTO coa_acceptance_criteria (product_slug, applies, min_purity_percent, quantity_min_percent, quantity_max_percent, required_tests, updated_at, updated_by) VALUES ('kpv', true, 99.5, 100, 125, ARRAY['heavy_metals']::text[], now(), 'legacy-fixture') ON CONFLICT (product_slug) DO UPDATE SET applies = true, min_purity_percent = 99.5, quantity_min_percent = 100, quantity_max_percent = 125, required_tests = ARRAY['heavy_metals']::text[], updated_by = 'legacy-fixture'");
const page = (report, lot, sample, amount, rows) => [[
  [[40, `Harbor Analytical ${tag}`, 12], [400, "CERTIFICATE OF ANALYSIS", 10]], { gap: 6 },
  [[40, "Report #:"], [120, report]], [[40, "Date Released:"], [120, "December 1, 2026"]], [[40, "Sample:"], [120, sample]],
  [[40, "Lot #:"], [120, lot]], [[40, "Amount:"], [120, amount]], { gap: 10 }, [[40, "Test"], [200, "Method"], [330, "Result"]], ...rows]];
const A = await upload(positionedPdf(CERT_A_PAGES, `MX-A-${tag}`));
const K1 = await upload(positionedPdf(page(`MX-${tag}-K1`, `MXK1-${tag}`, "KPV", "10 mg", [[[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.70%"]], [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "12.80 mg"]]]), `MX-K1-${tag}`));
const K2 = await upload(positionedPdf(page(`MX-${tag}-K2`, `MXK2-${tag}`, "KPV", "10 mg", [[[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.70%"]], [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "103.4% of label"]]]), `MX-K2-${tag}`));
const S = await upload(positionedPdf(page(`MX-${tag}-S`, `MXS-${tag}`, "BPC-157", "10 mg", [[[40, "Purity"], [200, "HPLC-UV/VIS"], [330, "99.60%"]], [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "10.62 mg"]]]), `MX-S-${tag}`));
const B = await upload(positionedPdf(CERT_B_PAGES, `MX-B-${tag}`));
const BLEND = await one("SELECT id FROM product_strengths WHERE product_slug = 'cjc-1295-ipamorelin-blend' AND active ORDER BY position LIMIT 1");
if (B.strengthId !== BLEND.id) await api(`/api/executive/certificates/${B.id}`, { method: "PATCH", body: { fields: { strengthId: BLEND.id } } });
check("SETUP: five representative records uploaded (A, K1, K2, S, B)", [A, K1, K2, S, B].every((r) => r?.id) && A.productSlug === "kpv" && K1.productSlug === "kpv" && S.productSlug === "bpc-157", [A, K1, K2, S, B].map((r) => `${r.productSlug}/${r.sizeLabel}`).join(" "));

// --- M1–M3: the dry run ---------------------------------------------------------------------------------------------
const c0 = await fpCriteria(), r0 = await fpRecords();
const d1 = dryRun();
const out = d1.out;
console.log("----- DRY RUN OUTPUT (1) -----\n" + out.split("\n").filter((l) => !/fingerprints:/.test(l)).join("\n") + "\n----- end -----");
const sect = (n) => (out.split("\n").find((l) => l.trim().startsWith(`${n}.`) && out.indexOf(l) > out.indexOf("Maximum-quantity review")) ?? "");
const reviewBlock = out.slice(out.indexOf("5. records requiring administrator review"));
check("M1: the dry run ran against the LOCAL test database and exited 0", d1.code === 0 && /database host: db\.demo\.invalid/.test(out), `exit ${d1.code}`);
check("M1: 1. the default maximum (120%) is listed", /1\. default maximum: 120%/.test(out), sect(1));
check("M1: 2. the product-specific maximum (kpv 100–125%) is listed with who set it", /2\. product-specific maximums: kpv 100–125% \(set by legacy-fixture\)/.test(out), sect(2));
check("M1: 3. affected products with their strengths — kpv under its own maximum, with KPV-10MG", /under its own maximum: kpv \[10mg KPV-10MG/.test(out));
check("M1: 3. …and the products under the default maximum, with strengths (bpc-157, the blend)", /under the default maximum \(\d+ product\(s\)\):.*bpc-157 \[10mg BPC-157-10MG/.test(out) && /cjc-1295-ipamorelin-blend \[5mg \/ 5mg/.test(out) && !/under the default maximum[^\n]*\bkpv \[/.test(out));
check("M1: 4. proposed: default 120% → none (applied by --apply)", /default: 120% → none — applied by --apply/.test(out));
check("M1: 4. proposed: kpv 125% → none PROPOSED, NOT applied by this script (Settings, after review); other values unchanged", /kpv: 125% → none — PROPOSED, NOT applied by this script.*minimum 100%, purity ≥ 99\.5% and required tests unchanged/.test(out));
check("M2: K1 (12.80 mg > 125% of 10 mg, product-specific) requires review", reviewBlock.includes(K1.id) && /12\.8 mg above 125% of the smallest labeled amount 10 mg \(product-specific maximum 125%\)/.test(reviewBlock));
check("M2: K2 (quantity with no mg figure) requires review — compared by hand", reviewBlock.includes(K2.id) && /without an mg figure/.test(reviewBlock));
check("M2: B blend (11.98 and 18.79 mg > 120% of 5 mg, default) requires review", reviewBlock.includes(B.id) && /11\.98, 18\.79 mg above 120% of the smallest labeled amount 5 mg \(default maximum 120%\)/.test(reviewBlock));
check("M2: Certificate A (11.05–11.32 mg of 10 mg, within 125%) is NOT listed", !reviewBlock.includes(A.id));
check("M2: BPC-157 10.62 mg of 10 mg (within 120%) is NOT listed", !reviewBlock.includes(S.id));
check("M3: the dry run wrote nothing (criteria and records byte-identical) and says so", (await fpCriteria()) === c0 && (await fpRecords()) === r0 && /Dry run: nothing executed/.test(out));

// --- M4: the authorized removal (the request the Settings screen sends: every stored value, maximum cleared) ----------
const kBefore = await one("SELECT applies, min_purity_percent::text AS mp, quantity_min_percent::text AS qmin, quantity_max_percent::text AS qmax, required_tests FROM coa_acceptance_criteria WHERE product_slug = 'kpv'");
const dBefore = await one("SELECT to_jsonb(c)::text AS j FROM coa_acceptance_criteria c WHERE product_slug = '*'");
const auditBefore = Number((await one("SELECT count(*)::int AS n FROM coa_audit WHERE action = 'criteria_saved'")).n);
const keep = await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: kBefore.mp, quantityMinPercent: kBefore.qmin, quantityMaxPercent: kBefore.qmax, requiredTests: kBefore.required_tests } });
check("M4: keeping the legacy maximum unchanged is allowed (the owner may keep it)", keep.status === 200, keep.text.slice(0, 200));
const raise = await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: kBefore.mp, quantityMinPercent: kBefore.qmin, quantityMaxPercent: 130, requiredTests: kBefore.required_tests } });
check("M4: changing it to another maximum (130%) is refused — a maximum can't be set", raise.status === 400 && /minimum only/.test(raise.data?.error ?? ""), raise.data?.error);
const rm = await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: kBefore.mp, quantityMinPercent: kBefore.qmin, quantityMaxPercent: "", requiredTests: kBefore.required_tests } });
const kAfter = await one("SELECT applies, min_purity_percent::text AS mp, quantity_min_percent::text AS qmin, quantity_max_percent::text AS qmax, required_tests FROM coa_acceptance_criteria WHERE product_slug = 'kpv'");
check("M4: the removal is accepted", rm.status === 200, rm.text.slice(0, 200));
check("M4: ONLY the maximum changed (applies, minimum purity 99.5, minimum 100%, required tests unchanged)", kAfter.qmax === null && kAfter.applies === kBefore.applies && kAfter.mp === kBefore.mp && kAfter.qmin === kBefore.qmin && JSON.stringify(kAfter.required_tests) === JSON.stringify(kBefore.required_tests), JSON.stringify({ kBefore, kAfter }));
check("M4: the change is audited (criteria_saved, by the signed-in administrator)", Number((await one("SELECT count(*)::int AS n FROM coa_audit WHERE action = 'criteria_saved'")).n) >= auditBefore + 2);
const putBack = await api("/api/executive/certificates/settings", { method: "POST", body: { kind: "criteria", productSlug: "kpv", applies: true, minPurityPercent: kBefore.mp, quantityMinPercent: kBefore.qmin, quantityMaxPercent: 125, requiredTests: kBefore.required_tests } });
check("M4: once removed, the maximum can't be put back", putBack.status === 400, putBack.data?.error);
check("M4: the default row is untouched by the product-specific removal", (await one("SELECT to_jsonb(c)::text AS j FROM coa_acceptance_criteria c WHERE product_slug = '*'")).j === dBefore.j);

// --- M5: the dry run after the removal --------------------------------------------------------------------------------
const d2 = dryRun();
const rb2 = d2.out.slice(d2.out.indexOf("5. records requiring administrator review"));
check("M5: no product-specific maximum is listed any more", /2\. product-specific maximums: none/.test(d2.out));
check("M5: the KPV records are no longer listed (kpv now has a minimum only); the blend still is (default not yet applied)", !rb2.includes(K1.id) && !rb2.includes(K2.id) && rb2.includes(B.id));
check("PRIVACY: nothing was published", Number((await one("SELECT count(*)::int AS n FROM coa_records WHERE id = ANY($1) AND published_at IS NOT NULL", [[A.id, K1.id, K2.id, S.id, B.id]])).n) === 0);

console.log(`\n[MAXIMA] ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (failures.length) console.log(`failures:\n- ${failures.join("\n- ")}`);
await pool.end();
process.exit(fail ? 1 : 0);
