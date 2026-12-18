import { listProducts } from "@/lib/products/store";
import { logActivity } from "@/lib/activity-log";
import { centralDate, centralMidnightIso, isIsoDate } from "./central-time";
import { normalizeColor, storedColor } from "./colors";
import { sameValue } from "./same-value";
import { parseResultNumber } from "./criteria";
import { extractCertificate, inspectPdf, parseFinding } from "./extract";
import type { Line } from "./layout";
import { buildLibrary, normName, type Library } from "./library";
import { componentKey, summary } from "./measurements";
import { compareStrength, parseStrength, printedInDocument } from "./strength";
import { checkCount, limitedText, LimitError, LIMITS, structuredLimitProblem, type TextKind } from "./limits";
import {
  acknowledgeAlert,
  applyRevision,
  approveRevision,
  audit,
  correctedRecordIds,
  createAlert,
  createRecord,
  disableVerificationLinks,
  discardRevision,
  ensureLot,
  findFileBySha,
  listBlendCompositions,
  listTestAliases,
  listTestDefinitions,
  type BlendPart,
  getFileMeta,
  getLot,
  getRecord,
  listAlerts,
  listCriteria,
  listLabs,
  listLots,
  listPendingRevisions,
  listRecords,
  lotKeyOf,
  pendingRevision,
  readFile,
  replaceRecordFile,
  restoreRecord,
  savePendingRevision,
  setLotColors,
  setLotEffectiveDate,
  sha256,
  softDeleteRecord,
  storeFile,
  updateRecord,
  type RecordPatch,
} from "./store";
import { checkVerificationUrl } from "./verification-url";
import { failedFindings, linkConfirmed, strengthOf, unacknowledged, validateRecord, type Issue, type ProductInfo } from "./validate";
import type { CriterionCheck } from "./criteria";
import {
  TEST_STATUSES, type Analyte, type CoaLot, type CoaRecord, type CoaRevision, type EntryKind, type ExtractionReport, type InventoryAlert, type LotColor,
  type IdentityResolution, type Measurement, type PurityData, type QuantityComponent, type QuantityData, type RemovedItem, type TestResult,
} from "./types";

// Server-only. The Executive Office certificate workflow (Phase 1):
//
//   FOUR OPERATIONS — New Lot · Replace Existing COA · Add Historical Lot · Add Retest
//   upload → extract (candidates with their source text) → correct by hand (drafts save at any point) → resolve any
//   genuine identity conflict → MARK REVIEWED → open + CONFIRM LABORATORY LINK (bound to this PDF and report) →
//   ACKNOWLEDGE advisory findings → APPROVE → PUBLISH.
//
// Every step is audited with the acting account. Nothing here approves or publishes by itself, and nothing here reads
// or changes inventory, stock, availability or checkout (owner decisions 1 and 4: inventory may read published
// certificate status; certificates never depend on inventory). Approval authorizes publication; it never means every
// laboratory finding passed. The same authorized administrator may perform every step.

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const today = () => centralDate(new Date());
const clip = (s: unknown, n = 500) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export type AdminRecord = CoaRecord & {
  issues: Issue[];
  checks: CriterionCheck[];
  unacknowledged: Issue[];
  linkConfirmed: boolean;
  canApprove: boolean;
  canPublish: boolean;
  isPublished: boolean;
  corrected: boolean;
  strengthLabel: string | null; // the strength's CURRENT name, through its permanent id
  lot: CoaLot | null;
  cap: LotColor | null;
  crimp: LotColor | null;
  pendingRevision: (CoaRevision & { issues: Issue[]; unacknowledged: Issue[]; canApprove: boolean; canPublish: boolean; linkConfirmed: boolean; reviewStatus: string }) | null;
  openAlert: InventoryAlert | null; // the most recent open laboratory quality alert
  openAlerts: InventoryAlert[];
  file: { fileName: string; sizeBytes: number; pageCount: number | null; sha256: string } | null;
};

// The testing library: built-in definitions plus the administrator's custom definitions and aliases (Remediation).
// Before the remediation migration the two tables don't exist: the built-in library is used unchanged.
export async function testingLibrary(): Promise<Library> {
  const [defs, aliases] = await Promise.all([listTestDefinitions().catch(() => []), listTestAliases().catch(() => [])]);
  return buildLibrary(defs, aliases.map((a) => ({ alias: a.alias, definitionId: a.definitionId })));
}

async function context() {
  const [products, criteria, labs, records, lots, corrected, library, blends] = await Promise.all([
    listProducts({ includeInactive: true }), listCriteria(), listLabs(), listRecords(), listLots(), correctedRecordIds(), testingLibrary(),
    listBlendCompositions().catch(() => new Map<string, BlendPart[]>()),
  ]);
  // Catalog identity only: product names, aliases and permanent strengths. No stock, availability or lot lists.
  const productInfo: ProductInfo[] = products.map((p) => ({
    slug: p.slug,
    name: p.name,
    alternateNames: p.alternateNames ?? [],
    strengths: p.sizes.filter((s) => s.id).map((s) => ({ id: s.id!, label: s.label, active: s.active !== false })),
    active: p.active !== false,
  }));
  const skus = new Map(products.flatMap((p) => p.sizes.filter((s) => s.id).map((s) => [s.id!, s.sku ?? `${p.slug}-${s.label}`.toUpperCase().replace(/\s+/g, "")] as const)));
  // Component names for matching printed blend components (catalog name and alternate names, by product slug).
  const names = new Map(products.map((p) => [p.slug, [p.name, ...(p.alternateNames ?? [])]] as const));
  return { products: productInfo, skus, criteria, labs, records, lots, corrected, library, blends, names };
}
type Ctx = Awaited<ReturnType<typeof context>>;

export const isPublished = (r: Pick<CoaRecord, "approvalStatus" | "publicVisibility" | "publishedAt" | "deletedAt">) =>
  r.approvalStatus === "approved" && r.publicVisibility === "public" && Boolean(r.publishedAt) && !r.deletedAt;

function evaluate(record: CoaRecord, ctx: Ctx) {
  return validateRecord(record, {
    product: ctx.products.find((p) => p.slug === record.productSlug) ?? null,
    criteria: ctx.criteria,
    labs: ctx.labs,
    others: ctx.records,
    lots: ctx.lots,
    today: today(),
  });
}

// The record as it would read once its pending revision is published: the revision's values, its PDF (and that PDF's
// hash), and its own link confirmation.
export function merged(record: CoaRecord, revision: CoaRevision): CoaRecord {
  return {
    ...record,
    ...(revision.patch as Partial<CoaRecord>),
    fileId: revision.fileId ?? record.fileId,
    fileSha: revision.fileId ? revision.fileSha ?? null : record.fileSha,
  };
}

function withValidation(record: CoaRecord, ctx: Ctx, revision: CoaRevision | null, alerts: InventoryAlert[]): Omit<AdminRecord, "file"> {
  const { issues, checks } = evaluate(record, ctx);
  const open = unacknowledged(issues, record.warningsAcknowledged);
  const noErrors = !issues.some((i) => i.level === "error");
  const published = isPublished(record);
  let pending: AdminRecord["pendingRevision"] = null;
  if (revision) {
    const m = merged(record, revision);
    const r = evaluate(m, ctx);
    const u = unacknowledged(r.issues, record.warningsAcknowledged);
    pending = {
      ...revision, issues: r.issues, unacknowledged: u, linkConfirmed: linkConfirmed(m, { requireFile: true }), reviewStatus: m.reviewStatus,
      // Every revision of a published report — a corrected report or an ordinary edit, both change published laboratory
      // documentation — needs its own explicit approval (Sections 24, 25.1), recorded on the revision.
      canApprove: published && !revision.approvedAt && !r.issues.some((i) => i.level === "error") && u.length === 0,
      canPublish: published && !r.issues.some((i) => i.level === "error") && u.length === 0 && Boolean(revision.approvedAt),
    };
  }
  const product = ctx.products.find((p) => p.slug === record.productSlug) ?? null;
  const lot = record.lotNumber ? ctx.lots.find((l) => l.lotKey === lotKeyOf(record.lotNumber!)) ?? null : null;
  const openAlerts = alerts.filter((a) => a.recordId === record.id && !a.acknowledgedAt);
  return {
    ...record,
    issues,
    checks,
    unacknowledged: open,
    linkConfirmed: linkConfirmed(record, { requireFile: true }),
    canApprove: record.approvalStatus === "pending" && !record.deletedAt && noErrors && open.length === 0,
    canPublish: record.approvalStatus === "approved" && !published && !record.deletedAt && !record.isTest && noErrors && open.length === 0,
    isPublished: published,
    corrected: ctx.corrected.has(record.id),
    strengthLabel: strengthOf(record, product)?.label ?? record.sizeLabel,
    lot,
    cap: lot ? storedColor(lot.capColor, lot.capSwatch) : null,
    crimp: lot ? storedColor(lot.crimpColor, lot.crimpSwatch) : null,
    pendingRevision: pending,
    openAlert: openAlerts[0] ?? null,
    openAlerts,
  };
}

export async function adminOverview() {
  const ctx = await context();
  const [revisions, alerts] = await Promise.all([listPendingRevisions(), listAlerts()]);
  return {
    records: ctx.records.map((r) => withValidation(r, ctx, revisions.find((v) => v.recordId === r.id) ?? null, alerts)),
    products: ctx.products,
    labs: ctx.labs,
    criteria: ctx.criteria,
    lots: ctx.lots,
    alerts,
    // Remediation: the testing library (built-in + custom definitions, with their recognised names) for the editor.
    library: ctx.library.definitions,
  };
}

export async function adminRecord(id: string): Promise<AdminRecord | null> {
  const record = await getRecord(id);
  if (!record) return null;
  const [ctx, revision, alerts] = await Promise.all([context(), pendingRevision(id), listAlerts()]);
  const meta = record.fileId ? await getFileMeta(record.fileId) : null;
  return {
    ...withValidation(record, ctx, revision, alerts),
    file: meta && { fileName: meta.fileName, sizeBytes: meta.sizeBytes, pageCount: meta.pageCount, sha256: meta.sha256 },
  };
}

// Fields the record can take, with the values derived from them (compound name, current strength label, SKU,
// laboratory name, parsed figures). Derived values only ever come from the catalog's identity or from the printed text.
function derive(record: CoaRecord, patch: RecordPatch, ctx: Ctx): RecordPatch {
  const next = { ...record, ...patch };
  const out: RecordPatch = { ...patch };
  const product = ctx.products.find((p) => p.slug === next.productSlug);
  if ("productSlug" in patch || "sizeLabel" in patch || "strengthId" in patch) {
    out.compoundName = product?.name ?? null;
    // The administrator chooses the strength by its permanent id; a label-only choice resolves on an exact label match
    // within the product — never guessed. Changing the product without choosing a strength clears it.
    let strength = "strengthId" in patch && next.strengthId ? product?.strengths.find((s) => s.id === next.strengthId) : undefined;
    if (!("strengthId" in patch)) {
      const matches = product && next.sizeLabel ? product.strengths.filter((s) => s.label === next.sizeLabel) : [];
      strength = matches.length === 1 ? matches[0] : undefined;
    }
    if (strength) {
      out.strengthId = strength.id;
      out.sizeLabel = strength.label;
      out.sku = ctx.skus.get(strength.id) ?? null;
    } else {
      // An explicitly chosen id that isn't this product's is kept so validation reports the mismatch (it can't be
      // published); a label that doesn't resolve exactly leaves no id.
      out.strengthId = "strengthId" in patch ? next.strengthId ?? null : null;
      out.sku = null;
    }
  }
  if ("laboratoryId" in patch) out.laboratoryName = ctx.labs.find((l) => l.id === next.laboratoryId)?.name ?? null;
  // Remediation: the structured purity / quantity and the single legacy fields stay in step.
  // - A structured change sets the legacy text to every measurement as printed (with component / sample) and the legacy
  //   figure only when there is exactly one exact figure — never an average, a sum or a qualifier read as a figure.
  // - A legacy single-value edit on a record that has structured data replaces it with that one manual measurement.
  // - The strength (or product) changing re-resolves the blend components and their labeled quantities from the catalog.
  const sid = "strengthId" in out ? out.strengthId : next.strengthId;
  const slug = "productSlug" in out ? out.productSlug : next.productSlug;
  if (!("purityData" in patch) && "purityResult" in patch && record.purityData) {
    out.purityData = { measurements: next.purityResult ? [{ id: "purity-1", componentKey: null, sample: null, position: 1, printed: next.purityResult, method: null, page: null, source: null, origin: "manual" }] : [], notPerformed: null, located: "manual" };
  }
  if (!("quantityData" in patch) && "quantityResult" in patch && record.quantityData) {
    out.quantityData = { ...record.quantityData, measurements: next.quantityResult ? [{ id: "quantity-1", componentKey: null, sample: null, position: 1, printed: next.quantityResult, method: null, page: null, source: null, origin: "manual" }] : [], reportedTotal: null, notPerformed: null, located: "manual" };
  }
  const q = out.quantityData !== undefined ? out.quantityData : next.quantityData;
  if (q && (out.quantityData !== undefined || "strengthId" in out || "productSlug" in out)) out.quantityData = resolveComponents(q, sid, slug, ctx);
  if (out.purityData !== undefined && !("purityResult" in patch)) out.purityResult = out.purityData ? summary(out.purityData.measurements) : null;
  if (out.quantityData !== undefined && !("quantityResult" in patch)) out.quantityResult = out.quantityData ? summary(out.quantityData.measurements, out.quantityData.components) : null;
  if (("purityResult" in out) && !("purityPercent" in patch)) out.purityPercent = parseResultNumber(out.purityResult ?? null, "%");
  if (("quantityResult" in out) && !("quantityMg" in patch)) out.quantityMg = parseResultNumber(out.quantityResult ?? null, "mg");
  return out;
}

// --- Structured purity / quantity / findings (Phase 1 Remediation) -------------------------------------------------------

// The components of a quantity record for its strength. A blend's labeled component quantities come ONLY from the
// catalog's structured blend composition (read-only, authoritative) — never from a ratio, never split from a total.
// Printed component names are matched to the catalog components by exact normalized name (catalog name, alternate
// names, slug); a printed component that matches none keeps its printed name and no labeled quantity (it needs review).
// A component quantity an administrator entered (labeledSource "manual") is kept only where the catalog has none.
function resolveComponents(q: QuantityData, strengthId: string | null | undefined, productSlug: string | null | undefined, ctx: Ctx): QuantityData {
  const parts = strengthId ? ctx.blends.get(strengthId) ?? [] : [];
  const keysOf = (slug: string, name: string) => new Set([componentKey(name), componentKey(slug), ...(ctx.names.get(slug) ?? []).map(componentKey)].filter(Boolean));
  const remap = new Map<string, string>();
  let components: QuantityComponent[];
  if (parts.length >= 2) {
    components = parts.map((p) => ({ key: componentKey(p.name), name: p.name, productSlug: p.componentSlug, labeledMg: p.amountMg, labeledSource: "catalog" as const }));
    for (const c of q.components) {
      const hit = parts.find((p) => keysOf(p.componentSlug, p.name).has(c.key));
      if (hit) remap.set(c.key, componentKey(hit.name));
      else components.push({ ...c, productSlug: c.productSlug ?? null, labeledMg: c.labeledSource === "manual" ? c.labeledMg : null, labeledSource: c.labeledSource === "manual" ? "manual" : null });
    }
  } else {
    // A single compound: a printed component that is the product itself is the product (no component).
    const own = productSlug ? keysOf(productSlug, ctx.products.find((p) => p.slug === productSlug)?.name ?? productSlug) : new Set<string>();
    components = [];
    for (const c of q.components) {
      if (own.has(c.key) && q.components.length === 1) remap.set(c.key, "");
      else components.push({ ...c, labeledMg: c.labeledSource === "manual" ? c.labeledMg : null, labeledSource: c.labeledSource === "manual" ? "manual" : null });
    }
  }
  const measurements = q.measurements.map((m) => (m.componentKey && remap.has(m.componentKey) ? { ...m, componentKey: remap.get(m.componentKey) || null } : m));
  return { ...q, components, measurements };
}

const fpFinding = (t: Pick<TestResult, "key" | "method" | "sample">) => `finding:${t.key}|${normName(t.method ?? "")}|${t.sample ?? ""}`;
const fpAnalyte = (t: Pick<TestResult, "key" | "method" | "sample">, a: Pick<Analyte, "name">) => `${fpFinding(t)}/${normName(a.name)}`;
const fpMeasure = (kind: "purity" | "quantity", m: Pick<Measurement, "componentKey" | "sample" | "printed">) => `${kind}:${m.componentKey ?? ""}|${m.sample ?? ""}|${normName(m.printed)}`;
const findingText = (t: TestResult) => [t.result ?? (t.analytes?.length ? `${t.analytes.length} analytes: ${t.analytes.map((a) => `${a.name} ${a.result ?? "—"}`).join(", ")}` : "—"), t.method && `(${t.method})`, t.limit && `limit ${t.limit}`, t.reportedStatus && `status ${t.reportedStatus}`].filter(Boolean).join(" ");
const sameFinding = (a: TestResult, b: TestResult) => findingText(a) === findingText(b) && (a.footnote ?? null) === (b.footnote ?? null);

// Extracted items an administrator removed are never re-added by re-extraction (removed-items ledger).
function withoutRemoved(record: Pick<CoaRecord, "removedItems">, tests: TestResult[], skipped: string[]): TestResult[] {
  const removed = new Set((record.removedItems ?? []).map((r) => r.fingerprint));
  return tests.flatMap((t) => {
    if (removed.has(fpFinding(t))) { skipped.push(t.name); return []; }
    if (!t.analytes?.length) return [t];
    const analytes = t.analytes.filter((a) => { const gone = removed.has(fpAnalyte(t, a)); if (gone) skipped.push(`${t.name} — ${a.name}`); return !gone; });
    return [{ ...t, analytes }];
  });
}
function measuresWithoutRemoved<T extends PurityData | QuantityData>(record: Pick<CoaRecord, "removedItems">, kind: "purity" | "quantity", d: T, skipped: string[]): T {
  const removed = new Set((record.removedItems ?? []).map((r) => r.fingerprint));
  return { ...d, measurements: d.measurements.filter((m) => { const gone = removed.has(fpMeasure(kind, m)); if (gone) skipped.push(`${kind} ${m.printed}`); return !gone; }) };
}

// Re-extraction / correction merge of findings and measurements (Section 26): nothing set or corrected by hand is
// overwritten; a different reading becomes an itemized discrepancy, applied only on the administrator's choice.
function mergeStructured(record: CoaRecord, patch: RecordPatch, report: ExtractionReport) {
  const apply: RecordPatch = {};
  const discrepancies: NonNullable<ExtractionReport["discrepancies"]> = [];
  const skipped: string[] = [];
  if (patch.testResults) {
    const fresh = withoutRemoved(record, patch.testResults, skipped);
    if (!record.manualFields.includes("testResults")) apply.testResults = fresh;
    else {
      const list = [...record.testResults];
      for (const t of fresh) {
        const i = list.findIndex((x) => fpFinding(x) === fpFinding(t));
        if (i < 0) { list.push(t); continue; } // printed on the PDF, never entered or removed by hand
        const cur = list[i];
        if (sameFinding(cur, t)) continue;
        if (cur.origin === "extracted" && !cur.corrected) { list[i] = { ...t, id: cur.id ?? t.id }; continue; }
        discrepancies.push({ field: fpFinding(t), label: t.name, current: findingText(cur), extracted: findingText(t), source: t.source ?? "", page: t.page ?? null, value: t });
      }
      if (!sameValue(list, record.testResults)) apply.testResults = list;
    }
  }
  for (const [field, kind] of [["purityData", "purity"], ["quantityData", "quantity"]] as const) {
    const incoming = patch[field];
    if (!incoming) continue;
    const fresh = measuresWithoutRemoved(record, kind, incoming as PurityData & QuantityData, skipped);
    const current = record[field];
    if (current && sameValue(current.measurements.map((m) => m.printed), fresh.measurements.map((m) => m.printed))) continue;
    const handled = record.manualFields.includes(field) || (current?.measurements ?? []).some((m) => m.origin === "manual" || m.corrected);
    if (!handled) { (apply as Record<string, unknown>)[field] = fresh; continue; }
    discrepancies.push({
      field, label: kind === "purity" ? "Chromatographic purity" : "Measured quantity",
      current: current ? summary(current.measurements, (current as QuantityData).components ?? []) : null,
      extracted: summary(fresh.measurements, (fresh as QuantityData).components ?? []) ?? "—",
      source: [...new Set(fresh.measurements.map((m) => m.source ?? ""))].join("\n"), page: fresh.measurements[0]?.page ?? null, value: fresh,
    });
  }
  if (skipped.length) report.skippedRemoved = skipped;
  return { apply, discrepancies };
}

// What an edit did to extracted items: removed ones go to the ledger (re-extraction never brings them back), changed
// ones are marked corrected (origin stays "extracted"). Server-side, whatever the client sends.
function trackEdits(record: CoaRecord, changed: RecordPatch, actor: string): { patch: RecordPatch; removed: RemovedItem[]; corrected: string[] } {
  const at = new Date().toISOString();
  const removed: RemovedItem[] = [];
  const corrected: string[] = [];
  const out: RecordPatch = { ...changed };
  if (changed.testResults) {
    const next = changed.testResults.map((t) => {
      const prev = record.testResults.find((p) => (p.id && p.id === t.id) || (!p.id && fpFinding(p) === fpFinding(t)));
      if (!prev) return { ...t, origin: t.origin ?? "manual" };
      let analytes = t.analytes;
      if (prev.analytes?.length) {
        for (const a of prev.analytes) if (a.origin === "extracted" && !(t.analytes ?? []).some((x) => x.id === a.id)) removed.push({ kind: "analyte", fingerprint: fpAnalyte(prev, a), label: `${prev.name} — ${a.name}`, by: actor, at });
        analytes = (t.analytes ?? []).map((a) => {
          const pa = prev.analytes!.find((x) => x.id === a.id);
          if (!pa) return { ...a, origin: "manual" as const };
          const edited = pa.origin === "extracted" && (pa.result !== a.result || pa.name !== a.name || pa.loq !== a.loq || pa.lod !== a.lod || pa.limit !== a.limit || pa.unit !== a.unit);
          return { ...a, origin: pa.origin, corrected: pa.corrected || edited || undefined };
        });
      }
      const edited = prev.origin === "extracted" && (prev.result !== t.result || prev.method !== t.method || (prev.limit ?? null) !== (t.limit ?? null) || prev.status !== t.status || (prev.reportedStatus ?? null) !== (t.reportedStatus ?? null) || prev.name !== t.name);
      if (edited) corrected.push(prev.name);
      return { ...t, origin: prev.origin ?? t.origin, corrected: prev.corrected || edited || undefined, ...(analytes ? { analytes } : {}) };
    });
    for (const p of record.testResults) {
      if (p.origin === "extracted" && !changed.testResults.some((t) => (p.id && t.id === p.id) || (!p.id && fpFinding(p) === fpFinding(t)))) removed.push({ kind: "finding", fingerprint: fpFinding(p), label: p.name, by: actor, at });
    }
    out.testResults = next;
  }
  for (const [field, kind] of [["purityData", "purity"], ["quantityData", "quantity"]] as const) {
    const next = changed[field];
    if (next === undefined) continue;
    const prev = record[field];
    const prevMs = prev?.measurements ?? [];
    const nextMs = (next?.measurements ?? []).map((m) => {
      const p = prevMs.find((x) => x.id === m.id);
      if (!p) return { ...m, origin: "manual" as const };
      const edited = p.origin === "extracted" && (p.printed !== m.printed || p.componentKey !== m.componentKey || p.sample !== m.sample);
      if (edited) corrected.push(`${kind} ${p.printed} → ${m.printed}`);
      return { ...m, origin: p.origin, corrected: p.corrected || edited || undefined };
    });
    for (const p of prevMs) if (p.origin === "extracted" && !nextMs.some((m) => m.id === p.id)) removed.push({ kind, fingerprint: fpMeasure(kind, p), label: `${kind === "purity" ? "Purity" : "Quantity"} ${p.printed}${p.sample ? ` (${p.sample})` : ""}`, by: actor, at });
    (out as Record<string, unknown>)[field] = next ? { ...next, measurements: nextMs, located: nextMs.some((m) => m.origin === "manual" || m.corrected) ? "manual" : next.located } : null;
  }
  if (removed.length) out.removedItems = [...(record.removedItems ?? []).filter((r) => !removed.some((x) => x.fingerprint === r.fingerprint)), ...removed];
  return { patch: out, removed, corrected };
}

// --- Extraction ---------------------------------------------------------------------------------------------------

// Proposals from extraction, matched to the catalog's identity and the laboratory list. Only exact, unambiguous
// matches are filled in; the administrator confirms or corrects every one.
// Remediation: `lines` are the PDF's positional lines (tables, every page); the laboratory named in the document (if
// exactly one registered laboratory is) supplies its date order for ambiguous numeric dates.
async function proposeFromText(text: string, pageCount: number | null, hasTextLayer: boolean, ctx: Ctx, lines: Line[] | null = null) {
  const labsInText = ctx.labs.filter((l) => norm(text).includes(norm(l.name)));
  const { report, values, tests, purityData, quantityData } = await extractCertificate(text, pageCount ?? 0, hasTextLayer, {
    lines, library: ctx.library, dateOrder: labsInText.length === 1 ? labsInText[0].dateOrder ?? null : null,
  });
  const patch: RecordPatch = {};
  if (values.compoundName) {
    const printed = norm(values.compoundName);
    const matches = ctx.products.filter((p) => [p.name, ...p.alternateNames].some((n) => norm(n) && (printed === norm(n) || printed.includes(norm(n)))));
    // The matched name of each product (its longest name found in the printed one).
    const hit = (p: ProductInfo) => [p.name, ...p.alternateNames].map(norm).filter((n) => n && (printed === n || printed.includes(n))).sort((a, b) => b.length - a.length)[0] ?? "";
    const longest = matches.sort((a, b) => hit(b).length - hit(a).length);
    // Unambiguous only when every other match is part of the best one ("BPC-157" inside "BPC-157 / TB-500 Blend"). Two
    // separate product names in the printed name (a blend printed as "CJC-1295 no DAC/Ipamorelin") are never resolved
    // to one of them (Remediation: that picked a single-compound product for a blend certificate).
    const clear = longest.length === 1 || (longest.length > 1 && longest.slice(1).every((p) => hit(longest[0]).includes(hit(p)) && hit(longest[0]).length > hit(p).length));
    if (clear) patch.productSlug = longest[0].slug;
    else if (longest.length > 1) report.notes.push(`"${values.compoundName}" matches more than one product (${longest.map((p) => p.name).join(", ")}); choose one.`);
    else report.notes.push(`"${values.compoundName}" doesn't match any product name or alias; choose the product.`);
  }
  const product = ctx.products.find((p) => p.slug === patch.productSlug);
  if (product && values.strength) {
    const s = product.strengths.filter((x) => norm(x.label) === norm(values.strength));
    if (s.length === 1) { patch.strengthId = s[0].id; patch.sizeLabel = s[0].label; }
    else report.notes.push(`Strength "${values.strength}" isn't one of ${product.name}'s strengths (${product.strengths.map((x) => x.label).join(", ")}); choose the strength.`);
  } else if (product && !values.strength) {
    report.notes.push("The strength wasn't found on the certificate; choose it.");
  }
  // The laboratory: a registered laboratory whose name appears in the document, if exactly one does; otherwise the
  // extracted name, if it matches exactly one registered laboratory.
  const inText = labsInText;
  if (inText.length === 1) {
    patch.laboratoryId = inText[0].id;
    // Provenance: the line that names the registered laboratory.
    const line = text.split(/\r?\n/).find((l) => norm(l).includes(norm(inText[0].name)));
    if (line && !report.found.laboratoryName) {
      report.found.laboratoryName = { value: inText[0].name, source: line.trim() };
      report.missing = report.missing.filter((m) => m !== "laboratory");
    }
  } else if (values.laboratoryName) {
    const lab = ctx.labs.filter((l) => norm(values.laboratoryName).includes(norm(l.name)) || norm(l.name).includes(norm(values.laboratoryName)));
    if (lab.length === 1) patch.laboratoryId = lab[0].id;
    else report.notes.push(`Laboratory "${values.laboratoryName}" ${lab.length ? "matches more than one entry" : "isn't on the laboratory list"}; choose or add it.`);
  }
  for (const key of ["labReportId", "testedOn", "issuedOn", "purityResult", "quantityResult", "appearance", "verificationUrl"] as const) {
    if (values[key]) (patch as Record<string, unknown>)[key] = values[key];
  }
  if (tests.length) patch.testResults = tests;
  // Structured purity / quantity (always set when extraction ran on a text layer, so "not located" is recorded as such).
  if (hasTextLayer) {
    patch.purityData = purityData;
    patch.quantityData = resolveComponents(quantityData, patch.strengthId, patch.productSlug, ctx);
  }
  // Data limits (Remediation final corrections, Section 2): extraction never stores more than the editor could save
  // again. If a document ever exceeded a limit, NONE of its findings / purity / quantity structures are recorded (never
  // a part of them) and the reason is shown; the values stay readable in the PDF for manual entry.
  const problem = structuredLimitProblem({ testResults: patch.testResults, purityData: patch.purityData, quantityData: patch.quantityData });
  if (problem) {
    delete patch.testResults; delete patch.purityData; delete patch.quantityData;
    report.rejected.push({ field: "laboratory findings, purity and quantity", value: "(whole structure)", reason: `none recorded (never a part) — ${problem.replace(" Nothing was saved — no data was cut.", "")} Enter them by hand from the PDF` });
    report.notes.push(`Not recorded automatically: ${problem}`);
  }
  return { report, lotNumber: values.lotNumber ?? null, patch };
}

const IDENTITY_FIELDS = ["productSlug", "sizeLabel", "strengthId", "lotNumber", "laboratoryId"];

// Splits extraction proposals against a record: values for fields NOT set by hand are applicable; a different value
// for a field set by hand becomes a discrepancy for the administrator (never applied silently).
function splitProposals(record: CoaRecord, patch: RecordPatch, report: ExtractionReport, opts: { skip?: string[] } = {}) {
  const apply: Record<string, unknown> = {};
  const discrepancies: NonNullable<ExtractionReport["discrepancies"]> = [];
  const sourceOf = (k: string) => report.found[k === "strengthId" || k === "sizeLabel" ? "strength" : k === "productSlug" ? "compoundName" : k === "laboratoryId" ? "laboratoryName" : k]?.source ?? "";
  // Findings, purity and quantity: merged item by item (Remediation; removed items never come back).
  const structured = mergeStructured(record, patch, report);
  Object.assign(apply, structured.apply);
  discrepancies.push(...structured.discrepancies);
  // The legacy single fields follow the structured data (derive) — not compared on their own.
  const structuredKeys = ["testResults", "purityData", "quantityData", ...(patch.purityData ? ["purityResult", "purityPercent"] : []), ...(patch.quantityData ? ["quantityResult", "quantityMg"] : [])];
  for (const [k, v] of Object.entries(patch)) {
    if (opts.skip?.includes(k) || structuredKeys.includes(k)) continue;
    const current = (record as Record<string, unknown>)[k];
    const same = sameValue(current, v);
    if (same) continue;
    if (record.manualFields.includes(k) || (k === "sizeLabel" && record.manualFields.includes("strengthId"))) {
      if (k === "testResults" || k === "sizeLabel") continue;
      discrepancies.push({ field: k, current: current === null || current === undefined ? null : String(current), extracted: String(v), source: sourceOf(k) });
      continue;
    }
    apply[k] = v;
  }
  return { apply: apply as RecordPatch, discrepancies };
}

// --- Upload: the four operations ------------------------------------------------------------------------------------

export type UploadMode = "new_lot" | "historical_lot" | "retest";
export type UploadOptions = {
  mode?: UploadMode;
  lotNumber?: string | null; // typed by the administrator (required for Add Historical Lot; the chosen lot for Add Retest)
  effectiveDate?: string | null; // Add Historical Lot: YYYY-MM-DD, Central Time
  reason?: string | null; // Add Historical Lot: why it is entered late
  asNew?: boolean;
};

export type UploadOutcome =
  | { ok: true; record: AdminRecord }
  | {
      ok: false;
      status: number;
      error: string;
      recordId?: string;
      // An existing report with the same lot and report number, or an existing lot: the administrator decides.
      conflict?: { kind: "duplicate_pdf" | "same_report" | "existing_lot"; recordId: string; lotNumber: string | null; labReportId: string | null; productSlug: string | null; sizeLabel: string | null; published: boolean; deleted: boolean };
    };

const conflictOf = (kind: "duplicate_pdf" | "same_report" | "existing_lot", r: CoaRecord) => ({
  kind, recordId: r.id, lotNumber: r.lotNumber, labReportId: r.labReportId, productSlug: r.productSlug, sizeLabel: r.sizeLabel, published: isPublished(r), deleted: Boolean(r.deletedAt),
});

// A new record from a PDF, through one of three operations (Replace Existing COA is uploadCorrection):
// - new_lot:        an ordinary newly tested lot. If its lot number is already in the system, nothing is saved: the
//                   administrator chooses Add Retest or Replace Existing COA instead (no silent inference).
// - historical_lot: a legitimate older lot entered late, with its effective chronological date and the reason. The
//                   lot must be new to the system. The true entry time is kept separately.
// - retest:         another genuine report of an EXISTING lot. The lot (and so its product, strength, chronology and
//                   colors) is the one chosen; nothing about the lot is reset.
// Identical bytes already stored → refused. Same lot AND same report number as an existing report → refused, pointing
// at it (a correction is uploaded from that record).
export async function uploadCertificate(bytes: Uint8Array, fileName: string, isTest: boolean, actor: string, opts: UploadOptions = {}): Promise<UploadOutcome> {
  const mode: UploadMode = opts.mode ?? "new_lot";
  const typedLot = clip(opts.lotNumber, 120) || null;
  const reason = clip(opts.reason);
  let effectiveAt: string | null = null;
  if (mode === "historical_lot") {
    if (!typedLot) return { ok: false, status: 400, error: "Enter the actual VeriCert lot number of the historical lot." };
    if (!opts.effectiveDate || !isIsoDate(opts.effectiveDate)) return { ok: false, status: 400, error: "Enter the lot's effective chronological date (YYYY-MM-DD)." };
    if (opts.effectiveDate > today()) return { ok: false, status: 400, error: "A historical lot's effective date can't be in the future." };
    if (reason.length < 3) return { ok: false, status: 400, error: "Say why this older lot is being entered now." };
    effectiveAt = centralMidnightIso(opts.effectiveDate);
  }
  if (mode === "retest" && !typedLot) return { ok: false, status: 400, error: "Choose the existing lot this retest belongs to." };

  const inspection = await inspectPdf(bytes);
  if (!inspection.ok) return { ok: false, status: 400, error: inspection.reason };
  const ctx = await context();
  const dup = await findFileBySha(sha256(bytes));
  if (dup) {
    const r = dup.recordId ? ctx.records.find((x) => x.id === dup.recordId) : null;
    return { ok: false, status: 409, error: "This exact PDF has already been uploaded.", recordId: dup.recordId ?? undefined, conflict: r ? conflictOf("duplicate_pdf", r) : undefined };
  }
  const { report, lotNumber: extractedLot, patch } = await proposeFromText(inspection.text, inspection.pageCount, inspection.hasTextLayer, ctx, inspection.lines);
  const liveIn = (lot: string) => ctx.records.filter((r) => !r.deletedAt && r.lotNumber && lotKeyOf(r.lotNumber) === lotKeyOf(lot));

  // The lot this record belongs to.
  let lotNumber = typedLot ?? extractedLot;
  const identity: RecordPatch = {};
  if (mode === "retest") {
    const existing = liveIn(typedLot!);
    const lotRow = ctx.lots.find((l) => l.lotKey === lotKeyOf(typedLot!));
    if (!existing.length || !lotRow) return { ok: false, status: 404, error: `Lot ${typedLot} has no report in the system. A retest belongs to an existing lot — enter it as a New Lot instead.` };
    lotNumber = lotRow.lotNumber;
    const ref = existing.find((r) => r.strengthId) ?? existing[0];
    // The retest takes the lot's identity; what the PDF prints is checked against it (identity findings).
    Object.assign(identity, { productSlug: ref.productSlug, strengthId: ref.strengthId, sizeLabel: ref.sizeLabel });
  } else if (lotNumber) {
    const existing = liveIn(lotNumber);
    const lotRow = await getLot(lotNumber);
    if (!opts.asNew && patch.labReportId) {
      const same = existing.find((r) => norm(r.labReportId) === norm(patch.labReportId));
      if (same) {
        return { ok: false, status: 409, error: `Lot ${lotNumber} already has a report numbered ${patch.labReportId}. If this is a corrected version of that report, use Replace Existing COA on that record. Nothing was saved.`, recordId: same.id, conflict: conflictOf("same_report", same) };
      }
    }
    if (existing.length || (mode === "historical_lot" && lotRow)) {
      const ref = existing[0];
      return {
        ok: false, status: 409,
        error: `Lot ${lotNumber} is already in the system. For another genuine report of this lot use Add Retest; for a corrected report use Replace Existing COA. Nothing was saved.`,
        recordId: ref?.id, conflict: ref ? conflictOf("existing_lot", ref) : undefined,
      };
    }
  }

  const safeName = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "certificate.pdf";
  const file = await storeFile(bytes, { fileName: safeName, pageCount: inspection.pageCount, textLayer: inspection.text }, actor);
  const base = await createRecord({ lotNumber: null, fileId: file.id, isTest, extraction: report }, actor);
  // A typed lot number (historical / retest, or New Lot when typed) is the administrator's own entry.
  const manual = typedLot ? ["lotNumber", ...(mode === "retest" ? ["productSlug", "strengthId"] : [])] : [];
  const derived = derive(base, { ...patch, ...identity, ...(lotNumber ? { lotNumber } : {}) }, ctx);
  await updateRecord(base.id, { ...derived, entryKind: mode as EntryKind, manualFields: manual, reviewStatus: "needs_review", approvalStatus: "pending", publicVisibility: "hidden" }, actor);
  if (lotNumber && mode !== "retest") {
    await ensureLot(lotNumber, derived.productSlug ?? null, derived.sizeLabel ?? null, base.createdAt, {
      strengthId: derived.strengthId ?? null,
      effective: effectiveAt ? { at: effectiveAt, reason, by: actor } : null,
    });
  }

  await audit(base.id, "uploaded", actor, { fileName: safeName, sha256: file.sha256, sizeBytes: file.sizeBytes, pages: inspection.pageCount, isTest, operation: mode, lotKey: lotNumber ? lotKeyOf(lotNumber) : null });
  await audit(base.id, "extracted", actor, { method: report.method, model: report.model, found: report.found, missing: report.missing, rejected: report.rejected, matched: patch, lotNumber: extractedLot });
  if (mode === "historical_lot") await audit(base.id, "historical_lot_entered", actor, { lotKey: lotKeyOf(lotNumber!), effectiveDate: opts.effectiveDate, effectiveOrderingAt: effectiveAt, reason });
  if (mode === "retest") await audit(base.id, "retest_associated", actor, { lotKey: lotKeyOf(lotNumber!) });
  await logActivity(actor, "coa.uploaded", `${mode}: ${lotNumber ?? "(no lot found)"}${isTest ? " [TEST]" : ""}`);
  return { ok: true, record: (await adminRecord(base.id))! };
}

// REPLACE EXISTING COA: a corrected laboratory PDF for this exact report (the same testing event, explicitly chosen).
// - Published report: a pending CORRECTION revision. The published PDF, report number, link, dates and findings stay
//   public, untouched, until the correction is reviewed, its own laboratory link is confirmed, it is explicitly
//   approved (approve_revision, Section 25.1), and it is published — then everything is replaced together, atomically
//   (store.ts applyRevision, which re-checks the approval inside the transaction). The corrected PDF may carry a new
//   laboratory report number and verification URL.
// - Unpublished report: the draft takes the corrected PDF directly and goes back to review.
// Product, strength and lot never change through a correction (that is identity resolution, not a correction). Values
// set by hand are not overwritten: where the corrected PDF reads differently they are listed for review.
export async function uploadCorrection(recordId: string, bytes: Uint8Array, fileName: string, actor: string, reason: string | null = null): Promise<UploadOutcome> {
  const record = await getRecord(recordId);
  if (!record) return { ok: false, status: 404, error: "Record not found." };
  if (record.deletedAt) return { ok: false, status: 409, error: "This record is deleted. Restore it first." };
  if (record.approvalStatus === "rejected") return { ok: false, status: 409, error: "A rejected record is closed." };
  const inspection = await inspectPdf(bytes);
  if (!inspection.ok) return { ok: false, status: 400, error: inspection.reason };
  const dup = await findFileBySha(sha256(bytes));
  if (dup) return { ok: false, status: 409, error: "This exact PDF has already been uploaded.", recordId: dup.recordId ?? undefined };
  const ctx = await context();
  const { report, lotNumber, patch } = await proposeFromText(inspection.text, inspection.pageCount, inspection.hasTextLayer, ctx, inspection.lines);
  if (lotNumber && lotKeyOf(lotNumber) !== lotKeyOf(record.lotNumber ?? "")) report.notes.push(`The corrected PDF prints lot ${lotNumber}, not ${record.lotNumber ?? "—"}. A correction keeps the lot; check the document.`);
  if (patch.labReportId && norm(patch.labReportId) !== norm(record.labReportId)) report.notes.push(`The corrected PDF carries report number ${patch.labReportId} (was ${record.labReportId ?? "—"}). It replaces the old one when the correction is published.`);
  const { apply, discrepancies } = splitProposals(record, patch, report, { skip: IDENTITY_FIELDS });
  report.discrepancies = discrepancies;
  const safeName = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "corrected-certificate.pdf";
  const file = await storeFile(bytes, { fileName: safeName, pageCount: inspection.pageCount, textLayer: inspection.text }, actor);
  const derivedPatch = derive(record, { ...apply, extraction: report }, ctx);
  const why = clip(reason) || null;

  if (isPublished(record)) {
    // Its own review and its own link confirmation: the published version's confirmation doesn't carry over.
    await savePendingRevision(record.id, "correction", { ...derivedPatch, reviewStatus: "needs_review", ...NO_CONFIRMATION }, file.id, actor);
    await audit(record.id, "correction_uploaded", actor, { fileName: safeName, sha256: file.sha256, reason: why, notes: report.notes, applied: apply, discrepancies, pending: true, lotKey: record.lotNumber ? lotKeyOf(record.lotNumber) : null });
  } else {
    await updateRecord(record.id, { ...derivedPatch, reviewStatus: "needs_review", ...(record.approvalStatus === "approved" ? { approvalStatus: "pending", approvedAt: null, approvedBy: null } : {}) }, actor);
    await replaceRecordFile(record.id, file.id, actor); // the replaced file is kept, unreferenced, for the record
    await audit(record.id, "correction_uploaded", actor, { fileName: safeName, sha256: file.sha256, previousFileId: record.fileId, reason: why, notes: report.notes, applied: apply, discrepancies, pending: false });
  }
  await logActivity(actor, "coa.correction_uploaded", record.lotNumber ?? "(no lot)");
  return { ok: true, record: (await adminRecord(record.id))! };
}

// RE-EXTRACT PDF: reads the stored original again (the pending correction's PDF when there is one). Fields nobody set
// by hand are updated — on a published report only through the pending revision, never directly on the public
// version. A different reading of a field set by hand is listed as a discrepancy; it is applied only when the
// administrator accepts it (accept_extracted).
async function reextract(record: CoaRecord, actor: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const revision = await pendingRevision(record.id);
  const fileId = revision?.fileId ?? record.fileId;
  if (!fileId) return { ok: false, status: 409, error: "There's no PDF to read." };
  const file = await readFile(fileId);
  if (!file) return { ok: false, status: 404, error: "The PDF couldn't be read." };
  const inspection = await inspectPdf(new Uint8Array(file.bytes));
  if (!inspection.ok) return { ok: false, status: 400, error: inspection.reason };
  const ctx = await context();
  const base = revision ? merged(record, revision) : record;
  const { report, lotNumber, patch } = await proposeFromText(inspection.text, inspection.pageCount, inspection.hasTextLayer, ctx, inspection.lines);
  const published = isPublished(record);
  // Identity (product, strength, lot, laboratory) is never changed by re-extraction on a report that already has it.
  const skip = IDENTITY_FIELDS.filter((k) => (base as Record<string, unknown>)[k]);
  const { apply, discrepancies } = splitProposals(base, { ...patch, ...(lotNumber && !base.lotNumber ? { lotNumber } : {}) }, report, { skip });
  report.discrepancies = discrepancies;
  const derivedPatch = derive(base, { ...apply, extraction: report }, ctx);
  if (published) {
    await savePendingRevision(record.id, revision?.kind ?? "edit", { ...derivedPatch, reviewStatus: "needs_review" }, null, actor);
  } else {
    await updateRecord(record.id, { ...derivedPatch, ...(Object.keys(apply).length ? { reviewStatus: "needs_review" } : {}), ...(Object.keys(apply).length && record.approvalStatus === "approved" ? { approvalStatus: "pending", approvedAt: null, approvedBy: null } : {}) }, actor);
    if (derivedPatch.lotNumber) await ensureLot(derivedPatch.lotNumber, derivedPatch.productSlug ?? record.productSlug, derivedPatch.sizeLabel ?? record.sizeLabel, new Date().toISOString(), { strengthId: derivedPatch.strengthId ?? record.strengthId });
  }
  await audit(record.id, "re_extracted", actor, { method: report.method, fromFile: fileId, applied: apply, discrepancies, intoRevision: published, rejected: report.rejected });
  await logActivity(actor, "coa.re_extracted", record.lotNumber ?? "(no lot)");
  return { ok: true };
}

// --- Edit ------------------------------------------------------------------------------------------------------------

const EDITABLE = new Set([
  "lotNumber", "productSlug", "sizeLabel", "strengthId", "laboratoryId", "labReportId", "testedOn", "issuedOn", "purityResult", "purityPercent",
  "quantityResult", "quantityMg", "appearance", "testResults", "verificationUrl", "purityData", "quantityData",
]);
// The association of published documentation with a product, strength and lot. An ordinary edit never moves a PUBLISHED
// report to another one, and never takes it off the public site as a side effect: a genuine association conflict goes
// through the explicit, audited workflows — Withdraw (unpublish, with a reason) or an identity resolution — and the
// association is then corrected on the unpublished record (final corrections, Section 3). The laboratory is not part of
// it: a laboratory change on a published report is a change of laboratory documentation and goes into the pending
// revision, with renewed review, a confirmation bound to the new laboratory, approval and publication.
const ASSOCIATION = new Set(IDENTITY_FIELDS.filter((k) => k !== "laboratoryId"));
// Changing these on a published report goes into the pending revision, with its own review and link confirmation; the
// published version stays public until the revision is published (Phase 1, Conflict H corrected).
const RECONFIRM = new Set(["labReportId", "verificationUrl", "laboratoryId"]);
// Clears a laboratory-link confirmation: every part of its binding (URL, report number, PDF, laboratory) together.
const NO_CONFIRMATION = { linkConfirmedUrl: null, linkConfirmedAt: null, linkConfirmedBy: null, linkConfirmedReportId: null, linkConfirmedFileSha: null, linkConfirmedLaboratoryId: null } as const;

// Remediation final corrections (Section 2): text is REFUSED, never cut, past its limit (limits.ts). `what` names the
// field in the administrator-facing message. Internal identifiers (ids, keys) are still bounded by slicing: they are
// generated by VeriCert, not laboratory data.
const optText = (v: unknown, kind: TextKind, what: string) => limitedText(v, kind, what);
function cleanTest(t: Record<string, unknown>, idx = 0): TestResult | string {
  const at = `Laboratory finding ${idx + 1}`;
  const name = limitedText(t.name, "name", `${at} name`) ?? "";
  const status = String(t.status ?? "");
  if (!name || !(TEST_STATUSES as readonly string[]).includes(status)) return "Each test needs a name and a status.";
  const what = `${at} (${name})`;
  const result = optText(t.result, "result", `${what} result`);
  for (const v of [t.name, t.method, t.result, t.limit, t.unit, t.qualifier, t.reportedStatus]) if (typeof v === "string" && /[\u0000-\u001F\u007F]/.test(v)) return "A test field contains control characters.";
  const finding = parseFinding(result);
  const numeric = t.numeric === null || t.numeric === undefined || t.numeric === "" ? finding.numeric : Number(t.numeric);
  if (numeric !== null && !Number.isFinite(numeric)) return "A test's numeric value must be a number.";
  return {
    key: String(t.key ?? name).toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40),
    name,
    method: optText(t.method, "method", `${what} method`),
    result,
    status: status as TestResult["status"],
    numeric,
    unit: optText(t.unit, "unit", `${what} unit`) ?? finding.unit,
    qualifier: (typeof t.qualifier === "string" && /^(<=?|>=?|≤|≥|ND|BLQ|LOQ)$/.test(t.qualifier.trim()) ? t.qualifier.trim() : null) ?? finding.qualifier,
    limit: optText(t.limit, "limit", `${what} limit`),
    reportedStatus: optText(t.reportedStatus, "status", `${what} printed status`),
    source: optText(t.source, "source", `${what} source passage`),
    // Remediation fields (kept only when sent; trackEdits sets origin / corrected server-side).
    ...(t.id ? { id: String(t.id).slice(0, 60) } : {}),
    ...(t.definitionId ? { definitionId: String(t.definitionId).slice(0, 60) } : {}),
    ...(t.category ? { category: String(t.category).slice(0, 30) } : {}),
    ...(t.page !== undefined && t.page !== null && Number.isInteger(Number(t.page)) ? { page: Number(t.page) } : {}),
    ...(optText(t.footnote, "footnote", `${what} footnote`) ? { footnote: optText(t.footnote, "footnote", `${what} footnote`)! } : {}),
    ...(optText(t.sample, "sample", `${what} sample`) ? { sample: optText(t.sample, "sample", `${what} sample`)! } : {}),
    ...(t.origin === "extracted" || t.origin === "manual" ? { origin: t.origin } : {}),
    ...(t.review === true ? { review: true } : {}),
    ...(t.corrected === true ? { corrected: true } : {}),
    // Every analyte is kept or the save is refused — never cut (the old code kept the first 80 silently).
    ...(Array.isArray(t.analytes) && t.analytes.length
      ? (checkCount(`Analytes under ${what}`, t.analytes.length, LIMITS.analytesPerFinding), { analytes: (t.analytes as Record<string, unknown>[]).map((a, i) => cleanAnalyte(a ?? {}, i, what)) })
      : {}),
  };
}

const ctl = /[\u0000-\u001F\u007F]/;
function cleanAnalyte(a: Record<string, unknown>, i: number, parent = "the finding"): Analyte {
  const w = `Analyte ${i + 1} under ${parent}`;
  const result = optText(a.result, "result", `${w} result`);
  const f = parseFinding(result);
  return {
    id: (a.id ? String(a.id).slice(0, 60) : null) ?? `a${i + 1}`, name: (optText(a.name, "name", `${w} name`) ?? "").replace(ctl, ""), method: optText(a.method, "method", `${w} method`), result,
    unit: optText(a.unit, "unit", `${w} unit`), loq: optText(a.loq, "loq", `${w} LOQ`), lod: optText(a.lod, "loq", `${w} LOD`), limit: optText(a.limit, "limit", `${w} limit`), reportedStatus: optText(a.reportedStatus, "status", `${w} printed status`),
    sample: optText(a.sample, "sample", `${w} sample`), page: Number.isInteger(Number(a.page)) && a.page !== null ? Number(a.page) : null, source: optText(a.source, "source", `${w} source passage`),
    origin: a.origin === "extracted" ? "extracted" : "manual", numeric: f.numeric, qualifier: f.qualifier, ...(a.corrected === true ? { corrected: true } : {}),
  };
}
function cleanMeasurements(v: unknown, kind: string): Measurement[] | string {
  if (!Array.isArray(v)) return `Invalid ${kind} measurements.`;
  checkCount(`${kind === "purity" ? "Purity" : "Measured quantity"} results`, v.length, LIMITS.measurements);
  const out: Measurement[] = [];
  for (const [i, raw] of (v as Record<string, unknown>[]).entries()) {
    const m = raw ?? {};
    const w = `${kind === "purity" ? "Purity" : "Measured quantity"} result ${i + 1}`;
    const printed = optText(m.printed, "printed", `${w} (as printed)`);
    if (!printed) return `Each ${kind} measurement needs its printed result.`;
    for (const x of [m.printed, m.sample, m.method, m.note, m.componentKey]) if (typeof x === "string" && ctl.test(x)) return `A ${kind} field contains control characters.`;
    const ck = optText(m.componentKey, "name", `${w} component`);
    out.push({
      id: (m.id ? String(m.id).slice(0, 60) : null) ?? `${kind}-${i + 1}`, componentKey: ck ? componentKey(ck) : null, sample: optText(m.sample, "sample", `${w} sample`),
      position: i + 1, printed, method: optText(m.method, "method", `${w} method`), page: Number.isInteger(Number(m.page)) && m.page !== null && m.page !== undefined ? Number(m.page) : null,
      source: optText(m.source, "source", `${w} source passage`), origin: m.origin === "extracted" ? "extracted" : "manual", ...(m.review === true ? { review: true } : {}),
      ...(m.corrected === true ? { corrected: true } : {}), ...(optText(m.note, "note", `${w} note`) ? { note: optText(m.note, "note", `${w} note`)! } : {}),
    });
  }
  return out;
}
const statementOf = (v: unknown, what: string) => {
  const s = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  const printed = s ? optText(s.printed, "statement", what) : null;
  return printed && !ctl.test(printed) ? { printed, page: Number.isInteger(Number(s!.page)) && s!.page !== null ? Number(s!.page) : null, source: optText(s!.source, "source", `${what} source passage`) } : null;
};
const LOCATED = ["extracted", "incomplete", "not_located", "manual"] as const;
function cleanStructured(k: "purityData" | "quantityData", v: unknown): PurityData | QuantityData | null | string {
  if (v === null) return null;
  if (!v || typeof v !== "object") return `Invalid ${k}.`;
  const o = v as Record<string, unknown>;
  const ms = cleanMeasurements(o.measurements ?? [], k === "purityData" ? "purity" : "quantity");
  if (typeof ms === "string") return ms;
  const located = (LOCATED as readonly string[]).includes(String(o.located)) ? (o.located as PurityData["located"]) : "manual";
  if (k === "purityData") return { measurements: ms, notPerformed: statementOf(o.notPerformed, "Purity 'not performed' statement"), located };
  if (!Array.isArray(o.components ?? [])) return "Invalid quantity components.";
  checkCount("Blend components", ((o.components as unknown[]) ?? []).length, LIMITS.components);
  const components: QuantityComponent[] = [];
  for (const [ci, c] of ((o.components as Record<string, unknown>[]) ?? []).entries()) {
    const name = optText(c?.name, "name", `Blend component ${ci + 1} name`);
    if (!name || ctl.test(name)) return "Each component needs a name.";
    const mg = c.labeledMg === null || c.labeledMg === undefined || c.labeledMg === "" ? null : Number(c.labeledMg);
    if (mg !== null && (!Number.isFinite(mg) || mg <= 0 || mg > 100000)) return "A labeled component quantity must be a positive number of mg.";
    // Only a manual labeled quantity is taken from the client; catalog quantities are re-read from the catalog (derive).
    components.push({ key: componentKey(name), name, productSlug: c.productSlug ? String(c.productSlug).slice(0, 120) : null, labeledMg: c.labeledSource === "manual" ? mg : null, labeledSource: c.labeledSource === "manual" && mg !== null ? "manual" : null });
  }
  return { components, measurements: ms, reportedTotal: statementOf(o.reportedTotal, "Laboratory-reported total"), notPerformed: statementOf(o.notPerformed, "Quantity 'not performed' statement"), located };
}

// A limit exceeded anywhere refuses the WHOLE save with the limit and what was submitted (limits.ts) — nothing is cut,
// nothing is partially saved.
function clean(input: Record<string, unknown>): { patch: RecordPatch; error?: string } {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(input)).length;
    checkCount("Size of this save (bytes)", bytes, LIMITS.requestBytes);
    return cleanFields(input);
  } catch (e) {
    if (e instanceof LimitError) return { patch: {} as RecordPatch, error: e.message };
    throw e;
  }
}
const SCALAR_TEXT: Record<string, [TextKind, string]> = {
  purityResult: ["result", "Purity result"], quantityResult: ["result", "Measured quantity result"], appearance: ["result", "Appearance"],
  lotNumber: ["sample", "Lot number"], labReportId: ["sample", "Laboratory report number"], productSlug: ["name", "Product"], sizeLabel: ["name", "Strength"],
  strengthId: ["name", "Strength"], laboratoryId: ["name", "Laboratory"], testedOn: ["sample", "Date tested"], issuedOn: ["sample", "Date issued"],
  verificationUrl: ["limit", "Laboratory verification link"],
};
function cleanFields(input: Record<string, unknown>): { patch: RecordPatch; error?: string } {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!EDITABLE.has(k)) continue;
    if (k === "purityPercent" || k === "quantityMg") {
      if (v === null || v === "") { patch[k] = null; continue; }
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || (k === "purityPercent" && n > 100)) return { patch, error: `${k === "purityPercent" ? "Purity" : "Quantity"} must be a number${k === "purityPercent" ? " from 0 to 100" : ""}.` };
      patch[k] = n;
      continue;
    }
    if (k === "purityData" || k === "quantityData") {
      const c = cleanStructured(k, v);
      if (typeof c === "string") return { patch, error: c };
      patch[k] = c;
      continue;
    }
    if (k === "testResults") {
      // Remediation: a certificate's documented findings (Section 16) can exceed Phase 1's 30.
      if (!Array.isArray(v)) return { patch, error: "Invalid test results." };
      checkCount("Laboratory findings", v.length, LIMITS.findings);
      const tests: TestResult[] = [];
      for (const [ti, t] of (v as Record<string, unknown>[]).entries()) {
        const c = cleanTest(t ?? {}, ti);
        if (typeof c === "string") return { patch, error: c };
        tests.push(c);
      }
      patch[k] = tests;
      continue;
    }
    if (v === null || v === undefined) { patch[k] = null; continue; }
    if (typeof v !== "string") return { patch, error: `${k} must be text.` };
    if (/[\u0000-\u001F\u007F]/.test(v.replace(/[\t\r\n]/g, " "))) return { patch, error: `${k} contains control characters.` };
    const [kind, what] = SCALAR_TEXT[k] ?? (["result", k] as [TextKind, string]);
    patch[k] = limitedText(v, kind, what);
  }
  return { patch: patch as RecordPatch };
}

// SAVE CHANGES. Works on incomplete drafts: nothing here requires extraction to have worked, a field to be filled, or a
// warning to be cleared, and nothing here publishes. Every field saved by hand is remembered (manual_fields) so
// extraction never overwrites it.
export async function editRecord(id: string, input: Record<string, unknown>, actor: string): Promise<{ ok: true; record: AdminRecord; revision?: boolean } | { ok: false; status: number; error: string }> {
  const record = await getRecord(id);
  if (!record) return { ok: false, status: 404, error: "Record not found." };
  if (record.deletedAt) return { ok: false, status: 409, error: "This record is deleted. Restore it to edit it." };
  if (record.approvalStatus === "rejected") return { ok: false, status: 409, error: "A rejected record is closed. Upload the certificate again to start a new record." };
  const { patch, error } = clean(input);
  if (error) return { ok: false, status: 400, error };
  // A strength chosen by id makes the label follow it (and vice versa) — compare against the record's own values.
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !sameValue((record as Record<string, unknown>)[k], v)));
  if ("strengthId" in changed && !("sizeLabel" in changed)) delete (changed as Record<string, unknown>).sizeLabel;
  if ("sizeLabel" in changed && "strengthId" in patch && !("strengthId" in changed)) delete (changed as Record<string, unknown>).sizeLabel;
  if (Object.keys(changed).length === 0) return { ok: true, record: (await adminRecord(id))! };
  // Remediation: removed extracted items → the ledger; edited extracted items → marked corrected (server-side).
  const tracked = trackEdits(record, changed as RecordPatch, actor);
  Object.assign(changed, tracked.patch);
  const keys = Object.keys(changed).filter((k) => k !== "removedItems");
  const manualFields = Array.from(new Set([...record.manualFields, ...keys]));
  const ctx = await context();
  const diff: Record<string, unknown> = Object.fromEntries(keys.map((k) => [k, { from: (record as Record<string, unknown>)[k] ?? null, to: (changed as Record<string, unknown>)[k] ?? null }]));
  if (tracked.removed.length) diff.removedExtractedItems = tracked.removed.map((r) => ({ kind: r.kind, label: r.label, fingerprint: r.fingerprint }));
  if (tracked.corrected.length) diff.correctedExtractedItems = tracked.corrected;

  // Published report: an ordinary edit never moves it to another product, strength or lot (see ASSOCIATION).
  if (isPublished(record) && keys.some((k) => ASSOCIATION.has(k))) {
    return {
      ok: false,
      status: 409,
      error: "This certificate is published, so an ordinary edit can't move it to another product, strength or lot. If it is attached to the wrong one, withdraw it first (Withdraw, with the reason), or record an identity resolution if the laboratory document uses another genuine identifier. The published certificate was not changed.",
    };
  }

  // Published report → every change (laboratory included) goes into a pending revision; the published version stays
  // public until the revision is reviewed, its link confirmed where applicable, approved and published.
  if (isPublished(record)) {
    const content = derive(record, changed as RecordPatch, ctx);
    const reconfirm = keys.some((k) => RECONFIRM.has(k));
    await savePendingRevision(id, "edit", {
      ...content,
      reviewStatus: "needs_review",
      ...(reconfirm ? NO_CONFIRMATION : {}),
    }, null, actor);
    await updateRecord(id, { manualFields }, actor);
    await audit(id, "revision_saved", actor, diff);
    if (reconfirm) await audit(id, "link_confirmation_invalidated", actor, { scope: "pending revision", changed: keys.filter((k) => RECONFIRM.has(k)), ...(keys.includes("laboratoryId") ? { laboratory: { from: record.laboratoryId, to: (changed as RecordPatch).laboratoryId ?? null } } : {}) });
    return { ok: true, record: (await adminRecord(id))!, revision: true };
  }

  // Not published (a draft, or approved but not or no longer public): the record itself changes.
  const derived = derive(record, changed as RecordPatch, ctx);
  derived.reviewStatus = "needs_review";
  if (record.approvalStatus === "approved") {
    derived.approvalStatus = "pending";
    derived.publicVisibility = "hidden";
    derived.publishedAt = null;
    derived.publishedBy = null;
    derived.approvedAt = null;
    derived.approvedBy = null;
  }
  derived.manualFields = manualFields;
  // Choosing another laboratory withdraws the link confirmation outright (Section 15.4) — including when the old and
  // new laboratory share an approved host, so the same URL stays structurally valid. A renewed confirmation is needed.
  if (keys.includes("laboratoryId") && record.linkConfirmedAt) Object.assign(derived, NO_CONFIRMATION);
  try {
    await updateRecord(id, derived, actor);
  } catch (err) {
    if (/coa_records_lot_report|duplicate key/i.test(String(err))) return { ok: false, status: 409, error: "Another record already holds this lot number with this laboratory report number." };
    throw err;
  }
  const lot = (changed as RecordPatch).lotNumber ?? null;
  if (lot) await ensureLot(lot, derived.productSlug ?? record.productSlug, derived.sizeLabel ?? record.sizeLabel, new Date().toISOString(), { strengthId: derived.strengthId ?? record.strengthId });
  else if (record.lotNumber && derived.strengthId) await ensureLot(record.lotNumber, derived.productSlug ?? record.productSlug, derived.sizeLabel ?? record.sizeLabel, record.createdAt, { strengthId: derived.strengthId });
  await audit(id, "edited", actor, diff);
  if (keys.includes("verificationUrl")) await audit(id, "link_changed", actor, { from: record.verificationUrl, to: (changed as RecordPatch).verificationUrl ?? null });
  if (keys.some((k) => RECONFIRM.has(k)) && record.linkConfirmedAt) await audit(id, "link_confirmation_invalidated", actor, { changed: keys.filter((k) => RECONFIRM.has(k)), ...(keys.includes("laboratoryId") ? { laboratory: { from: record.laboratoryId, to: (changed as RecordPatch).laboratoryId ?? null } } : {}) });
  if (record.approvalStatus === "approved") {
    await audit(id, "approval_withdrawn", actor, { reason: "The certificate data changed after approval; it needs approval again." });
  }
  return { ok: true, record: (await adminRecord(id))! };
}

// --- Decisions ---------------------------------------------------------------------------------------------------------

export type Action =
  | "mark_reviewed"
  | "review_revision"
  | "approve"
  | "reject"
  | "publish"
  | "unpublish"
  | "confirm_link"
  | "confirm_revision_link"
  | "acknowledge_warnings"
  | "approve_revision"
  | "publish_revision"
  | "discard_revision"
  | "restore"
  | "acknowledge_alert"
  | "resolve_identity"
  | "reextract"
  | "accept_extracted"
  | "set_lot_colors"
  | "set_lot_effective_date";

export const ACTIONS: Action[] = [
  "mark_reviewed", "review_revision", "approve", "reject", "publish", "unpublish", "confirm_link", "confirm_revision_link", "acknowledge_warnings",
  "approve_revision", "publish_revision", "discard_revision", "restore", "acknowledge_alert", "resolve_identity", "reextract", "accept_extracted", "set_lot_colors", "set_lot_effective_date",
];

type ActResult = { ok: true; record: AdminRecord } | { ok: false; status: number; error: string; issues?: Issue[] };
type ActOpts = { url?: string | null; payload?: Record<string, unknown> | null };

export async function act(id: string, action: Action, reason: string | null, actor: string, opts: ActOpts = {}): Promise<ActResult> {
  const current = await adminRecord(id);
  if (!current) return { ok: false, status: 404, error: "Record not found." };
  const label = `${current.lotNumber ?? "(no lot)"}${current.labReportId ? ` / ${current.labReportId}` : ""}${current.isTest ? " [TEST]" : ""}`;
  if (current.deletedAt && action !== "restore") return { ok: false, status: 409, error: "This record is deleted. Restore it first." };
  if (current.approvalStatus === "rejected" && !["restore", "acknowledge_alert"].includes(action)) return { ok: false, status: 409, error: "A rejected record is closed." };
  const blocking = () => current.issues.filter((i) => i.level === "error");
  const payload = opts.payload ?? {};
  const lotKey = current.lotNumber ? lotKeyOf(current.lotNumber) : null;

  switch (action) {
    case "mark_reviewed": {
      if (current.approvalStatus !== "pending") return { ok: false, status: 409, error: `This record is already ${current.approvalStatus}.` };
      await updateRecord(id, { reviewStatus: "reviewed" }, actor);
      await audit(id, "reviewed", actor);
      // A failed finding confirmed by review raises the persistent laboratory alert now — before any publication.
      await raiseQualityAlert(current, current.issues, actor, "reviewed");
      break;
    }
    case "review_revision": {
      const rev = current.pendingRevision;
      if (!rev) return { ok: false, status: 409, error: "There's no pending revision." };
      await savePendingRevision(id, rev.kind, { reviewStatus: "reviewed" }, null, actor);
      await audit(id, "revision_reviewed", actor, { revisionId: rev.id });
      await raiseQualityAlert(current, rev.issues, actor, "revision_reviewed");
      break;
    }
    case "confirm_link":
    case "confirm_revision_link": {
      // CONFIRM LABORATORY LINK: the administrator opened the stored link and saw this report in this PDF. Bound to the
      // laboratory record (its id — Section 15.4), the exact URL, the report number and the PDF's SHA-256; any change to
      // them needs a new confirmation (validate.ts linkConfirmed).
      const forRevision = action === "confirm_revision_link";
      const rev = forRevision ? current.pendingRevision : null;
      if (forRevision && !rev) return { ok: false, status: 409, error: "There's no pending revision." };
      const target = forRevision ? merged(current, rev!) : current;
      if (!target.verificationUrl) return { ok: false, status: 409, error: "There's no laboratory link to confirm." };
      if (!target.labReportId) return { ok: false, status: 409, error: "Enter the laboratory report number first; the confirmation is for this report." };
      if (!target.fileSha) return { ok: false, status: 409, error: "There's no PDF to confirm the link against." };
      if (!target.laboratoryId) return { ok: false, status: 409, error: "Choose the laboratory first; the confirmation is for this laboratory's record." };
      if (target.verificationDisabledAt) return { ok: false, status: 409, error: "This laboratory link was disabled for security. Enter the laboratory's new record URL." };
      if (opts.url !== undefined && opts.url !== target.verificationUrl) return { ok: false, status: 409, error: "The link changed since you opened it. Open it again and confirm the current one." };
      const lab = (await listLabs()).find((l) => l.id === target.laboratoryId) ?? null;
      const structural = checkVerificationUrl(target.verificationUrl, lab, target);
      if (!structural.ok) return { ok: false, status: 422, error: `This link can't be confirmed: ${structural.reason}` };
      const now = new Date().toISOString();
      const confirmation = { linkConfirmedUrl: target.verificationUrl, linkConfirmedBy: actor, linkConfirmedAt: now, linkConfirmedReportId: target.labReportId, linkConfirmedFileSha: target.fileSha, linkConfirmedLaboratoryId: target.laboratoryId };
      if (forRevision) await savePendingRevision(id, rev!.kind, confirmation, null, actor);
      else await updateRecord(id, confirmation, actor);
      await audit(id, forRevision ? "revision_link_confirmed" : "link_confirmed", actor, { url: target.verificationUrl, labReportId: target.labReportId, lotNumber: target.lotNumber, laboratoryId: target.laboratoryId, fileSha256: target.fileSha });
      await logActivity(actor, "coa.link_confirmed", label);
      break;
    }
    case "acknowledge_warnings": {
      // Acknowledges every advisory finding currently shown — on the record, and on its pending revision if there is
      // one (what will be published). Recorded with who and when; a finding that changes needs a new acknowledgment.
      // The finding itself is never changed: a failed result stays failed.
      const findings = [...current.issues, ...(current.pendingRevision?.issues ?? [])].filter((i) => i.level === "advisory");
      const unique = Array.from(new Map(findings.map((i) => [`${i.code}|${i.message}`, { code: i.code, message: i.message }])).values());
      if (!unique.length) return { ok: false, status: 409, error: "There are no findings to acknowledge." };
      const now = new Date().toISOString();
      const note = clip(reason) || null;
      await updateRecord(id, { warningsAcknowledged: unique, warningsAcknowledgedBy: actor, warningsAcknowledgedAt: now }, actor);
      await audit(id, "warnings_acknowledged", actor, { warnings: unique, note });
      await logActivity(actor, "coa.warnings_acknowledged", label);
      break;
    }
    case "resolve_identity": {
      // A genuine identity conflict is resolved, never acknowledged away: either the extraction candidate was wrong,
      // or the laboratory document uses another genuine identifier (e.g. the supplier's) and the association is
      // documented. Both need a note and are audited.
      const code = String(payload.code ?? "");
      const resolution = payload.resolution === "documented_association" ? "documented_association" : payload.resolution === "extraction_incorrect" ? "extraction_incorrect" : null;
      const note = clip(reason ?? payload.note);
      const issue = [...current.issues, ...(current.pendingRevision?.issues ?? [])].find((i) => i.code === code && i.level === "error" && i.code.startsWith("identity_"));
      if (!issue) return { ok: false, status: 409, error: "There's no open identity finding with that code." };
      if (!resolution) return { ok: false, status: 400, error: "Choose how it is resolved." };
      if (note.length < 3) return { ok: false, status: 400, error: "Explain the resolution (what the document shows)." };
      // Strength (Remediation final corrections, Section 3): a strength the laboratory document prints is evidence, not
      // a label — it is never resolved by association. Only an incorrect EXTRACTION CANDIDATE is corrected, and only to a
      // strength the server finds printed in the stored PDF and that matches the chosen catalog strength. A document that
      // prints no compatible strength stays blocked until the right strength is chosen.
      let correctedValue: string | undefined;
      if (code === "identity_strength") {
        if (resolution !== "extraction_incorrect") return { ok: false, status: 400, error: "A strength the laboratory document prints can't be resolved by association. Choose the matching strength, or — if the extraction read the wrong line — correct it to the strength the PDF prints." };
        // The strength the PDF prints is laboratory text: refused past 60 characters, never cut (owner Decision 6).
        correctedValue = typeof payload.correctedValue === "string" ? payload.correctedValue.trim() : "";
        if (correctedValue.length > 60) return { ok: false, status: 400, error: `The corrected strength is ${correctedValue.length} characters; the limit is 60. Nothing was saved — no data was cut.` };
        if (!correctedValue || !parseStrength(correctedValue)) return { ok: false, status: 400, error: "Enter the strength exactly as the PDF prints it (for example \"10 mg\" or \"5 mg / 5 mg\")." };
        const revision = await pendingRevision(id);
        const target = revision ? merged(current, revision) : current;
        const fileId = revision?.fileId ?? current.fileId;
        const ctx = await context();
        const file = fileId ? await readFile(fileId) : null;
        const inspection = file ? await inspectPdf(new Uint8Array(file.bytes)) : null;
        if (!inspection?.ok) return { ok: false, status: 409, error: "The PDF's text can't be read, so a strength correction can't be verified. Choose the matching strength." };
        if (!printedInDocument(correctedValue, `${inspection.text}\n${inspection.layout}`)) return { ok: false, status: 422, error: `"${correctedValue}" isn't printed in the PDF. A correction must be the strength the laboratory document actually prints.` };
        const label = target.strengthId ? ctx.products.find((p) => p.slug === target.productSlug)?.strengths.find((s) => s.id === target.strengthId)?.label ?? target.sizeLabel : target.sizeLabel;
        const cmp = compareStrength(correctedValue, label);
        if (cmp !== "same" && cmp !== "blend_total") return { ok: false, status: 409, error: `The PDF's "${correctedValue}" doesn't match the chosen strength ${label ?? "(none)"} — that is a genuine conflict. Choose the matching strength.` };
      }
      const entry: IdentityResolution = { code, message: issue.message, resolution, note, by: actor, at: new Date().toISOString(), ...(correctedValue ? { correctedValue } : {}) };
      await updateRecord(id, { identityResolutions: [...current.identityResolutions.filter((r) => r.code !== code), entry] }, actor);
      await audit(id, "identity_resolved", actor, entry);
      break;
    }
    case "reextract": {
      const out = await reextract(current, actor);
      if (!out.ok) return out;
      break;
    }
    case "accept_extracted": {
      // Explicitly replaces hand-entered values with the extracted ones the administrator selected.
      const fields = Array.isArray(payload.fields) ? payload.fields.map(String) : [];
      const target = current.pendingRevision ? merged(current, current.pendingRevision) : current;
      const disc = target.extraction?.discrepancies ?? [];
      const chosen = disc.filter((d) => fields.includes(d.field));
      if (!chosen.length) return { ok: false, status: 400, error: "Choose the extracted values to accept." };
      // Remediation: an itemized finding ("finding:…") replaces that finding; "purityData" / "quantityData" take the
      // extracted structure. Both go through the same input cleaning as an edit.
      const values: Record<string, unknown> = {};
      let tests: TestResult[] | null = null;
      for (const d of chosen) {
        if (d.field.startsWith("finding:")) {
          tests ??= [...target.testResults];
          const t = { ...(d.value as TestResult), corrected: undefined, origin: "extracted" as const };
          const i = tests.findIndex((x) => fpFinding(x) === d.field);
          if (i >= 0) tests[i] = { ...t, id: tests[i].id ?? t.id }; else tests.push(t);
        } else if (d.field === "purityData" || d.field === "quantityData") values[d.field] = d.value ?? null;
        else values[d.field] = d.extracted;
      }
      if (tests) values.testResults = tests;
      const { patch, error } = clean(values);
      if (error) return { ok: false, status: 400, error };
      const ctx = await context();
      const extraction = { ...target.extraction!, discrepancies: disc.filter((d) => !fields.includes(d.field)) };
      const derived = derive(target, { ...patch, extraction }, ctx);
      if (current.isPublished) await savePendingRevision(id, current.pendingRevision?.kind ?? "edit", { ...derived, reviewStatus: "needs_review" }, null, actor);
      else await updateRecord(id, { ...derived, reviewStatus: "needs_review", ...(current.approvalStatus === "approved" ? { approvalStatus: "pending", approvedAt: null, approvedBy: null } : {}) }, actor);
      await audit(id, "extracted_values_accepted", actor, { fields: chosen });
      break;
    }
    case "set_lot_colors": {
      // Cap / crimp colors belong to the physical lot, not the report: every report of the lot shares them, and
      // corrections and retests never touch them. Changing a recorded color is a deliberate, explained correction.
      if (!lotKey) return { ok: false, status: 409, error: "Enter the lot number first." };
      const lot = await getLot(current.lotNumber!);
      if (!lot) return { ok: false, status: 409, error: "The lot isn't recorded yet. Save the lot number first." };
      const cap = normalizeColor(payload.cap);
      const crimp = normalizeColor(payload.crimp);
      if (!cap.ok) return { ok: false, status: 400, error: `Cap color: ${cap.error}` };
      if (!crimp.ok) return { ok: false, status: 400, error: `Crimp color: ${crimp.error}` };
      const before = { cap: storedColor(lot.capColor, lot.capSwatch), crimp: storedColor(lot.crimpColor, lot.crimpSwatch) };
      const changesRecorded = (before.cap && JSON.stringify(before.cap) !== JSON.stringify(cap.color)) || (before.crimp && JSON.stringify(before.crimp) !== JSON.stringify(crimp.color));
      const note = clip(reason);
      if (changesRecorded && note.length < 3) return { ok: false, status: 400, error: "Changing a recorded color is a correction of lot metadata — say why." };
      await setLotColors(current.lotNumber!, cap.color, crimp.color, actor);
      await audit(id, "lot_colors_set", actor, { lotKey, before, after: { cap: cap.color, crimp: crimp.color }, note: note || null });
      break;
    }
    case "set_lot_effective_date": {
      // The effective chronological date of a lot entered through Add Historical Lot (an explicit, audited correction).
      if (!lotKey) return { ok: false, status: 409, error: "Enter the lot number first." };
      const lot = await getLot(current.lotNumber!);
      if (!lot) return { ok: false, status: 409, error: "The lot isn't recorded yet." };
      if (current.entryKind !== "historical_lot" && !lot.effectiveOrderingAt) return { ok: false, status: 409, error: "Only a lot entered through Add Historical Lot has an effective date. Ordinary lots keep the date they were first entered." };
      const date = String(payload.date ?? "");
      if (!isIsoDate(date)) return { ok: false, status: 400, error: "Enter the effective date (YYYY-MM-DD)." };
      if (date > today()) return { ok: false, status: 400, error: "The effective date can't be in the future." };
      const note = clip(reason);
      if (note.length < 3) return { ok: false, status: 400, error: "Say why the effective date is set or changed." };
      const at = centralMidnightIso(date);
      await setLotEffectiveDate(current.lotNumber!, at, note, actor);
      await audit(id, "lot_effective_date_set", actor, { lotKey, from: lot.effectiveOrderingAt, to: at, date, reason: note, firstUploadedAt: lot.firstUploadedAt });
      break;
    }
    case "approve": {
      // APPROVE authorizes publication. It is not a statement that every laboratory finding passed.
      if (current.approvalStatus !== "pending") return { ok: false, status: 409, error: `This record is already ${current.approvalStatus}.` };
      if (blocking().length) return { ok: false, status: 422, error: "This record can't be approved yet.", issues: blocking() };
      if (current.unacknowledged.length) return { ok: false, status: 422, error: "Acknowledge the findings first.", issues: current.unacknowledged };
      const now = new Date().toISOString();
      await updateRecord(id, { approvalStatus: "approved", approvedAt: now, approvedBy: actor }, actor);
      await audit(id, "approved", actor, { checks: current.checks, acknowledged: current.warningsAcknowledged });
      await logActivity(actor, "coa.approved", label);
      break;
    }
    case "reject": {
      if (current.approvalStatus === "rejected") return { ok: false, status: 409, error: "This record is already rejected." };
      const why = clip(reason);
      if (why.length < 3) return { ok: false, status: 400, error: "Give a reason for the rejection." };
      await updateRecord(id, { approvalStatus: "rejected", rejectionReason: why, publicVisibility: "hidden", publishedAt: null, publishedBy: null, approvedAt: null, approvedBy: null }, actor);
      await audit(id, "rejected", actor, { reason: why, wasApproved: current.approvalStatus === "approved", wasPublished: current.isPublished });
      await logActivity(actor, "coa.rejected", label);
      break;
    }
    case "publish": {
      // PUBLISH. Every hard requirement is re-checked here, server-side, at the moment of publishing.
      if (current.isTest) return { ok: false, status: 409, error: "Synthetic test records are never published. Use Preview to see how it would look." };
      if (current.approvalStatus !== "approved") return { ok: false, status: 409, error: "Approve the record before publishing it." };
      if (current.isPublished) return { ok: false, status: 409, error: "This certificate is already published." };
      if (!current.fileId) return { ok: false, status: 409, error: "A certificate can't be published without its original laboratory PDF." };
      if (!current.strengthId) return { ok: false, status: 409, error: "Choose the strength: publication needs the permanent strength." };
      if (!current.verificationUrl || !linkConfirmed(current, { requireFile: true })) return { ok: false, status: 409, error: "Open the laboratory link and confirm it shows this report, for this PDF, before publishing." };
      if (blocking().length) return { ok: false, status: 422, error: "This record can't be published yet.", issues: blocking() };
      if (current.unacknowledged.length) return { ok: false, status: 422, error: "Acknowledge the findings first.", issues: current.unacknowledged };
      // One statement: it becomes public and records who published it, together.
      const now = new Date().toISOString();
      await updateRecord(id, { publicVisibility: "public", publishedAt: now, publishedBy: actor }, actor);
      if (current.lotNumber) await ensureLot(current.lotNumber, current.productSlug, current.sizeLabel, current.createdAt, { strengthId: current.strengthId });
      await audit(id, "published", actor, { acknowledged: current.warningsAcknowledged, linkConfirmedBy: current.linkConfirmedBy, linkConfirmedAt: current.linkConfirmedAt, fileSha256: current.fileSha, lotKey });
      await logActivity(actor, "coa.published", label);
      await raiseQualityAlert(current, current.issues, actor, "published");
      break;
    }
    case "unpublish": {
      // WITHDRAW: off the public site at once (search, lot pages, the PDF route and the product page all require
      // publication). The record, its PDF, its link and its findings are kept privately. A reason is required;
      // unfavourable laboratory findings are not, by themselves, a reason to withdraw genuine documentation.
      if (!current.isPublished) return { ok: false, status: 409, error: "This certificate isn't published." };
      const why = clip(reason);
      if (why.length < 3) return { ok: false, status: 400, error: "Give the reason for withdrawing this certificate." };
      await updateRecord(id, { publicVisibility: "hidden", publishedAt: null, publishedBy: null }, actor);
      await audit(id, "unpublished", actor, { reason: why, lotKey, labReportId: current.labReportId, fileSha256: current.fileSha, verificationUrl: current.verificationUrl });
      await logActivity(actor, "coa.unpublished", label);
      break;
    }
    case "approve_revision": {
      // APPROVE REVISION (Sections 24, 25.1): the explicit approval of the changed version of a published report — a
      // corrected laboratory report or an ordinary edit alike — after its own review, applicable link confirmation and
      // acknowledged findings: the same requirements as approving a report. The same administrator may perform every
      // step. The published version stays public and untouched; nothing is published. The approval is bound to the
      // exact revision content validated here (store.ts approveRevision); any later change withdraws it.
      const rev = current.pendingRevision;
      if (!rev) return { ok: false, status: 409, error: "There's no pending revision." };
      if (!current.isPublished) return { ok: false, status: 409, error: "Only a revision of a published certificate is approved separately." };
      if (rev.approvedAt) return { ok: false, status: 409, error: "This revision is already approved." };
      const revErrors = rev.issues.filter((i) => i.level === "error");
      if (revErrors.length) return { ok: false, status: 422, error: "The revision can't be approved yet.", issues: revErrors };
      if (rev.unacknowledged.length) return { ok: false, status: 422, error: "Acknowledge the findings on the revision first.", issues: rev.unacknowledged };
      if (!(await approveRevision(rev.id, actor, rev.patch, rev.fileId))) return { ok: false, status: 409, error: "The revision changed. Reload it." };
      await audit(id, "revision_approved", actor, { revisionId: rev.id, fileSha256: rev.fileSha ?? null, labReportId: merged(current, rev).labReportId, acknowledged: current.warningsAcknowledged });
      await logActivity(actor, "coa.revision_approved", label);
      break;
    }
    case "publish_revision": {
      const rev = current.pendingRevision;
      if (!rev) return { ok: false, status: 409, error: "There's no pending revision to publish." };
      if (!current.isPublished) return { ok: false, status: 409, error: "Only a published certificate has revisions to publish." };
      const revErrors = rev.issues.filter((i) => i.level === "error");
      if (revErrors.length) return { ok: false, status: 422, error: "The revision can't be published yet.", issues: revErrors };
      if (rev.unacknowledged.length) return { ok: false, status: 422, error: "Acknowledge the findings on the revision first.", issues: rev.unacknowledged };
      if (!rev.approvedAt) return { ok: false, status: 409, error: rev.kind === "correction" ? "Approve the corrected report before publishing it." : "Approve the revision before publishing it." };
      const keys = [...new Set([...Object.keys(rev.patch), "fileId"])];
      const previous = Object.fromEntries(keys.map((k) => [k, (current as Record<string, unknown>)[k] ?? null]));
      previous.fileSha256 = current.fileSha;
      const { issues: _i, unacknowledged: _u, canPublish: _c, canApprove: _a, linkConfirmed: _l, reviewStatus: _r, ...plain } = rev;
      void _i; void _u; void _c; void _a; void _l; void _r;
      // The approval is re-checked inside the publishing transaction itself (store.ts applyRevision).
      if (!(await applyRevision(plain, rev.patch as RecordPatch, previous, actor))) return { ok: false, status: 409, error: "The revision changed or its approval was withdrawn. Nothing was published; the previous version stays public." };
      await audit(id, rev.kind === "correction" ? "report_replaced" : "revision_published", actor, { revisionId: rev.id, previous, now: rev.patch, newFileId: rev.fileId, lotKey, approvedBy: rev.approvedBy, approvedAt: rev.approvedAt });
      await logActivity(actor, rev.kind === "correction" ? "coa.report_replaced" : "coa.revision_published", label);
      await raiseQualityAlert(current, rev.issues, actor, "revision_published");
      break;
    }
    case "discard_revision": {
      if (!current.pendingRevision) return { ok: false, status: 409, error: "There's no pending revision." };
      await discardRevision(current.pendingRevision.id, actor);
      await audit(id, "revision_discarded", actor, { revisionId: current.pendingRevision.id, reason: clip(reason) || null });
      break;
    }
    case "restore": {
      if (!current.deletedAt) return { ok: false, status: 409, error: "This record isn't deleted." };
      await restoreRecord(id, actor);
      await audit(id, "restored", actor);
      await logActivity(actor, "coa.restored", label);
      break;
    }
    case "acknowledge_alert": {
      const alertId = typeof payload.alertId === "string" ? payload.alertId : current.openAlert?.id;
      const alert = current.openAlerts.find((a) => a.id === alertId);
      if (!alert) return { ok: false, status: 409, error: "There's no open laboratory quality alert on this record." };
      const note = clip(reason);
      if (note.length < 3) return { ok: false, status: 400, error: "Add a note recording your review of the failed finding." };
      await acknowledgeAlert(alert.id, note, actor);
      await audit(id, "quality_alert_acknowledged", actor, { alertId: alert.id, note, details: alert.details });
      await logActivity(actor, "coa.quality_alert_acknowledged", label);
      break;
    }
  }
  return { ok: true, record: (await adminRecord(id))! };
}

// LABORATORY QUALITY ALERT. A confirmed failed finding — at review, before any publication, and again when published —
// opens a persistent alert in Certificates until an administrator acknowledges it with a note. Laboratory-reported
// failures and results outside VeriCert's own acceptance criteria are recorded apart and never conflated. The alert
// changes nothing: not the finding, not approval, not publication, and nothing in inventory (owner decision 5). A
// finding set already alerted (open or acknowledged) isn't alerted twice; a different set raises a new alert.
export const QUALITY_ALERT_REASON = {
  laboratory: "LABORATORY QUALITY ALERT — FAILED TEST RESULT",
  criteria: "LABORATORY QUALITY ALERT — OUTSIDE VERICERT ACCEPTANCE CRITERIA",
} as const;

async function raiseQualityAlert(record: CoaRecord, issues: Issue[], actor: string, stage: string): Promise<void> {
  const f = failedFindings(issues);
  if (!f.laboratory.length && !f.criteria.length) return;
  const key = JSON.stringify([...f.laboratory, ...f.criteria].sort());
  const existing = (await listAlerts()).filter((a) => a.recordId === record.id);
  if (existing.some((a) => (a.details as { key?: string } | null)?.key === key)) return;
  const reason = f.laboratory.length ? QUALITY_ALERT_REASON.laboratory : QUALITY_ALERT_REASON.criteria;
  await createAlert(record, reason, { key, laboratory: f.laboratory, criteria: f.criteria, stage, labReportId: record.labReportId, published: isPublished(record) }, actor);
  await audit(record.id, "quality_alert_raised", actor, { reason, laboratory: f.laboratory, criteria: f.criteria, stage, lotKey: record.lotNumber ? lotKeyOf(record.lotNumber) : null });
}

// DELETE COA: recoverable. The record leaves every public path immediately (search, lot pages, PDF route), its lot's
// current/historical standing is recomputed on the next read, and the record, PDF and history are kept. Other reports
// in the same lot are untouched. A published certificate needs a reason (it is a withdrawal).
export async function removeRecord(id: string, actor: string, reason: string | null = null): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const record = await getRecord(id);
  if (!record) return { ok: false, status: 404, error: "Record not found." };
  if (record.deletedAt) return { ok: false, status: 409, error: "This record is already deleted." };
  const why = clip(reason);
  if (isPublished(record) && why.length < 3) return { ok: false, status: 400, error: "This certificate is published: give the reason for removing it." };
  await softDeleteRecord(id, actor);
  const rev = await pendingRevision(id);
  if (rev) await discardRevision(rev.id, actor);
  await audit(id, "deleted", actor, {
    lotNumber: record.lotNumber,
    labReportId: record.labReportId,
    productSlug: record.productSlug,
    sizeLabel: record.sizeLabel,
    approvalStatus: record.approvalStatus,
    wasPublished: isPublished(record),
    fileId: record.fileId,
    isTest: record.isTest,
    reason: why || null,
  });
  await logActivity(actor, "coa.deleted", `${record.lotNumber ?? "(no lot)"}${record.isTest ? " [TEST]" : ""}`);
  return { ok: true };
}

// --- Laboratory hosts: protecting published links (owner decision 12) ----------------------------------------------

const hostOf = (url: string | null) => { try { return url ? new URL(url).hostname.toLowerCase() : null; } catch { return null; } };
const allowed = (host: string, hosts: string[]) => hosts.some((h) => host === h || host.endsWith(`.${h}`));

// The records whose laboratory link would stop passing the host rule if `labId`'s hosts became `nextHosts`.
export async function affectedByHostChange(labId: string, nextHosts: string[]) {
  const records = await listRecords();
  const affected = records.filter((r) => !r.deletedAt && r.laboratoryId === labId && r.verificationUrl && !r.verificationDisabledAt)
    .filter((r) => { const h = hostOf(r.verificationUrl); return h ? !allowed(h, nextHosts.map((x) => x.toLowerCase())) : false; });
  return {
    published: affected.filter((r) => isPublished(r)).map((r) => ({ id: r.id, lotNumber: r.lotNumber, labReportId: r.labReportId, url: r.verificationUrl })),
    unpublished: affected.filter((r) => !isPublished(r)).map((r) => ({ id: r.id, lotNumber: r.lotNumber, labReportId: r.labReportId, url: r.verificationUrl })),
  };
}

// SECURITY RESPONSE: a laboratory domain that has become unsafe is withdrawn deliberately. The affected links are
// disabled (the PDF stays available; the public contract shows the independent record as unavailable), with the
// reason, administrator and time. Never a silent side effect of an ordinary settings edit.
export async function withdrawLabDomain(labId: string, removedHostsRecordIds: string[], reason: string, actor: string, details: Record<string, unknown>) {
  await disableVerificationLinks(removedHostsRecordIds, reason, actor);
  await audit(null, "lab_domain_withdrawn", actor, { labId, reason, recordIds: removedHostsRecordIds, ...details });
  for (const rid of removedHostsRecordIds) await audit(rid, "verification_link_disabled", actor, { labId, reason });
}

export { listLabs, listCriteria };
