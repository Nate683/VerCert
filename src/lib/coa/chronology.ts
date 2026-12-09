import { lotOrderingAt, type CoaLot } from "./types";

// THE certificate chronology: current and historical lots for one product + strength, and the order of reports within
// a lot. Pure; client-safe. Every customer-facing surface and the administrative preview select through here
// (lib/coa/contract.ts); none has its own ordering rule.
//
// Rules (owner decisions 7–9, Phase 1):
// - A lot is ordered by its ordering date: the date its VeriCert lot number was FIRST entered (coa_lots.
//   first_uploaded_at — immutable), or, for a legitimate older lot entered late through Add Historical Lot, its
//   approved effective date (coa_lots.effective_ordering_at). Editing, correcting, retesting, unpublishing,
//   republishing, a later publication, lot metadata and inventory never move a lot.
// - Only published reports count (the caller passes published reports only — or, for an administrative preview, the
//   published set plus the record being previewed). A draft, synthetic or deleted report therefore can't displace the
//   current lot; when the current lot loses its last published report, the next lot becomes current automatically.
// - The newest lot with at least one published report is CURRENT; the rest are HISTORICAL, newest first. Equal dates
//   fall back to the lot number — deterministic, never an invented date.
// - Within a lot, reports are newest testing date first (the first one is the lot's default report — never an older,
//   more favourable one); ties and missing dates fall back to the issue date, then the laboratory report number, then
//   the record id.
// - Inventory, stock, FIFO, availability and catalog visibility play no part.

export type ChronoReport = {
  id: string;
  lotNumber: string;
  testedOn: string | null;
  issuedOn: string | null;
  labReportId: string | null;
  createdAt: string;
};

export type LotGroup<R> = {
  lotNumber: string;
  lotKey: string;
  firstUploadedAt: string;
  orderingAt: string;
  lot: CoaLot | null; // the chronology row (null only for a lot not yet recorded, e.g. a previewed draft)
  reports: (R & { testing: "original" | "retest" | null })[];
};

export const lotKey = (lot: string) => lot.trim().toUpperCase();

const desc = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");

export function orderReports<R extends ChronoReport>(reports: R[]): (R & { testing: "original" | "retest" | null })[] {
  const sorted = [...reports].sort(
    (a, b) =>
      desc(a.testedOn ?? a.issuedOn, b.testedOn ?? b.issuedOn) ||
      desc(a.issuedOn, b.issuedOn) ||
      (a.labReportId ?? "").localeCompare(b.labReportId ?? "") ||
      a.id.localeCompare(b.id)
  );
  // "Original testing" / "Retest" only where the dates support it: two or more reports, each with a date, and the
  // oldest date unique.
  const dated = sorted.map((r) => r.testedOn ?? r.issuedOn);
  const canLabel = sorted.length > 1 && dated.every(Boolean) && dated.filter((d) => d === dated[dated.length - 1]).length === 1;
  return sorted.map((r, i) => ({ ...r, testing: canLabel ? (i === sorted.length - 1 ? "original" : "retest") : null }));
}

export function groupLots<R extends ChronoReport>(reports: R[], lots: CoaLot[]): { current: LotGroup<R> | null; historical: LotGroup<R>[] } {
  const byLot = new Map<string, R[]>();
  for (const r of reports) {
    const k = lotKey(r.lotNumber);
    byLot.set(k, [...(byLot.get(k) ?? []), r]);
  }
  const known = new Map(lots.map((l) => [l.lotKey, l]));
  const groups: LotGroup<R>[] = [...byLot.entries()].map(([k, rs]) => {
    const lot = known.get(k) ?? null;
    // A lot with no chronology row (a previewed draft whose lot isn't recorded yet) falls back to its earliest record.
    const first = lot?.firstUploadedAt ?? rs.map((r) => r.createdAt).sort()[0];
    return {
      lotNumber: lot?.lotNumber ?? rs[0].lotNumber,
      lotKey: k,
      firstUploadedAt: first,
      orderingAt: lot ? lotOrderingAt(lot) : first,
      lot,
      reports: orderReports(rs),
    };
  });
  groups.sort((a, b) => b.orderingAt.localeCompare(a.orderingAt) || a.lotNumber.localeCompare(b.lotNumber));
  return { current: groups[0] ?? null, historical: groups.slice(1) };
}

// The 12-month browsing window over historical lots (owner decision 8). The current lot is always kept whatever its
// age; a historical lot stays in ordinary browsing when its ordering date is at or after `windowStart`
// (lib/coa/central-time.ts windowStartIso). Nothing is deleted: the rest stay reachable by exact lot number.
export function applyWindow<G extends { orderingAt: string }>(historical: G[], windowStart: string): { inWindow: G[]; older: G[] } {
  return { inWindow: historical.filter((g) => g.orderingAt >= windowStart), older: historical.filter((g) => g.orderingAt < windowStart) };
}
