// Certificate data limits (Phase 1 Remediation, final corrections — Section 2). Pure; client-safe.
//
// These are RESOURCE protections, not data rules. They are set far above any genuine laboratory report (a 40-page PDF —
// extract.ts MAX_PDF_PAGES — can't come near them), and exceeding one is never handled by cutting data: the whole
// request is refused with a message naming the limit and what was submitted, and nothing is saved. Extraction applies
// the same limits and, if a PDF ever exceeded one, records none of that structure and says so (never part of it).
//
// Why each protection remains: every count bounds the JSON stored on one record (and re-sent by the editor on every
// save), the work of the assessment and validation that run on each read, and the request size; every text length
// bounds a single field the interface renders. Without them one request could store an arbitrarily large record.

export const LIMITS = {
  components: 100, // blend components per certificate (the largest catalog blend has 4)
  measurements: 1000, // purity or quantity results per certificate (components × vials)
  findings: 1000, // laboratory findings per certificate
  analytesPerFinding: 1000, // analytes under one finding (e.g. a full residual-solvents panel is ~60)
  requestBytes: 4 * 1024 * 1024, // one editor save (the platform accepts 4.5 MB request bodies)
} as const;

export const TEXT_LIMITS = {
  name: 300, printed: 500, result: 1000, method: 300, limit: 500, unit: 60, loq: 120, sample: 120, status: 120,
  footnote: 2000, source: 4000, note: 1000, statement: 1000,
} as const;
export type TextKind = keyof typeof TEXT_LIMITS;

export class LimitError extends Error {}

// A count over its limit → a LimitError naming both.
export function checkCount(what: string, count: number, limit: number) {
  if (count > limit) throw new LimitError(`${what}: ${count.toLocaleString("en-US")} submitted; the limit is ${limit.toLocaleString("en-US")}. Nothing was saved — no data was cut.`);
}

// Optional text, whitespace-normalised, REFUSED (not cut) when longer than its limit.
export function limitedText(v: unknown, kind: TextKind, what: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (s.length > TEXT_LIMITS[kind]) throw new LimitError(`${what} is ${s.length.toLocaleString("en-US")} characters; the limit is ${TEXT_LIMITS[kind].toLocaleString("en-US")}. Nothing was saved — no data was cut.`);
  return s;
}

// The structured parts of a record (as extracted or as submitted), checked against the same limits. Returns the first
// problem as a message, or null. Used by extraction so it never stores more than the editor could save again.
type Countable = {
  testResults?: { name?: string; analytes?: unknown[] | null }[] | null;
  purityData?: { measurements?: unknown[] } | null;
  quantityData?: { measurements?: unknown[]; components?: unknown[] } | null;
};
export function structuredLimitProblem(r: Countable): string | null {
  try {
    checkCount("Laboratory findings", r.testResults?.length ?? 0, LIMITS.findings);
    for (const [i, t] of (r.testResults ?? []).entries()) checkCount(`Analytes under finding ${i + 1} (${t.name ?? "unnamed"})`, t.analytes?.length ?? 0, LIMITS.analytesPerFinding);
    checkCount("Purity results", r.purityData?.measurements?.length ?? 0, LIMITS.measurements);
    checkCount("Measured quantity results", r.quantityData?.measurements?.length ?? 0, LIMITS.measurements);
    checkCount("Blend components", r.quantityData?.components?.length ?? 0, LIMITS.components);
    return null;
  } catch (e) {
    if (e instanceof LimitError) return e.message;
    throw e;
  }
}
