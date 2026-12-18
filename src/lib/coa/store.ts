import { createHash, randomUUID } from "crypto";
import { query, transaction } from "@/lib/db";
import { ENTRY_KINDS } from "./types";
import type {
  AcceptanceCriteria,
  AcknowledgedWarning,
  ApprovalStatus,
  CoaLot,
  CoaRevision,
  EntryKind,
  IdentityResolution,
  InventoryAlert,
  CoaRecord,
  ExtractionReport,
  InventoryStatus,
  Laboratory,
  LotColor,
  PurityData,
  QuantityData,
  RemovedItem,
  ReviewStatus,
  TestDefinition,
  TestResult,
  VerificationStatus,
  Visibility,
} from "./types";

// Server-only Postgres store for the COA verification system (tables: scripts/coa-verification.mjs).
// Every change goes through here and writes an audit entry with the acting account.

type RecordRow = {
  id: string;
  lot_number: string;
  product_slug: string | null;
  compound_name: string | null;
  size_label: string | null;
  strength_id: string | null;
  sku: string | null;
  inventory_lot: string | null;
  laboratory_id: string | null;
  laboratory_name: string | null;
  lab_report_id: string | null;
  tested_on: string | null;
  issued_on: string | null;
  purity_result: string | null;
  purity_percent: string | number | null;
  quantity_result: string | null;
  quantity_mg: string | number | null;
  appearance: string | null;
  test_results: TestResult[] | string | null;
  file_id: string | null;
  verification_url: string | null;
  verification_status: VerificationStatus;
  verification_note: string | null;
  verification_checked_at: string | null;
  extraction: ExtractionReport | string | null;
  review_status: ReviewStatus;
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  public_visibility: Visibility;
  inventory_status: InventoryStatus;
  historical: boolean;
  disposition_on: string | null;
  is_test: boolean;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
  approved_at: string | null;
  approved_by: string | null;
  published_at: string | null;
  published_by: string | null;
  link_confirmed_url: string | null;
  link_confirmed_by: string | null;
  link_confirmed_at: string | null;
  link_confirmed_report_id: string | null;
  warnings_acknowledged: AcknowledgedWarning[] | string | null;
  warnings_acknowledged_by: string | null;
  warnings_acknowledged_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  manual_fields: string[] | string | null;
  // Phase 1 (scripts/coa-phase1.mjs)
  link_confirmed_file_sha?: string | null;
  link_confirmed_laboratory_id?: string | null;
  verification_disabled_at?: string | null;
  verification_disabled_by?: string | null;
  verification_disabled_reason?: string | null;
  entry_kind?: string | null;
  identity_resolutions?: IdentityResolution[] | string | null;
  file_sha?: string | null; // joined from coa_files
  // Phase 1 Remediation (scripts/coa-remediation.mjs)
  purity_data?: PurityData | string | null;
  quantity_data?: QuantityData | string | null;
  removed_items?: RemovedItem[] | string | null;
};

const json = <T>(v: T | string | null, fallback: T): T => (v === null ? fallback : typeof v === "string" ? (JSON.parse(v) as T) : v);
const num = (v: string | number | null): number | null => (v === null || v === "" ? null : Number(v));

function toRecord(r: RecordRow): CoaRecord {
  return {
    id: r.id,
    lotNumber: r.lot_number,
    productSlug: r.product_slug,
    compoundName: r.compound_name,
    sizeLabel: r.size_label,
    strengthId: r.strength_id ?? null,
    sku: r.sku,
    inventoryLot: r.inventory_lot,
    laboratoryId: r.laboratory_id,
    laboratoryName: r.laboratory_name,
    labReportId: r.lab_report_id,
    testedOn: r.tested_on,
    issuedOn: r.issued_on,
    purityResult: r.purity_result,
    purityPercent: num(r.purity_percent),
    quantityResult: r.quantity_result,
    quantityMg: num(r.quantity_mg),
    appearance: r.appearance,
    testResults: json<TestResult[]>(r.test_results, []),
    fileId: r.file_id,
    verificationUrl: r.verification_url,
    verificationStatus: r.verification_status,
    verificationNote: r.verification_note,
    verificationCheckedAt: r.verification_checked_at,
    extraction: json<ExtractionReport | null>(r.extraction, null),
    reviewStatus: r.review_status,
    approvalStatus: r.approval_status,
    rejectionReason: r.rejection_reason,
    publicVisibility: r.public_visibility,
    inventoryStatus: r.inventory_status,
    historical: r.historical,
    dispositionOn: r.disposition_on,
    isTest: r.is_test,
    createdAt: r.created_at,
    createdBy: r.created_by,
    updatedAt: r.updated_at,
    updatedBy: r.updated_by,
    approvedAt: r.approved_at,
    approvedBy: r.approved_by,
    publishedAt: r.published_at ?? null,
    publishedBy: r.published_by ?? null,
    linkConfirmedUrl: r.link_confirmed_url ?? null,
    linkConfirmedBy: r.link_confirmed_by ?? null,
    linkConfirmedAt: r.link_confirmed_at ?? null,
    linkConfirmedReportId: r.link_confirmed_report_id ?? null,
    warningsAcknowledged: json<AcknowledgedWarning[]>(r.warnings_acknowledged ?? null, []),
    warningsAcknowledgedBy: r.warnings_acknowledged_by ?? null,
    warningsAcknowledgedAt: r.warnings_acknowledged_at ?? null,
    deletedAt: r.deleted_at ?? null,
    deletedBy: r.deleted_by ?? null,
    manualFields: r.manual_fields ? parseArray(r.manual_fields) : [],
    linkConfirmedFileSha: r.link_confirmed_file_sha ?? null,
    linkConfirmedLaboratoryId: r.link_confirmed_laboratory_id ?? null,
    fileSha: r.file_sha ?? null,
    verificationDisabledAt: r.verification_disabled_at ?? null,
    verificationDisabledBy: r.verification_disabled_by ?? null,
    verificationDisabledReason: r.verification_disabled_reason ?? null,
    entryKind: (ENTRY_KINDS as readonly string[]).includes(r.entry_kind ?? "") ? (r.entry_kind as EntryKind) : null,
    identityResolutions: json<IdentityResolution[]>(r.identity_resolutions ?? null, []),
    purityData: json<PurityData | null>(r.purity_data ?? null, null),
    quantityData: json<QuantityData | null>(r.quantity_data ?? null, null),
    removedItems: json<RemovedItem[]>(r.removed_items ?? null, []),
  };
}

// Every record read carries its current PDF's SHA-256 (for binding the laboratory-link confirmation to the document).
const RECORD_SELECT = "SELECT r.*, f.sha256 AS file_sha FROM coa_records r LEFT JOIN coa_files f ON f.id = r.file_id";

// Column for each editable record field.
const COLUMNS: Record<string, string> = {
  lotNumber: "lot_number",
  productSlug: "product_slug",
  compoundName: "compound_name",
  sizeLabel: "size_label",
  strengthId: "strength_id",
  sku: "sku",
  inventoryLot: "inventory_lot",
  laboratoryId: "laboratory_id",
  laboratoryName: "laboratory_name",
  labReportId: "lab_report_id",
  testedOn: "tested_on",
  issuedOn: "issued_on",
  purityResult: "purity_result",
  purityPercent: "purity_percent",
  quantityResult: "quantity_result",
  quantityMg: "quantity_mg",
  appearance: "appearance",
  testResults: "test_results",
  verificationUrl: "verification_url",
  verificationStatus: "verification_status",
  verificationNote: "verification_note",
  verificationCheckedAt: "verification_checked_at",
  extraction: "extraction",
  reviewStatus: "review_status",
  approvalStatus: "approval_status",
  rejectionReason: "rejection_reason",
  publicVisibility: "public_visibility",
  inventoryStatus: "inventory_status",
  historical: "historical",
  dispositionOn: "disposition_on",
  approvedAt: "approved_at",
  approvedBy: "approved_by",
  publishedAt: "published_at",
  publishedBy: "published_by",
  linkConfirmedUrl: "link_confirmed_url",
  linkConfirmedBy: "link_confirmed_by",
  linkConfirmedAt: "link_confirmed_at",
  linkConfirmedReportId: "link_confirmed_report_id",
  warningsAcknowledged: "warnings_acknowledged",
  warningsAcknowledgedBy: "warnings_acknowledged_by",
  warningsAcknowledgedAt: "warnings_acknowledged_at",
  deletedAt: "deleted_at",
  deletedBy: "deleted_by",
  manualFields: "manual_fields",
  linkConfirmedFileSha: "link_confirmed_file_sha",
  linkConfirmedLaboratoryId: "link_confirmed_laboratory_id",
  verificationDisabledAt: "verification_disabled_at",
  verificationDisabledBy: "verification_disabled_by",
  verificationDisabledReason: "verification_disabled_reason",
  entryKind: "entry_kind",
  identityResolutions: "identity_resolutions",
  purityData: "purity_data",
  quantityData: "quantity_data",
  removedItems: "removed_items",
};
const JSON_FIELDS = new Set(["testResults", "extraction", "warningsAcknowledged", "identityResolutions", "purityData", "quantityData", "removedItems"]);

export type RecordPatch = Partial<Omit<CoaRecord, "id" | "fileId" | "isTest" | "createdAt" | "createdBy" | "updatedAt" | "updatedBy">>;

// --- Records -------------------------------------------------------------------------------------------------------

export async function listRecords(): Promise<CoaRecord[]> {
  const rows = await query<RecordRow>(`${RECORD_SELECT} ORDER BY r.updated_at DESC, r.id`);
  return rows.map(toRecord);
}

export async function getRecord(id: string): Promise<CoaRecord | null> {
  const rows = await query<RecordRow>(`${RECORD_SELECT} WHERE r.id = $1`, [id]);
  return rows[0] ? toRecord(rows[0]) : null;
}

// Records the public may see: approved AND deliberately published (public_visibility + published_at, set together by
// the PUBLISH action) AND not deleted, never test data. The test-data exception exists only for a local `next dev`
// session with COA_INCLUDE_TEST_RECORDS=1 (lib/coa/public.ts decides); it can't apply in a production build.
//
// This predicate is ALSO the definition the protected inventory release rule (vc_lot_update, scripts/lot-release-
// certificate.mjs) and the lot alerts (lib/lot-certificate-alerts.ts) use, written there in SQL. Its meaning must not
// change without separate authorization; scripts/stage3-tests/t-coa-phase1-api.mjs checks the three agree.
export const PUBLISHED_WHERE =
  "approval_status = 'approved' AND public_visibility = 'public' AND published_at IS NOT NULL AND deleted_at IS NULL";
export async function listPublishedRecords(includeTest: boolean): Promise<CoaRecord[]> {
  const where = PUBLISHED_WHERE.replace(/\b(approval_status|public_visibility|published_at|deleted_at)\b/g, "r.$1");
  const rows = await query<RecordRow>(
    `${RECORD_SELECT}
      WHERE ${where}
        ${includeTest ? "" : "AND r.is_test = FALSE"}
      ORDER BY r.issued_on DESC NULLS LAST, r.lot_number`
  );
  return rows.map(toRecord);
}

// Records whose PUBLISHED version came from a corrected laboratory report (Replace Existing COA): the customer-facing
// "Corrected Laboratory Report" notation. The obsolete version stays only in coa_revisions.previous (private).
export async function correctedRecordIds(): Promise<Set<string>> {
  const rows = await query<{ record_id: string }>("SELECT DISTINCT record_id FROM coa_revisions WHERE kind = 'correction' AND status = 'published'");
  return new Set(rows.map((r) => r.record_id));
}

// Disables the independent laboratory link on records whose laboratory domain was withdrawn for security. The PDF,
// the URL itself, the confirmation and the publication state are kept; only the public link becomes "unavailable".
export async function disableVerificationLinks(ids: string[], reason: string, actor: string): Promise<void> {
  if (!ids.length) return;
  const now = new Date().toISOString();
  await query(
    "UPDATE coa_records SET verification_disabled_at = $2, verification_disabled_by = $3, verification_disabled_reason = $4, updated_at = $2, updated_by = $3 WHERE id = ANY($1) AND verification_disabled_at IS NULL",
    [ids, now, actor, reason]
  );
}

export async function createRecord(
  input: { lotNumber: string | null; fileId: string; isTest: boolean; extraction: ExtractionReport | null } & RecordPatch,
  actor: string
): Promise<CoaRecord> {
  const id = randomUUID();
  const now = new Date().toISOString();
  await query(
    `INSERT INTO coa_records (id, lot_number, file_id, is_test, created_at, created_by, updated_at, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $5, $6)`,
    [id, input.lotNumber, input.fileId, input.isTest, now, actor]
  );
  const { lotNumber: _l, fileId: _f, isTest: _t, ...rest } = input;
  void _l; void _f; void _t;
  if (Object.keys(rest).length) await updateRecord(id, rest, actor);
  return (await getRecord(id))!;
}

export async function updateRecord(id: string, patch: RecordPatch, actor: string): Promise<CoaRecord | null> {
  const sets: string[] = [];
  const params: unknown[] = [id];
  for (const [key, value] of Object.entries(patch)) {
    const col = COLUMNS[key];
    if (!col || value === undefined) continue;
    params.push(JSON_FIELDS.has(key) && value !== null ? JSON.stringify(value) : value);
    sets.push(`${col} = $${params.length}${JSON_FIELDS.has(key) ? "::jsonb" : ""}`);
  }
  params.push(new Date().toISOString(), actor);
  sets.push(`updated_at = $${params.length - 1}`, `updated_by = $${params.length}`);
  await query(`UPDATE coa_records SET ${sets.join(", ")} WHERE id = $1`, params);
  return getRecord(id);
}

// Recoverable deletion: the record, its PDF and its history are kept; it leaves every public path at once (the public
// queries require deleted_at IS NULL) and is hidden in the same statement.
export async function softDeleteRecord(id: string, actor: string): Promise<void> {
  const now = new Date().toISOString();
  await query(
    "UPDATE coa_records SET deleted_at = $2, deleted_by = $3, public_visibility = 'hidden', updated_at = $2, updated_by = $3 WHERE id = $1",
    [id, now, actor]
  );
}

// An unpublished draft takes a corrected PDF directly. The replaced file stays stored (unreferenced) for the record.
export async function replaceRecordFile(id: string, fileId: string, actor: string): Promise<void> {
  await query("UPDATE coa_records SET file_id = $2, updated_at = $3, updated_by = $4 WHERE id = $1", [id, fileId, new Date().toISOString(), actor]);
}

// Comes back hidden and unpublished; it must be published again deliberately.
export async function restoreRecord(id: string, actor: string): Promise<void> {
  await query(
    "UPDATE coa_records SET deleted_at = NULL, deleted_by = NULL, public_visibility = 'hidden', published_at = NULL, published_by = NULL, updated_at = $2, updated_by = $3 WHERE id = $1",
    [id, new Date().toISOString(), actor]
  );
}

// --- Lots (immutable chronology) -------------------------------------------------------------------------------------

type LotRow = {
  id: string;
  lot_key: string;
  lot_number: string;
  product_slug: string | null;
  size_label: string | null;
  first_uploaded_at: string;
  chronology_source: "upload" | "backfill";
  needs_review: boolean;
  review_note: string | null;
  strength_id?: string | null;
  effective_ordering_at?: string | null;
  effective_reason?: string | null;
  effective_set_by?: string | null;
  effective_set_at?: string | null;
  cap_color?: string | null;
  cap_swatch?: string | null;
  crimp_color?: string | null;
  crimp_swatch?: string | null;
  metadata_updated_at?: string | null;
  metadata_updated_by?: string | null;
};
const toLot = (r: LotRow): CoaLot => ({
  id: r.id,
  lotKey: r.lot_key,
  lotNumber: r.lot_number,
  productSlug: r.product_slug,
  sizeLabel: r.size_label,
  firstUploadedAt: r.first_uploaded_at,
  chronologySource: r.chronology_source,
  needsReview: r.needs_review === true || (r.needs_review as unknown) === "t",
  reviewNote: r.review_note,
  strengthId: r.strength_id ?? null,
  effectiveOrderingAt: r.effective_ordering_at ?? null,
  effectiveReason: r.effective_reason ?? null,
  effectiveSetBy: r.effective_set_by ?? null,
  effectiveSetAt: r.effective_set_at ?? null,
  capColor: r.cap_color ?? null,
  capSwatch: r.cap_swatch ?? null,
  crimpColor: r.crimp_color ?? null,
  crimpSwatch: r.crimp_swatch ?? null,
  metadataUpdatedAt: r.metadata_updated_at ?? null,
  metadataUpdatedBy: r.metadata_updated_by ?? null,
});

// The key a lot is held under: case-insensitive and trimmed, otherwise exact (no punctuation folding, so two distinct
// lot numbers never merge). Matches the existing unique index, which uses upper(lot_number).
export const lotKeyOf = (lot: string) => lot.trim().toUpperCase();

// Records the first time a lot number is seen. Never updates an existing lot: its chronology is immutable, so
// retesting, editing, unpublishing or republishing never makes a lot newer.
// A lot entered through Add Historical Lot carries its approved effective ordering date from the start; that date is
// only ever written with the insert (or later by setLotEffectiveDate, an explicit audited correction).
export async function ensureLot(
  lotNumber: string,
  productSlug: string | null,
  sizeLabel: string | null,
  at: string,
  opts: { strengthId?: string | null; effective?: { at: string; reason: string; by: string } | null } = {}
): Promise<void> {
  await query(
    `INSERT INTO coa_lots (id, lot_key, lot_number, product_slug, size_label, first_uploaded_at, chronology_source, needs_review, created_at,
                           strength_id, effective_ordering_at, effective_reason, effective_set_by, effective_set_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'upload', FALSE, $6, $7, $8, $9, $10, $11) ON CONFLICT (lot_key) DO NOTHING`,
    [randomUUID(), lotKeyOf(lotNumber), lotNumber.trim(), productSlug, sizeLabel, at, opts.strengthId ?? null,
      opts.effective?.at ?? null, opts.effective?.reason ?? null, opts.effective?.by ?? null, opts.effective ? new Date().toISOString() : null]
  );
  // The lot's permanent strength, once known (never overwritten: one lot number belongs to one strength).
  if (opts.strengthId) await query("UPDATE coa_lots SET strength_id = $2 WHERE lot_key = $1 AND strength_id IS NULL", [lotKeyOf(lotNumber), opts.strengthId]);
}

export async function listLots(): Promise<CoaLot[]> {
  return (await query<LotRow>("SELECT * FROM coa_lots ORDER BY first_uploaded_at, lot_key")).map(toLot);
}

export async function getLot(lotNumber: string): Promise<CoaLot | null> {
  const rows = await query<LotRow>("SELECT * FROM coa_lots WHERE lot_key = $1", [lotKeyOf(lotNumber)]);
  return rows[0] ? toLot(rows[0]) : null;
}

// Cap / crimp colors of one lot. null clears a color (not recorded).
export async function setLotColors(lotNumber: string, cap: LotColor | null, crimp: LotColor | null, actor: string): Promise<void> {
  await query(
    `UPDATE coa_lots SET cap_color = $2, cap_swatch = $3, crimp_color = $4, crimp_swatch = $5, metadata_updated_at = $6, metadata_updated_by = $7
      WHERE lot_key = $1`,
    [lotKeyOf(lotNumber), cap?.name ?? null, cap?.swatch ?? null, crimp?.name ?? null, crimp?.swatch ?? null, new Date().toISOString(), actor]
  );
}

// The effective ordering date of a historical lot (an explicit, audited correction). first_uploaded_at is untouched.
export async function setLotEffectiveDate(lotNumber: string, at: string, reason: string, actor: string): Promise<void> {
  await query(
    "UPDATE coa_lots SET effective_ordering_at = $2, effective_reason = $3, effective_set_by = $4, effective_set_at = $5 WHERE lot_key = $1",
    [lotKeyOf(lotNumber), at, reason, actor, new Date().toISOString()]
  );
}

// --- Revisions -------------------------------------------------------------------------------------------------------

// Each revision carries the SHA-256 of its own PDF (a correction's new file), for its separate link confirmation.
const REVISION_SELECT = "SELECT v.*, f.sha256 AS file_sha FROM coa_revisions v LEFT JOIN coa_files f ON f.id = v.file_id";

type RevisionRow = {
  id: string;
  record_id: string;
  kind: "correction" | "edit";
  file_id: string | null;
  patch: Record<string, unknown> | string;
  status: CoaRevision["status"];
  previous: Record<string, unknown> | string | null;
  created_at: string;
  created_by: string;
  decided_at: string | null;
  decided_by: string | null;
  file_sha?: string | null;
  approved_at?: string | null; // Phase 1 (scripts/coa-phase1.mjs): a corrected report's own approval
  approved_by?: string | null;
};
const toRevision = (r: RevisionRow): CoaRevision => ({
  id: r.id,
  recordId: r.record_id,
  kind: r.kind,
  fileId: r.file_id,
  patch: json<Record<string, unknown>>(r.patch, {}),
  status: r.status,
  previous: json<Record<string, unknown> | null>(r.previous, null),
  createdAt: r.created_at,
  createdBy: r.created_by,
  decidedAt: r.decided_at,
  decidedBy: r.decided_by,
  fileSha: r.file_sha ?? null,
  approvedAt: r.approved_at ?? null,
  approvedBy: r.approved_by ?? null,
});

export async function pendingRevision(recordId: string): Promise<CoaRevision | null> {
  const rows = await query<RevisionRow>(`${REVISION_SELECT} WHERE v.record_id = $1 AND v.status = 'pending'`, [recordId]);
  return rows[0] ? toRevision(rows[0]) : null;
}

export async function listRevisions(recordId: string): Promise<CoaRevision[]> {
  return (await query<RevisionRow>(`${REVISION_SELECT} WHERE v.record_id = $1 ORDER BY v.created_at DESC`, [recordId])).map(toRevision);
}

export async function listPendingRevisions(): Promise<CoaRevision[]> {
  return (await query<RevisionRow>(`${REVISION_SELECT} WHERE v.status = 'pending'`)).map(toRevision);
}

// One pending revision per report (a unique index enforces it): a further edit merges into it, and a new corrected PDF
// replaces its file. ANY change to a pending revision withdraws its approval (approved_at/_by back to NULL), in the same
// statement: an approval is for the revision exactly as it stood when approved.
export async function savePendingRevision(
  recordId: string,
  kind: CoaRevision["kind"],
  patch: Record<string, unknown>,
  fileId: string | null,
  actor: string
): Promise<CoaRevision> {
  const existing = await pendingRevision(recordId);
  if (existing) {
    const nextKind = kind === "correction" || existing.kind === "correction" ? "correction" : "edit";
    await query("UPDATE coa_revisions SET patch = $2::jsonb, kind = $3, file_id = coalesce($4, file_id), approved_at = NULL, approved_by = NULL WHERE id = $1", [
      existing.id,
      JSON.stringify({ ...existing.patch, ...patch }),
      nextKind,
      fileId,
    ]);
  } else {
    await query(
      "INSERT INTO coa_revisions (id, record_id, kind, file_id, patch, status, created_at, created_by) VALUES ($1, $2, $3, $4, $5::jsonb, 'pending', $6, $7)",
      [randomUUID(), recordId, kind, fileId, JSON.stringify(patch), new Date().toISOString(), actor]
    );
  }
  return (await pendingRevision(recordId))!;
}

// APPROVE REVISION: records the explicit approval of a pending revision (a corrected report or an ordinary edit) — only
// while it is still pending AND still exactly the content (values and PDF) the caller validated, so an approval can
// never attach to a revision that changed in between.
export async function approveRevision(id: string, actor: string, expectedPatch: Record<string, unknown>, expectedFileId: string | null): Promise<boolean> {
  const rows = await query<{ id: string }>(
    "UPDATE coa_revisions SET approved_at = $2, approved_by = $3 WHERE id = $1 AND status = 'pending' AND patch = $4::jsonb AND file_id IS NOT DISTINCT FROM $5 RETURNING id",
    [id, new Date().toISOString(), actor, JSON.stringify(expectedPatch), expectedFileId]
  );
  return rows.length === 1;
}

export async function discardRevision(id: string, actor: string): Promise<void> {
  await query("UPDATE coa_revisions SET status = 'discarded', decided_at = $2, decided_by = $3 WHERE id = $1 AND status = 'pending'", [
    id,
    new Date().toISOString(),
    actor,
  ]);
}

// Publishes a pending revision in ONE transaction: the report takes the revision's values and, for a correction, its
// new PDF — which becomes the only file the public route can serve for this report, so the superseded PDF is no longer
// reachable by any public URL — and the revision is marked published with a snapshot of what it replaced. If any
// statement fails, nothing changes and the previous version stays public.
// A revision — a correction or an ordinary edit — is applied only if, at that moment, it is still pending, explicitly
// approved, and still exactly the content being applied (values and PDF): both statements carry that condition,
// evaluated inside the transaction, so an approval withdrawn by a concurrent change, or content that changed after it
// was read, means neither statement changes anything. The report then records the revision's approver as its approval.
// Returns whether the revision was published.
export async function applyRevision(revision: CoaRevision, recordPatch: RecordPatch, previous: Record<string, unknown>, actor: string): Promise<boolean> {
  const now = new Date().toISOString();
  const sets: string[] = [];
  const params: unknown[] = [revision.recordId];
  for (const [key, value] of Object.entries(recordPatch)) {
    const col = COLUMNS[key];
    if (!col || value === undefined) continue;
    params.push(JSON_FIELDS.has(key) && value !== null ? JSON.stringify(value) : value);
    sets.push(`${col} = $${params.length}${JSON_FIELDS.has(key) ? "::jsonb" : ""}`);
  }
  if (revision.fileId) {
    params.push(revision.fileId);
    sets.push(`file_id = $${params.length}`);
  }
  params.push(now, actor);
  sets.push(`updated_at = $${params.length - 1}`, `updated_by = $${params.length}`, `published_at = $${params.length - 1}`, `published_by = $${params.length}`);
  sets.push("approved_at = v.approved_at", "approved_by = v.approved_by");
  params.push(revision.id, JSON.stringify(revision.patch), revision.fileId);
  const n = params.length;
  const ready = `v.id = $${n - 2} AND v.status = 'pending' AND v.approved_at IS NOT NULL AND v.patch = $${n - 1}::jsonb AND v.file_id IS NOT DISTINCT FROM $${n}`;
  await transaction([
    { text: `UPDATE coa_records SET ${sets.join(", ")} FROM coa_revisions v WHERE coa_records.id = $1 AND ${ready}`, params },
    {
      text: "UPDATE coa_revisions v SET status = 'published', previous = $2::jsonb, decided_at = $3, decided_by = $4 WHERE v.id = $1 AND v.status = 'pending' AND v.approved_at IS NOT NULL AND v.patch = $5::jsonb AND v.file_id IS NOT DISTINCT FROM $6",
      params: [revision.id, JSON.stringify(previous), now, actor, JSON.stringify(revision.patch), revision.fileId],
    },
  ]);
  const after = await query<{ status: string }>("SELECT status FROM coa_revisions WHERE id = $1", [revision.id]);
  return after[0]?.status === "published";
}

// --- Inventory-review alerts ---------------------------------------------------------------------------------------

type AlertRow = {
  id: string;
  record_id: string;
  product_slug: string | null;
  size_label: string | null;
  lot_number: string | null;
  reason: string;
  details: unknown;
  created_at: string;
  created_by: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  acknowledgment_note: string | null;
};
const toAlert = (r: AlertRow): InventoryAlert => ({
  id: r.id,
  recordId: r.record_id,
  productSlug: r.product_slug,
  sizeLabel: r.size_label,
  lotNumber: r.lot_number,
  reason: r.reason,
  details: typeof r.details === "string" ? JSON.parse(r.details) : r.details,
  createdAt: r.created_at,
  createdBy: r.created_by,
  acknowledgedAt: r.acknowledged_at,
  acknowledgedBy: r.acknowledged_by,
  acknowledgmentNote: r.acknowledgment_note,
});

export async function listAlerts(): Promise<InventoryAlert[]> {
  return (await query<AlertRow>("SELECT * FROM coa_inventory_alerts ORDER BY (acknowledged_at IS NULL) DESC, created_at DESC")).map(toAlert);
}

export async function openAlertFor(recordId: string): Promise<InventoryAlert | null> {
  const rows = await query<AlertRow>("SELECT * FROM coa_inventory_alerts WHERE record_id = $1 AND acknowledged_at IS NULL", [recordId]);
  return rows[0] ? toAlert(rows[0]) : null;
}

export async function createAlert(record: CoaRecord, reason: string, details: unknown, actor: string): Promise<void> {
  await query(
    "INSERT INTO coa_inventory_alerts (id, record_id, product_slug, size_label, lot_number, reason, details, created_at, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)",
    [randomUUID(), record.id, record.productSlug, record.sizeLabel, record.lotNumber, reason, JSON.stringify(details), new Date().toISOString(), actor]
  );
}

export async function acknowledgeAlert(id: string, note: string | null, actor: string): Promise<InventoryAlert | null> {
  const rows = await query<AlertRow>(
    "UPDATE coa_inventory_alerts SET acknowledged_at = $2, acknowledged_by = $3, acknowledgment_note = $4 WHERE id = $1 AND acknowledged_at IS NULL RETURNING *",
    [id, new Date().toISOString(), actor, note]
  );
  return rows[0] ? toAlert(rows[0]) : null;
}

// --- Files ---------------------------------------------------------------------------------------------------------

export type StoredFile = { id: string; sha256: string; fileName: string; contentType: string; sizeBytes: number; pageCount: number | null; textLayer: string | null };

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// The file with this exact content and the report holding it — as its current PDF or as a correction (coa_revisions)
// — so an identical upload can point the administrator at the existing record instead of creating a duplicate.
export async function findFileBySha(sha: string): Promise<{ id: string; recordId: string | null } | null> {
  const rows = await query<{ id: string; record_id: string | null }>(
    `SELECT f.id, coalesce(r.id, v.record_id) AS record_id FROM coa_files f
       LEFT JOIN coa_records r ON r.file_id = f.id
       LEFT JOIN coa_revisions v ON v.file_id = f.id
      WHERE f.sha256 = $1 LIMIT 1`,
    [sha]
  );
  return rows[0] ? { id: rows[0].id, recordId: rows[0].record_id } : null;
}

// Stores the uploaded bytes exactly as received.
export async function storeFile(
  bytes: Uint8Array,
  meta: { fileName: string; pageCount: number | null; textLayer: string | null },
  actor: string
): Promise<StoredFile> {
  const id = randomUUID();
  const hash = sha256(bytes);
  await query(
    `INSERT INTO coa_files (id, sha256, file_name, content_type, size_bytes, page_count, data_base64, text_layer, uploaded_by, uploaded_at)
     VALUES ($1, $2, $3, 'application/pdf', $4, $5, $6, $7, $8, $9)`,
    [id, hash, meta.fileName, bytes.byteLength, meta.pageCount, Buffer.from(bytes).toString("base64"), meta.textLayer, actor, new Date().toISOString()]
  );
  return { id, sha256: hash, fileName: meta.fileName, contentType: "application/pdf", sizeBytes: bytes.byteLength, pageCount: meta.pageCount, textLayer: meta.textLayer };
}

// The original bytes, checked against the hash taken at upload; a mismatch is an error, never served.
export async function readFile(id: string): Promise<{ bytes: Buffer; fileName: string; sha256: string } | null> {
  const rows = await query<{ data_base64: string; file_name: string; sha256: string }>(
    "SELECT data_base64, file_name, sha256 FROM coa_files WHERE id = $1",
    [id]
  );
  if (!rows[0]) return null;
  const bytes = Buffer.from(rows[0].data_base64, "base64");
  if (sha256(bytes) !== rows[0].sha256) throw new Error(`COA file ${id} failed its integrity check.`);
  return { bytes, fileName: rows[0].file_name, sha256: rows[0].sha256 };
}

export async function getFileMeta(id: string): Promise<StoredFile | null> {
  const rows = await query<{ id: string; sha256: string; file_name: string; content_type: string; size_bytes: number; page_count: number | null; text_layer: string | null }>(
    "SELECT id, sha256, file_name, content_type, size_bytes, page_count, text_layer FROM coa_files WHERE id = $1",
    [id]
  );
  const r = rows[0];
  return r ? { id: r.id, sha256: r.sha256, fileName: r.file_name, contentType: r.content_type, sizeBytes: Number(r.size_bytes), pageCount: r.page_count, textLayer: r.text_layer } : null;
}

// --- Laboratories --------------------------------------------------------------------------------------------------

type LabRow = { id: string; name: string; verification_hosts: string[] | string; accreditation_note: string | null; date_order?: string | null };
const parseArray = (v: string[] | string): string[] =>
  Array.isArray(v) ? v : v.replace(/^\{|\}$/g, "").split(",").map((s) => s.replace(/^"|"$/g, "")).filter(Boolean);

export async function listLabs(): Promise<Laboratory[]> {
  const rows = await query<LabRow>("SELECT * FROM coa_laboratories ORDER BY name");
  return rows.map((r) => ({
    id: r.id, name: r.name, verificationHosts: parseArray(r.verification_hosts), accreditationNote: r.accreditation_note,
    dateOrder: r.date_order === "MDY" || r.date_order === "DMY" ? r.date_order : null,
  }));
}

// dateOrder (Remediation): undefined = leave the stored value as it is (callers from before the remediation).
export async function saveLab(lab: { id?: string; name: string; verificationHosts: string[]; accreditationNote: string | null; dateOrder?: "MDY" | "DMY" | null }, actor: string): Promise<Laboratory> {
  const id = lab.id ?? randomUUID();
  const now = new Date().toISOString();
  await query(
    `INSERT INTO coa_laboratories (id, name, verification_hosts, accreditation_note, created_at, updated_at, updated_by)
     VALUES ($1, $2, $3, $4, $5, $5, $6)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, verification_hosts = EXCLUDED.verification_hosts,
       accreditation_note = EXCLUDED.accreditation_note, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
    [id, lab.name, lab.verificationHosts, lab.accreditationNote, now, actor]
  );
  if (lab.dateOrder !== undefined) await query("UPDATE coa_laboratories SET date_order = $2 WHERE id = $1", [id, lab.dateOrder]);
  return (await listLabs()).find((l) => l.id === id)!;
}

export async function deleteLab(id: string): Promise<boolean> {
  const used = await query<{ n: number }>("SELECT count(*)::int AS n FROM coa_records WHERE laboratory_id = $1", [id]);
  if (Number(used[0].n) > 0) return false;
  await query("DELETE FROM coa_laboratories WHERE id = $1", [id]);
  return true;
}

// --- Acceptance criteria -------------------------------------------------------------------------------------------

type CriteriaRow = {
  product_slug: string;
  applies: boolean;
  min_purity_percent: string | number | null;
  quantity_min_percent: string | number | null;
  quantity_max_percent: string | number | null;
  required_tests: string[] | string;
};

export async function listCriteria(): Promise<AcceptanceCriteria[]> {
  const rows = await query<CriteriaRow>("SELECT * FROM coa_acceptance_criteria ORDER BY product_slug");
  return rows.map((r) => ({
    productSlug: r.product_slug,
    applies: r.applies,
    minPurityPercent: num(r.min_purity_percent),
    quantityMinPercent: num(r.quantity_min_percent),
    quantityMaxPercent: num(r.quantity_max_percent),
    requiredTests: parseArray(r.required_tests),
  }));
}

export async function saveCriteria(c: AcceptanceCriteria, actor: string): Promise<void> {
  await query(
    `INSERT INTO coa_acceptance_criteria (product_slug, applies, min_purity_percent, quantity_min_percent, quantity_max_percent, required_tests, updated_at, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (product_slug) DO UPDATE SET applies = EXCLUDED.applies, min_purity_percent = EXCLUDED.min_purity_percent,
       quantity_min_percent = EXCLUDED.quantity_min_percent, quantity_max_percent = EXCLUDED.quantity_max_percent,
       required_tests = EXCLUDED.required_tests, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
    [c.productSlug, c.applies, c.minPurityPercent, c.quantityMinPercent, c.quantityMaxPercent, c.requiredTests, new Date().toISOString(), actor]
  );
}

export async function deleteCriteria(slug: string): Promise<void> {
  if (slug === "*") return; // the default stays
  await query("DELETE FROM coa_acceptance_criteria WHERE product_slug = $1", [slug]);
}

// --- Laboratory testing library (Phase 1 Remediation) ----------------------------------------------------------------
// Built-in definitions live in code (lib/coa/library.ts); administrators add definitions and aliases here. A finding
// keeps its own name/method/category as recorded, so changing a definition never rewrites a historical finding.

type DefRow = {
  id: string; name: string; category: string; methods: string[] | string; result_format: string; units: string[] | string;
  limits: string | null; analyte_mode: boolean; active: boolean; created_at: string; created_by: string; updated_at: string; updated_by: string;
};

export async function listTestDefinitions(): Promise<(TestDefinition & { createdBy: string; updatedAt: string; updatedBy: string })[]> {
  const rows = await query<DefRow>("SELECT * FROM coa_test_definitions ORDER BY name");
  return rows.map((r) => ({
    id: r.id, name: r.name, category: r.category as TestDefinition["category"], methods: parseArray(r.methods), resultFormat: r.result_format as TestDefinition["resultFormat"],
    units: parseArray(r.units), limits: r.limits, analyteMode: r.analyte_mode, aliases: [], builtin: false, active: r.active,
    createdBy: r.created_by, updatedAt: r.updated_at, updatedBy: r.updated_by,
  }));
}

export async function saveTestDefinition(def: Omit<TestDefinition, "aliases" | "builtin">, nameKey: string, actor: string): Promise<"created" | "updated"> {
  const now = new Date().toISOString();
  const rows = await query<{ inserted: boolean }>(
    `INSERT INTO coa_test_definitions (id, name, name_key, category, methods, result_format, units, limits, analyte_mode, active, created_at, created_by, updated_at, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $11, $12)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, name_key = EXCLUDED.name_key, category = EXCLUDED.category, methods = EXCLUDED.methods,
       result_format = EXCLUDED.result_format, units = EXCLUDED.units, limits = EXCLUDED.limits, analyte_mode = EXCLUDED.analyte_mode,
       active = EXCLUDED.active, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by
     RETURNING (xmax = 0) AS inserted`,
    [def.id, def.name, nameKey, def.category, def.methods, def.resultFormat, def.units, def.limits, def.analyteMode, def.active, now, actor]
  );
  return rows[0]?.inserted === true || String(rows[0]?.inserted) === "t" ? "created" : "updated";
}

export async function listTestAliases(): Promise<{ aliasKey: string; alias: string; definitionId: string; createdBy: string; createdAt: string }[]> {
  const rows = await query<{ alias_key: string; alias: string; definition_id: string; created_by: string; created_at: string }>("SELECT * FROM coa_test_aliases ORDER BY alias");
  return rows.map((r) => ({ aliasKey: r.alias_key, alias: r.alias, definitionId: r.definition_id, createdBy: r.created_by, createdAt: r.created_at }));
}

export async function addTestAlias(aliasKey: string, alias: string, definitionId: string, actor: string): Promise<void> {
  await query("INSERT INTO coa_test_aliases (alias_key, alias, definition_id, created_at, created_by) VALUES ($1, $2, $3, $4, $5)", [aliasKey, alias, definitionId, new Date().toISOString(), actor]);
}

export async function removeTestAlias(aliasKey: string): Promise<boolean> {
  const rows = await query<{ alias_key: string }>("DELETE FROM coa_test_aliases WHERE alias_key = $1 RETURNING alias_key", [aliasKey]);
  return rows.length > 0;
}

// The catalog's structured blend composition of a strength (READ ONLY — Website Refinements Package 1 tables). The
// authoritative labeled component quantities; certificates never write the catalog.
export async function blendComposition(strengthId: string): Promise<{ componentSlug: string; name: string; amountMg: number; position: number }[]> {
  const rows = await query<{ component_slug: string; name: string; amount_mg: string | number; position: number }>(
    `SELECT b.component_slug, p.name, b.amount_mg, b.position
       FROM blend_components b JOIN products p ON p.slug = b.component_slug
      WHERE b.blend_strength_id = $1 ORDER BY b.position`,
    [strengthId]
  );
  return rows.map((r) => ({ componentSlug: r.component_slug, name: r.name, amountMg: Number(r.amount_mg), position: Number(r.position) }));
}

// Every strength's catalog blend composition at once (READ ONLY), keyed by the blend strength's permanent id.
export type BlendPart = { componentSlug: string; name: string; amountMg: number; position: number };
export async function listBlendCompositions(): Promise<Map<string, BlendPart[]>> {
  const rows = await query<{ blend_strength_id: string; component_slug: string; name: string; amount_mg: string | number; position: number }>(
    `SELECT b.blend_strength_id, b.component_slug, p.name, b.amount_mg, b.position
       FROM blend_components b JOIN products p ON p.slug = b.component_slug
      ORDER BY b.blend_strength_id, b.position`
  );
  const out = new Map<string, BlendPart[]>();
  for (const r of rows) {
    const list = out.get(r.blend_strength_id) ?? [];
    list.push({ componentSlug: r.component_slug, name: r.name, amountMg: Number(r.amount_mg), position: Number(r.position) });
    out.set(r.blend_strength_id, list);
  }
  return out;
}

// --- Audit ---------------------------------------------------------------------------------------------------------

export type AuditEntry = { id: string; recordId: string | null; action: string; actor: string; at: string; details: unknown };

export async function audit(recordId: string | null, action: string, actor: string, details: unknown = null): Promise<void> {
  await query(
    "INSERT INTO coa_audit (id, record_id, action, actor, at, details) VALUES ($1, $2, $3, $4, $5, $6::jsonb)",
    [randomUUID(), recordId, action, actor, new Date().toISOString(), details === null ? null : JSON.stringify(details)]
  );
}

// A record's own history plus the history of its lot (lot-level events — colors, effective date — carry details.lotKey,
// so every report of the lot shows them) and laboratory-security events that touched it (details.recordIds).
export async function listAudit(recordId: string, lotKey: string | null = null): Promise<AuditEntry[]> {
  const rows = await query<{ id: string; record_id: string | null; action: string; actor: string; at: string; details: unknown }>(
    `SELECT * FROM coa_audit
      WHERE record_id = $1
         OR ($2::text IS NOT NULL AND details->>'lotKey' = $2::text AND record_id IS DISTINCT FROM $1)
         OR (record_id IS NULL AND details->'recordIds' ? $1)
      ORDER BY at DESC, id`,
    [recordId, lotKey]
  );
  return rows.map((r) => ({ id: r.id, recordId: r.record_id, action: r.action, actor: r.actor, at: r.at, details: typeof r.details === "string" ? JSON.parse(r.details) : r.details }));
}
