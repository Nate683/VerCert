import { listProducts } from "@/lib/products/store";
import { windowStartIso } from "./central-time";
import { groupLots, lotKey } from "./chronology";
import { getRecord, listLabs, listLots, listPublishedRecords, pendingRevision } from "./store";
import { buildGroups, type Searchable } from "./search";
import { includeTestRecords, publicGroupsForLot, publishedSearchables, searchableContext, toSearchable } from "./public";
import { merged } from "./admin";
import { linkConfirmed } from "./validate";
import type { CertificateGroup, CoaRecord } from "./types";

// Server-only. THE SHARED PUBLISHED-CERTIFICATE DATA CONTRACT (Phase 1, owner decisions 7–9, 15, 22).
//
// One selection for every customer-facing certificate experience — Verify Before You Buy, Every Lot Certified and the
// Product Detail Page — and for the administrative preview:
//   records:     listPublishedRecords (store.ts PUBLISHED_WHERE — approved + public + published_at, not deleted; never
//                synthetic in a built deployment). The same predicate the protected inventory release rule uses.
//   identity:    the strength's PERMANENT id (coa_records.strength_id). A record without one is never attached.
//   chronology:  lib/coa/chronology.ts groupLots — current = newest published lot by its ordering date (first entry,
//                or the approved effective date of a late historical entry); report order newest testing first.
//   window:      historical lots of the preceding 12 calendar months (America/Chicago); the current lot always shown;
//                no count limit; older lots stay reachable by exact lot number (exactLot) and order history.
//   per report:  original PDF route, the independent link (or an explicit "unavailable"), corrected-report flag,
//                revision id, published warnings; findings only in the "pdp" projection.
//   per lot:     default report, ordering/entry dates, historical-entry flag, cap/crimp (name + swatch), all warnings.
// It never reads inventory, stock, FIFO, allocations, release status or availability.
//
// Phase boundaries: the live header/How We Test search still calls searchPublic without the window and the live product
// page still uses the legacy FIFO selection (public.ts strengthCertificates). Phase 2 and Phase 3 switch them to this
// contract; nothing customer-facing changes in Phase 1.

export type Projection = "public" | "pdp";

export type StrengthCertificateView = {
  strengthId: string;
  productSlug: string | null;
  compoundName: string | null;
  sizeLabel: string | null;
  sku: string | null;
  state: "published" | "none"; // "none" = no published certificate for this exact strength (never another strength's)
  group: CertificateGroup | null;
  windowStart: string;
};

const publicPdf = (id: string) => `/api/verify/certificate/${id}`;

// The published certificates of one exact strength, through the shared chronology and the 12-month window.
export async function strengthCertificateView(
  strengthId: string,
  opts: { projection?: Projection; now?: Date; includeOlder?: boolean } = {}
): Promise<StrengthCertificateView> {
  const now = opts.now ?? new Date();
  const windowStart = windowStartIso(now);
  const [records, products, lots, sctx] = await Promise.all([
    listPublishedRecords(includeTestRecords()), listProducts({ includeInactive: true }), listLots(), searchableContext(opts.projection === "pdp"),
  ]);
  const product = products.find((p) => p.sizes.some((s) => s.id === strengthId));
  const strength = product?.sizes.find((s) => s.id === strengthId);
  const items = records.filter((r) => r.strengthId === strengthId && r.lotNumber).map((r) => toSearchable(r, product, sctx, publicPdf(r.id)));
  const [group] = buildGroups(items, lots, undefined, { windowStart: opts.includeOlder ? undefined : windowStart, withFindings: opts.projection === "pdp" });
  return {
    strengthId,
    productSlug: product?.slug ?? null,
    compoundName: product?.name ?? null,
    sizeLabel: strength?.label ?? null,
    sku: strength?.sku ?? null,
    state: group?.current ? "published" : "none",
    group: group ?? null,
    windowStart,
  };
}

// EXACT lot lookup (any age): the groups holding this printed VeriCert lot number, or none. Never another lot.
export async function exactLot(lotNumber: string): Promise<CertificateGroup[]> {
  return publicGroupsForLot(lotNumber);
}

// The current version of one published report, or null when it is no longer published (withdrawn, deleted, test).
// A consumer showing a report (e.g. a historical selection on the product page) compares revisions to know whether
// what it shows — findings, PDF and link together — is still the published version.
export async function currentReportRevision(id: string): Promise<{ id: string; revision: string } | null> {
  const items = await publishedSearchables();
  const it = items.find((i) => i.id === id);
  return it?.revision ? { id, revision: it.revision } : null;
}

// --- ADMINISTRATIVE PREVIEW (Executive Office only — the caller must have checked the executive session) ----------
//
// How this record would read once published (with its pending revision applied, if any), placed in the REAL published
// chronology of its strength, in both projections: the public verification layout (Verify Before You Buy / Every Lot
// Certified) and the provisional product-page data. Works for drafts, pending corrections, retests, historical entries
// and synthetic records. Changes nothing; never reaches a public endpoint (public routes always use PUBLISHED_WHERE
// and take no preview parameter). The previewed record's PDF link points at the administrator-only PDF route, and its
// laboratory link is shown as stored — marked unconfirmed when it isn't confirmed for this PDF and report.
export type RecordPreview = {
  groups: CertificateGroup[]; // public projection, full history (window applied, previewed lot always included)
  pdp: CertificateGroup | null; // product-page projection with findings (provisional presentation)
  placement: {
    position: "current" | "historical" | "outside_window" | "none";
    index: number; // 0 = current, 1 = first historical, …
    orderingAt: string | null;
    firstEnteredAt: string | null;
    historicalEntry: boolean;
    displacesCurrent: string | null; // the lot that is current today and would become historical
  };
  linkConfirmed: boolean;
  corrected: boolean;
  isTest: boolean;
};

export async function previewForRecord(id: string, now: Date = new Date()): Promise<RecordPreview | null> {
  const record = await getRecord(id);
  if (!record || record.deletedAt) return null;
  const revision = await pendingRevision(id);
  const shown: CoaRecord = revision ? merged(record, revision) : record;
  const empty: RecordPreview = { groups: [], pdp: null, placement: { position: "none", index: -1, orderingAt: null, firstEnteredAt: null, historicalEntry: false, displacesCurrent: null }, linkConfirmed: false, corrected: false, isTest: record.isTest };
  if (!shown.lotNumber) return empty;
  const [published, products, lots, labs, base] = await Promise.all([listPublishedRecords(false), listProducts({ includeInactive: true }), listLots(), listLabs(), searchableContext(true)]);
  const sctx = { ...base, labs };
  const product = products.find((p) => p.slug === shown.productSlug);
  // Same strength by permanent id; a record without one is previewed alone (it can't be published like that).
  const same = (r: CoaRecord) => Boolean(shown.strengthId && r.strengthId === shown.strengthId);
  const others = published.filter((r) => r.id !== id && same(r) && r.lotNumber);
  const willBeCorrected = sctx.corrected.has(id) || revision?.kind === "correction";
  const mine: Searchable = {
    ...toSearchable({ ...shown, publishedAt: shown.publishedAt ?? new Date(now).toISOString() }, product, { ...sctx, corrected: willBeCorrected ? new Set([...sctx.corrected, id]) : sctx.corrected }, `/api/executive/certificates/${id}/pdf${revision?.fileId ? "?revision=1" : ""}`),
    // The stored link as customers would get it once confirmed; whether it IS confirmed is reported separately.
    verificationUrl: shown.verificationDisabledAt ? null : shown.verificationUrl,
    verificationAvailable: Boolean(shown.verificationUrl && !shown.verificationDisabledAt),
  };
  const items: Searchable[] = [...others.map((r) => toSearchable(r, products.find((p) => p.slug === r.productSlug), sctx, publicPdf(r.id))), mine];
  const windowStart = windowStartIso(now);
  const include = new Set([lotKey(shown.lotNumber)]);
  const groups = buildGroups(items, lots, undefined, { windowStart, includeLots: include }).map((g) => ({ ...g, matchedLots: [shown.lotNumber!], preview: true, previewRecordId: id }));
  const [pdp] = buildGroups(items, lots, undefined, { windowStart, includeLots: include, withFindings: true }).map((g) => ({ ...g, matchedLots: [shown.lotNumber!], preview: true, previewRecordId: id }));

  // Where the record's lot lands in the full chronology (and what it would displace).
  const { current, historical } = groupLots(items, lots);
  const all = [current, ...historical].filter(Boolean) as NonNullable<typeof current>[];
  const index = all.findIndex((g) => g.lotKey === lotKey(shown.lotNumber!));
  const mineGroup = all[index];
  const currentToday = groupLots(items.filter((i) => i.id !== id && lotKey(i.lotNumber) !== lotKey(shown.lotNumber!)), lots).current;
  return {
    groups,
    pdp: pdp ?? null,
    placement: {
      position: index === 0 ? "current" : mineGroup && mineGroup.orderingAt < windowStart ? "outside_window" : index > 0 ? "historical" : "none",
      index,
      orderingAt: mineGroup?.orderingAt ?? null,
      firstEnteredAt: mineGroup?.firstUploadedAt ?? null,
      historicalEntry: Boolean(mineGroup?.lot?.effectiveOrderingAt),
      displacesCurrent: index === 0 && currentToday ? currentToday.lotNumber : null,
    },
    linkConfirmed: linkConfirmed(shown, { requireFile: true }),
    corrected: willBeCorrected,
    isTest: record.isTest,
  };
}
