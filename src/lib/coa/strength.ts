// Strength identity (Phase 1 Remediation, final corrections — Section 3). Pure; client-safe.
//
// Compares the strength a laboratory document PRINTS with the catalog strength a record is associated with, by value —
// not by spelling — so "10.0 mg", "10 mg" and "10000 mcg" are the same strength, and "20 mg" against "5mg / 5mg" is a
// genuine conflict. A printed single amount that equals a blend's catalog total is compatible but is never split into
// components: component labeled quantities come only from the catalog's blend composition (or an administrator).

export type ParsedStrength = { parts: number[]; total: number }; // milligrams
export type StrengthComparison =
  | "same" // identical amounts (and, for a blend, the same parts)
  | "blend_total" // a single printed amount equal to the catalog blend's total — compatible, flagged, never split
  | "conflict" // a different strength
  | "unreadable"; // the printed text isn't a readable strength

const UNIT: Record<string, number> = { mg: 1, g: 1000, mcg: 0.001, "µg": 0.001, ug: 0.001 };
const AMOUNT = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g)(?![a-z])/gi;

// Every amount with a unit, in order ("CJC 5 mg / Ipa 5 mg" → [5, 5]; "10000 mcg" → [10]). null when there is none or
// when a separator-delimited part carries no amount (a strength we can't read whole is not read at all).
export function parseStrength(text: string | null | undefined): ParsedStrength | null {
  if (!text) return null;
  // "1,000 mcg": a thousands separator, not a decimal comma.
  const plain = text.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");
  const segments = plain.split(/\s*(?:\/|\+|&|,(?!\d)|\band\b)\s*/i).filter((s) => s.trim());
  const parts: number[] = [];
  for (const seg of segments) {
    const found = [...seg.matchAll(AMOUNT)];
    if (found.length !== 1) return null;
    const [, n, u] = found[0];
    parts.push(Number(n.replace(",", ".")) * UNIT[u.toLowerCase()]);
  }
  if (!parts.length || parts.some((p) => !Number.isFinite(p) || p <= 0)) return null;
  return { parts, total: parts.reduce((a, b) => a + b, 0) };
}

const eq = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const sameParts = (a: number[], b: number[]) => {
  if (a.length !== b.length) return false;
  const x = [...a].sort((p, q) => p - q), y = [...b].sort((p, q) => p - q);
  return x.every((v, i) => eq(v, y[i]));
};

export function compareStrength(printed: string | null | undefined, catalogLabel: string | null | undefined): StrengthComparison {
  const p = parseStrength(printed);
  const c = parseStrength(catalogLabel);
  if (!p || !c) return "unreadable";
  if (sameParts(p.parts, c.parts)) return "same";
  if (p.parts.length === 1 && c.parts.length > 1 && eq(p.total, c.total)) return "blend_total";
  return "conflict";
}

// Whether a strength value is printed in the document text (whitespace and case ignored; a number is never matched inside
// a longer number: "10 mg" is not found in "110 mg"). The server uses it to accept an extraction correction only when
// the corrected strength is really on the PDF.
export function printedInDocument(value: string, documentText: string): boolean {
  // Any spacing between the value's characters ("10mg" ≈ "10 mg"), but line breaks and word boundaries are kept, so a
  // value at the end of one line never runs into the next line's first word.
  const chars = [...value.toLowerCase().replace(/\s+/g, "")];
  if (!chars.length) return false;
  const body = chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[ \\t]*");
  return new RegExp(`(?<![0-9.,])${body}(?![0-9a-zµ])`).test(documentText.toLowerCase());
}
