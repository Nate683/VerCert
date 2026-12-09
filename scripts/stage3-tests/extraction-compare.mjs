// LOCAL ONLY — Phase 1 §14.8 evidence: the field-level extraction comparison, BEFORE (src/lib/coa/extract.ts as committed
// at 1b58a39) and AFTER (the working tree), on the synthetic fixtures in coa-fixtures.mjs. Rules path and the AI-candidate
// gate (mocked AI proposals — no external service is called). Prints a Markdown table. Writes only a temporary copy of
// the old extractor next to this script (extract-before.ts), which it deletes afterwards.
//   node --import ./ts-hooks.mjs extraction-compare.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REPO } from "./ts-hooks.mjs";
import { FULL, LINES, FAILED, AI_TRAPS } from "./coa-fixtures.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const beforePath = `${here}extract-before.ts`;
const old = execFileSync("git", ["-C", REPO, "show", "1b58a39:src/lib/coa/extract.ts"], { encoding: "utf8" })
  .replace(/from "\.\/types"/g, `from "${pathToFileURL(`${REPO}/src/lib/coa/types.ts`).href}"`);
fs.writeFileSync(beforePath, old);
try {
  const before = await import(pathToFileURL(beforePath).href);
  const after = await import("@/lib/coa/extract");
  const rules = (mod, fx) => mod.applyGate(fx.text, mod.proposeByRules(fx.text), "rules", null, 1, true);
  const cell = (v) => (v === undefined || v === null ? "—" : `\`${v}\``);
  const verdict = (got, want) => (want === null ? (got == null ? "correct (missing)" : "INCORRECT (should be empty)") : got == null ? "missing" : got === want ? "correct" : "INCORRECT");
  const rows = [];
  for (const fx of [FULL, LINES, FAILED]) {
    const b = rules(before, fx), a = rules(after, fx);
    for (const [field, want] of Object.entries(fx.expected)) {
      const rb = b.values[field] ?? null, ra = a.values[field] ?? null;
      const rej = a.report.rejected.find((r) => r.field === field || r.field.startsWith(field.replace(/[A-Z].*/, "")));
      rows.push(`| ${fx.name.split(" ")[0]} | ${field} | ${cell(want)} | ${cell(rb)} — ${verdict(rb, want)} | ${cell(ra)} — ${verdict(ra, want)} | ${ra === want ? (rb === want ? "unchanged" : "fixed") : rej ? `flagged: ${rej.reason}` : "see notes"} |`);
    }
    for (const [key, want] of Object.entries(fx.expectedTests)) {
      const tb = b.tests.find((t) => t.key === key), ta = a.tests.find((t) => t.key === key);
      const okB = tb && tb.result === want.result && tb.status === want.status;
      const okA = ta && Object.entries(want).every(([k, v]) => ta[k] === v);
      const desc = (t) => (t ? `\`${t.result}\` ${t.status}${t.limit ? `, limit \`${t.limit}\`` : ""}${t.unit ? `, ${t.numeric ?? ""} ${t.unit}` : ""}${t.qualifier ? `, qualifier ${t.qualifier}` : ""}` : "—");
      rows.push(`| ${fx.name.split(" ")[0]} | test: ${key} | \`${want.result}\` ${want.status}${want.limit ? `, limit \`${want.limit}\`` : ""} | ${desc(tb)} — ${okB ? "correct" : tb ? "partial/INCORRECT" : "missing"} | ${desc(ta)} — ${okA ? "correct" : ta ? "INCORRECT" : "missing"} | ${okA ? (okB ? "unchanged (now with structure)" : "fixed") : "see notes"} |`);
    }
  }
  const aiB = before.applyGate(AI_TRAPS.text, AI_TRAPS.proposal, "ai", "mock", 1, true);
  const aiA = after.applyGate(AI_TRAPS.text, AI_TRAPS.proposal, "ai", "mock", 1, true);
  for (const [field, p] of Object.entries(AI_TRAPS.proposal.fields)) {
    const rb = aiB.values[field] ?? null, ra = aiA.values[field] ?? null;
    const reason = aiA.report.rejected.find((r) => r.value === p.value)?.reason;
    const want = AI_TRAPS.expectAccepted[field] ?? null;
    rows.push(`| AI (mocked) | ${field} | ${cell(want)} | ${cell(rb)} — ${verdict(rb, want)} | ${cell(ra)} — ${verdict(ra, want)} | ${ra === want ? (rb === want ? "unchanged" : `fixed: ${reason ?? ""}`) : "see notes"} |`);
  }
  for (const t of AI_TRAPS.proposal.tests) {
    const key = t.name.toLowerCase().includes("metal") ? "heavy_metals" : "sterility";
    const want = key === "heavy_metals" ? null : t.result;
    const rb = aiB.tests.find((x) => x.key === key)?.result ?? null, ra = aiA.tests.find((x) => x.key === key)?.result ?? null;
    rows.push(`| AI (mocked) | test: ${key} | ${cell(want)} | ${cell(rb)} — ${verdict(rb, want)} | ${cell(ra)} — ${verdict(ra, want)} | ${ra === want && rb !== want ? "fixed: value only part of a longer number" : ra === want ? "unchanged" : "see notes"} |`);
  }
  console.log("| Document | Field | Expected document value | BEFORE (1b58a39) | AFTER (Phase 1) | Resolution |");
  console.log("|---|---|---|---|---|---|");
  for (const r of rows) console.log(r);
  const count = (s) => rows.filter((r) => r.split("|")[s].includes("— correct")).length;
  console.log(`\nBEFORE correct: ${count(4)} / ${rows.length} · AFTER correct: ${count(5)} / ${rows.length}`);
} finally {
  fs.rmSync(beforePath, { force: true });
}
