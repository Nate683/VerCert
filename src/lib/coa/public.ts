import { listProducts } from "@/lib/products/store";
import { nextFifoLots } from "@/lib/inventory";
import { strengthKey } from "@/lib/products/strengths";
import type { Product } from "@/lib/types";
import { correctedRecordIds, listCriteria, listLabs, listLots, listPublishedRecords } from "./store";
import { pricedSizes } from "@/lib/products/pricing";
import { buildGroups, searchCertificates, type CatalogCandidate, type Searchable, type SearchResult } from "./search";
import { linkConfirmed } from "./validate";
import { checkVerificationUrl } from "./verification-url";
import { reportFindings, reportWarnings, revisionOf } from "./report-view";
import type { AcceptanceCriteria, CertificateGroup, CoaRecord, Laboratory, PublicLot, PublicReport } from "./types";

// Server-only. What the public can see of the certificate records, and nothing more.
//
// A record is public only when it was deliberately PUBLISHED (approved + public + published_at, lib/coa/store.ts
// PUBLISHED_WHERE), is not deleted, and is not test data. Draft, pending, rejected, unpublished, deleted, superseded
// (a corrected report replaces its record's file and values atomically) and synthetic records never reach any public
// path: search, autocomplete, lot pages or the PDF route. The single exception for test data is a local `next dev`
// session started with COA_INCLUDE_TEST_RECORDS=1; NODE_ENV is "production" in every built deployment (including
// Vercel previews), where the flag has no effect.
//
// Nothing here reads inventory, stock or availability EXCEPT the legacy connectivity functions further down
// (strengthCertificates / certifiedStrengthIds — the product page's FIFO lot and the list indicator), which stay as
// deployed until their own phases (owner decisions; Phase 3 and Phase 2). The shared, inventory-independent selection
// is lib/coa/contract.ts.
export function includeTestRecords(): boolean {
  return process.env.NODE_ENV === "development" && process.env.COA_INCLUDE_TEST_RECORDS === "1";
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// The independent laboratory link the public may follow: the exact stored URL, only while a person's confirmation
// still matches it, it still passes the address rules, and its domain hasn't been withdrawn for security. When not,
// the report says so explicitly (verificationAvailable: false) — it never just disappears.
export function publicLabLink(record: CoaRecord, labs: Laboratory[]): { url: string | null; available: boolean } {
  if (!record.verificationUrl || record.verificationDisabledAt || !linkConfirmed(record)) return { url: null, available: false };
  const lab = labs.find((l) => l.id === record.laboratoryId) ?? null;
  return checkVerificationUrl(record.verificationUrl, lab, record).ok ? { url: record.verificationUrl, available: true } : { url: null, available: false };
}

export type SearchableContext = { labs: Laboratory[]; corrected: Set<string>; criteria: AcceptanceCriteria[]; withFindings?: boolean };

export function toSearchable(record: CoaRecord, product: Product | undefined, ctx: SearchableContext, pdfUrl: string): Searchable {
  // The product's current name, plus the name stored on the certificate when it was associated — so a renamed product
  // stays findable by its earlier name. The PDF is never altered.
  const name = product?.name ?? record.compoundName ?? "Unknown compound";
  const aliases = [...(product?.alternateNames ?? []), ...(record.compoundName && record.compoundName !== name ? [record.compoundName] : [])];
  // The strength by its permanent id (Phase 1): its CURRENT name and SKU, so a rename never detaches a certificate.
  // The stored name is the fallback only for a record whose strength never resolved to an id.
  const strength = record.strengthId ? product?.sizes.find((s) => s.id === record.strengthId) : undefined;
  const sizeLabel = strength?.label ?? record.sizeLabel;
  const link = publicLabLink(record, ctx.labs);
  return {
    id: record.id,
    lotNumber: record.lotNumber ?? "",
    laboratoryName: record.laboratoryName,
    labReportId: record.labReportId,
    testedOn: record.testedOn,
    issuedOn: record.issuedOn,
    pdfUrl,
    verificationUrl: link.url,
    verificationAvailable: link.available,
    corrected: ctx.corrected.has(record.id),
    revision: revisionOf(record),
    warnings: reportWarnings(record, ctx.criteria, sizeLabel),
    ...(ctx.withFindings ? { findings: reportFindings(record, ctx.criteria, sizeLabel) } : {}),
    compoundName: name + (record.isTest ? " [TEST DATA]" : ""),
    sizeLabel,
    sku: strength?.sku ?? record.sku,
    productSlug: record.productSlug,
    strengthId: record.strengthId,
    aliases,
    createdAt: record.createdAt,
  };
}

export async function searchableContext(withFindings = false): Promise<SearchableContext> {
  const [labs, corrected, criteria] = await Promise.all([listLabs(), correctedRecordIds(), listCriteria()]);
  return { labs, corrected, criteria, withFindings };
}

// Every published, non-test report as a search item. Catalog identity only — no stock is read.
export async function publishedSearchables(withFindings = false): Promise<Searchable[]> {
  const [records, products, ctx] = await Promise.all([listPublishedRecords(includeTestRecords()), listProducts({ includeInactive: true }), searchableContext(withFindings)]);
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  // Published regardless of catalog state: in stock, coming soon, out of stock, hidden or discontinued.
  return records
    .filter((r) => r.lotNumber)
    .map((r) => toSearchable(r, r.productSlug ? bySlug.get(r.productSlug) : undefined, ctx, `/api/verify/certificate/${r.id}`));
}

// Public certificate search — identical for every visitor, signed in or not (public certificate lookup needs no
// account). The "no published certificate" catalog suggestions come from the active, on-sale products and carry
// compound, strength and SKU only (no price, stock, slug or link). The catalog API itself stays gated.
// opts.windowStart: the 12-month browsing window (lib/coa/contract.ts). The live endpoint passes none until Phase 2
// switches the public presentation, so the deployed behavior is unchanged.
export async function searchPublic(q: string, opts: { windowStart?: string } = {}): Promise<SearchResult> {
  const [items, catalog, lots] = await Promise.all([publishedSearchables(), listProducts(), listLots()]);
  const candidates: CatalogCandidate[] = catalog.flatMap((p) => {
    const sizes = pricedSizes(p);
    // Active strengths only (pricedSizes); the strength's stored SKU code (Stage 1), which equals the convention below
    // unless the strength was renamed after it was created.
    return (sizes.length ? sizes : [null]).map((s) => ({
      compoundName: p.name,
      aliases: p.alternateNames ?? [],
      productSlug: p.slug,
      sizeLabel: s?.label ?? null,
      sku: s ? s.sku ?? `${p.slug}-${s.label}`.toUpperCase().replace(/\s+/g, "") : null,
    }));
  });
  return searchCertificates(q, items, lots, candidates, opts);
}

// The product + strength groups holding one lot number, for the permanent lot page (/lot/<lot>). Exact lot lookup:
// reaches a lot whatever its age; never substitutes another lot when there is none.
export async function publicGroupsForLot(lot: string): Promise<CertificateGroup[]> {
  const [items, lots] = await Promise.all([publishedSearchables(), listLots()]);
  const hits = items.filter((i) => norm(i.lotNumber) === norm(lot));
  const gid = (i: Searchable) => (i.strengthId ? `sid:${i.strengthId}` : `${i.productSlug ?? norm(i.compoundName)}|${norm(i.sizeLabel)}`);
  const keys = new Set(hits.map(gid));
  const inGroups = items.filter((i) => keys.has(gid(i)));
  return buildGroups(inGroups, lots).map((g) => ({ ...g, matchedLots: [lot] }));
}


// --- Certificate connectivity (Phases 2–4) --------------------------------------------------------------------------
// Every customer-facing join between a certificate and the thing it certifies goes through the functions below. They
// read ONLY published records (listPublishedRecords: approved + public + published, not deleted, never test data in a
// built deployment) and match on the strength's PERMANENT id plus the VeriCert lot number — never on names. A record
// whose strength never resolved to an id (strength_id NULL) is reachable through search and lot pages as before, but
// is never attached to a product page, a list indicator or an order line.

export const strengthLotKey = (strengthId: string, lot: string) => `${strengthId}|${norm(lot)}`;

// "strengthId|lot" for every published certificate. Fails closed: if the certificate tables can't be read, nothing
// counts as certified.
export async function publishedStrengthLots(): Promise<Set<string>> {
  try {
    const records = await listPublishedRecords(includeTestRecords());
    return new Set(records.filter((r) => r.strengthId && r.lotNumber).map((r) => strengthLotKey(r.strengthId!, r.lotNumber!)));
  } catch (err) {
    console.error("[coa] could not read published certificates:", err);
    return new Set();
  }
}

// Phase 4: the strengths whose next lot to ship (FIFO, lib/inventory.ts nextFifoLots) has a published certificate — an
// availability flag for list views, nothing more (no lot, laboratory or count leaves the server). Fails closed.
export async function certifiedStrengthIds(strengthIds?: string[]): Promise<Set<string>> {
  try {
    const [published, fifo] = await Promise.all([publishedStrengthLots(), nextFifoLots(strengthIds)]);
    return new Set([...fifo].filter(([sid, lot]) => lot && published.has(strengthLotKey(sid, lot))).map(([sid]) => sid));
  } catch (err) {
    console.error("[coa] could not decide certified strengths:", err);
    return new Set();
  }
}

// Phase 4, signed-in lists: marks `certified: true` on each strength whose next lot has a published certificate. Display
// only; nothing else about the product changes.
export async function withCertifiedStrengths<T extends Pick<Product, "sizes">>(products: T[]): Promise<T[]> {
  const certified = await certifiedStrengthIds();
  if (!certified.size) return products;
  return products.map((p) => ({ ...p, sizes: p.sizes.map((s) => (s.id && certified.has(s.id) ? { ...s, certified: true as const } : s)) }));
}

// Phase 2: one strength's certificate presence on its product page.
//   current  — the published reports for the lot this strength would ship from next (FIFO), or null: then the page
//              shows no certificate block and no purity figure.
//   history  — every published lot of this strength in the public current/historical presentation, with the lot that
//              would ship as "current" (never a lot the customer won't receive) and every other lot historical.
//   purityPercent — the laboratory's figure from the current lot's newest report (the badge); null otherwise.
export type StrengthCertificateReport = PublicReport & { purityResult: string | null };
export type StrengthCertificates = {
  current: { lotNumber: string; reports: StrengthCertificateReport[] } | null;
  purityPercent: number | null;
  history: CertificateGroup;
};

// Keyed by strengthKey(size). A strength with no published certificate at all has NO entry (the page shows nothing).
export async function strengthCertificates(product: Product): Promise<Record<string, StrengthCertificates>> {
  const sizes = product.sizes.filter((s) => s.id);
  if (!sizes.length) return {};
  const [records, sctx, lots, fifo] = await Promise.all([
    listPublishedRecords(includeTestRecords()), searchableContext(), listLots(), nextFifoLots(sizes.map((s) => s.id!)),
  ]);
  const out: Record<string, StrengthCertificates> = {};
  for (const size of sizes) {
    const recs = records.filter((r) => r.strengthId === size.id && r.productSlug === product.slug && r.lotNumber);
    if (!recs.length) continue;
    const byId = new Map(recs.map((r) => [r.id, r]));
    const [group] = buildGroups(recs.map((r) => toSearchable(r, product, sctx, `/api/verify/certificate/${r.id}`)), lots);
    if (!group) continue;
    const all = [group.current, ...group.historical].filter((l): l is PublicLot => Boolean(l));
    const shipping = fifo.get(size.id!);
    const currentLot = shipping ? all.find((l) => norm(l.lotNumber) === norm(shipping)) ?? null : null;
    const current = currentLot
      ? { lotNumber: currentLot.lotNumber, reports: currentLot.reports.map((rep) => ({ ...rep, purityResult: byId.get(rep.id)?.purityResult ?? null })) }
      : null;
    out[strengthKey(size)] = {
      current,
      purityPercent: currentLot ? byId.get(currentLot.reports[0]?.id)?.purityPercent ?? null : null,
      history: { ...group, current: currentLot, historical: all.filter((l) => l !== currentLot), matchedLots: [] },
    };
  }
  return out;
}

// The record behind a public certificate id, only if it is currently published (and not test data / deleted).
export async function publicRecordById(id: string): Promise<CoaRecord | null> {
  const records = await listPublishedRecords(includeTestRecords());
  return records.find((r) => r.id === id) ?? null;
}
