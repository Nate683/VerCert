import { criteriaFor, evaluateCriteria, type CriterionCheck } from "./criteria";
import type { AcceptanceCriteria, CoaRecord, PublicWarning, TestStatus } from "./types";

// Per-report data every customer-facing surface derives the same way (Phase 1 shared contract). Pure; client-safe.
// Only ever called on PUBLISHED records by the public paths (lib/coa/public.ts, lib/coa/contract.ts).

// Identifies one exact version of a published report: its PDF (SHA-256) and the moment that version was published.
// Publishing a correction changes both together (store.ts applyRevision), so a consumer holding a revision can tell
// that what it shows — findings, PDF, link — is stale.
export function revisionOf(r: Pick<CoaRecord, "fileSha" | "publishedAt" | "updatedAt">): string {
  const t = Date.parse(r.publishedAt ?? r.updatedAt);
  return `${(r.fileSha ?? "nofile").slice(0, 16)}.${Number.isNaN(t) ? "0" : t.toString(36)}`;
}

// Published warnings: a failed result the LABORATORY reported, and — separately — a result outside VeriCert's own
// acceptance criteria. Never merged, never softened by an administrator's acknowledgment (which changes nothing).
// Which test, of which report, and which kind — never the analytical value itself (Section 27.3): public verification
// data carries no purity, quantity or test result. The product page's projection has the values in its findings.
export function reportWarnings(r: CoaRecord, criteria: AcceptanceCriteria[], sizeLabel: string | null): PublicWarning[] {
  const out: PublicWarning[] = [];
  for (const t of r.testResults) if (t.status === "failed") out.push({ kind: "laboratory_failure", reportId: r.id, test: t.name });
  for (const c of evaluateCriteria(r, criteriaFor(r.productSlug, criteria), sizeLabel)) {
    if (c.status !== "failed") continue;
    if (r.testResults.some((t) => t.key === c.key && t.status === "failed")) continue; // already a laboratory failure
    out.push({ kind: "outside_criteria", reportId: r.id, test: c.label });
  }
  return out;
}

// The structured laboratory findings for the registered product page (Phase 3 presentation; Phase 1 data). Everything
// as printed, with the optional structured readings. The laboratory-reported status and VeriCert's acceptance-criteria
// judgment are separate fields. No provenance passages, notes or internal identifiers.
export type ReportFindings = {
  purity: { result: string | null; percent: number | null; acceptance: TestStatus | null };
  quantity: { result: string | null; mg: number | null; acceptance: TestStatus | null };
  appearance: string | null;
  tests: {
    key: string;
    name: string;
    method: string | null;
    result: string | null;
    numeric: number | null;
    unit: string | null;
    qualifier: string | null;
    limit: string | null;
    laboratoryStatus: TestStatus; // as reported (confirmed by the administrator) — never inferred from a blank
    reportedStatus: string | null; // the laboratory's own status word, as printed
    acceptance: TestStatus | null; // VeriCert acceptance criteria, when a criterion applies
  }[];
};

export function reportFindings(r: CoaRecord, criteria: AcceptanceCriteria[], sizeLabel: string | null): ReportFindings {
  const checks: CriterionCheck[] = evaluateCriteria(r, criteriaFor(r.productSlug, criteria), sizeLabel);
  const acc = (key: string) => checks.find((c) => c.key === key)?.status ?? null;
  return {
    purity: { result: r.purityResult, percent: r.purityPercent, acceptance: acc("purity") },
    quantity: { result: r.quantityResult, mg: r.quantityMg, acceptance: acc("quantity") },
    appearance: r.appearance,
    tests: r.testResults.map((t) => ({
      key: t.key,
      name: t.name,
      method: t.method ?? null,
      result: t.result ?? null,
      numeric: t.numeric ?? null,
      unit: t.unit ?? null,
      qualifier: t.qualifier ?? null,
      limit: t.limit ?? null,
      laboratoryStatus: t.status,
      reportedStatus: t.reportedStatus ?? null,
      acceptance: acc(t.key),
    })),
  };
}
