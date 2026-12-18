import type { AcceptanceCriteria, CoaRecord, TestStatus } from "./types";
import { assessPurity, assessQuantity, purityOf, quantityOf, type PurityAssessment, type QuantityAssessment } from "./measurements";

// Release specifications and how a certificate is judged against them. Pure; client-safe.
//
// Criteria are per product (a product slug), falling back to the default row '*'. For applicable peptide products
// the default is: chromatographic purity ≥ 99.0%, measured active peptide quantity 100–120% of the labeled strength.
// A product can be marked "not applicable" (applies = false), e.g. bacteriostatic water, and can list further
// required tests. Methods and criteria are never assumed uniform across compounds — that is why they are per product.
//
// A result that is missing is never a pass. A result that can't be read unambiguously is "requires review".

export function criteriaFor(slug: string | null, all: AcceptanceCriteria[]): AcceptanceCriteria | null {
  return (slug ? all.find((c) => c.productSlug === slug) : undefined) ?? all.find((c) => c.productSlug === "*") ?? null;
}

// The labeled strength in milligrams, from a size label like "10mg", "10 mg" or "5MG". Blends ("5mg / 5mg") and
// anything else return null: their quantity has to be judged by a person.
export function labeledStrengthMg(sizeLabel: string | null): number | null {
  if (!sizeLabel) return null;
  const m = sizeLabel.trim().match(/^(\d+(?:\.\d+)?)\s*mg$/i);
  return m ? Number(m[1]) : null;
}

// A number from a printed result: "99.62%", "99.62 %", "10.84 mg", "10.84mg". Returns null for anything that is
// not exactly one number with an optional unit (e.g. "> 99%", "99.1–99.4", "see attached"), so a range or a
// qualifier is never silently turned into a figure.
export function parseResultNumber(printed: string | null, unit: "%" | "mg"): number | null {
  if (!printed) return null;
  const re = unit === "%" ? /^\s*(\d{1,3}(?:\.\d+)?)\s*%?\s*$/ : /^\s*(\d+(?:\.\d+)?)\s*(?:mg)?\s*$/i;
  const m = printed.match(re);
  return m ? Number(m[1]) : null;
}

export type CriterionCheck = {
  key: "purity" | "quantity" | string;
  label: string;
  status: TestStatus;
  detail: string;
};

// A strength label that names several amounts ("5mg / 5mg", "10mg+10mg") is a blend.
export const isBlendLabel = (sizeLabel: string | null) => Boolean(sizeLabel && /\d\s*mg\s*[/+&,]/i.test(sizeLabel));

// Required-test keys that mean the dedicated purity / quantity structures (they are judged once, by their own check).
const DEDICATED_KEYS: Record<string, "purity" | "quantity"> = {
  purity: "purity", hplc_purity: "purity", chromatographic_purity: "purity", purity_hplc: "purity",
  quantity: "quantity", content: "quantity", peptide_content: "quantity", measured_quantity: "quantity", assay: "quantity", peptide_quantity: "quantity",
};

export type CriterionDetail = { purity: PurityAssessment | null; quantity: QuantityAssessment | null };

// The two assessments (lib/coa/measurements.ts) for a record — shared by the criteria panel, the advisories, the
// extraction summary and the preview, so they can never disagree.
export function assessRecord(record: CoaRecord, criteria: AcceptanceCriteria | null, sizeLabel: string | null = record.sizeLabel): CriterionDetail {
  if (!criteria || !criteria.applies) return { purity: null, quantity: null };
  const q = quantityOf(record);
  const blend = q.components.length > 1 || isBlendLabel(sizeLabel);
  const purity = criteria.minPurityPercent !== null ? assessPurity(purityOf(record), Number(criteria.minPurityPercent), blend) : null;
  const quantity = criteria.quantityMinPercent !== null || criteria.quantityMaxPercent !== null
    ? assessQuantity(q, { single: blend ? null : labeledStrengthMg(sizeLabel), isBlend: blend }, criteria.quantityMinPercent !== null ? Number(criteria.quantityMinPercent) : 0, criteria.quantityMaxPercent !== null ? Number(criteria.quantityMaxPercent) : null)
    : null;
  return { purity, quantity };
}

// How the certificate measures up. Every check has a status; nothing missing ever reads as passed, and nothing merely
// not located reads as "not performed" (only the laboratory's own printed statement is).
// `sizeLabel` is the strength's CURRENT label (resolved through its permanent id); the record's stored label is the fallback.
//
// Remediation (owner policy, Section 11): measured quantity has a MINIMUM only (100% of the labeled strength); a
// product-specific maximum stored before that policy is reported for the owner's review, never as a failure. Every
// component and every sample is judged on its own; qualified results are intervals (lib/coa/measurements.ts).
export function evaluateCriteria(record: CoaRecord, criteria: AcceptanceCriteria | null, sizeLabel: string | null = record.sizeLabel): CriterionCheck[] {
  const checks: CriterionCheck[] = [];
  if (!criteria || !criteria.applies) return checks;
  const a = assessRecord(record, criteria, sizeLabel);
  if (a.purity) checks.push({ key: "purity", label: "Chromatographic purity", status: a.purity.status, detail: a.purity.detail });
  if (a.quantity) {
    const min = criteria.quantityMinPercent !== null ? `≥ ${Number(criteria.quantityMinPercent)}% of the labeled quantity` : "no minimum set";
    checks.push({ key: "quantity", label: "Measured quantity", status: a.quantity.status, detail: `${a.quantity.detail} (required ${min}; no maximum)` });
  }

  for (const key of criteria.requiredTests) {
    // "purity" / "quantity" listed as required tests are the dedicated checks above — one check, one message.
    const dedicated = DEDICATED_KEYS[key];
    if (dedicated) {
      if (checks.some((c) => c.key === dedicated)) continue;
      // Required, but no criterion is configured for it: a presence check only (never a pass).
      const d = dedicated === "purity" ? purityOf(record) : quantityOf(record);
      const label = dedicated === "purity" ? "Chromatographic purity" : "Measured quantity";
      if (d.measurements.length) checks.push({ key: dedicated, label, status: "requires_review", detail: `Required for this product: ${d.measurements.map((m) => m.printed).join(", ")} recorded; no acceptance criterion is set — review it.` });
      else if (d.notPerformed) checks.push({ key: dedicated, label, status: "not_performed", detail: `The laboratory reports: "${d.notPerformed.printed}".` });
      else checks.push({ key: dedicated, label, status: "requires_review", detail: "Required for this product — not located on the certificate by extraction and not entered. Check the PDF." });
      continue;
    }
    const t = record.testResults.find((r) => r.key === key || r.definitionId === key);
    const label = t?.name ?? key;
    if (!t) checks.push({ key, label, status: "requires_review", detail: "Required for this product — not located on the certificate by extraction and not entered. Check the PDF; if the laboratory states it was not performed, record it as not performed." });
    else checks.push({ key, label, status: t.status, detail: t.result ? `Reported: ${t.result}` : (t.analytes?.length ? `Reported per analyte (${t.analytes.length}).` : "No result recorded.") });
  }
  return checks;
}
