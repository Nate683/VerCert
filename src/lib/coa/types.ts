// COA verification: record shapes and status vocabularies. Client-safe (no database access).
//
// Separate states, never collapsed into one another:
// - review_status:     has an administrator reviewed the extracted fields? (needs_review | reviewed)
// - approval_status:   did an authorized administrator approve or reject the lot? (pending | approved | rejected)
// - public_visibility: is it published to customers? (hidden | public) — only an approved record can be public
// An uploaded PDF is none of these: it creates a record that needs review, is pending, and is hidden.
//
// Certificates never depend on inventory (Phase 1, owner decision 4). The legacy columns inventory_status, historical,
// disposition_on and inventory_lot are left in the table untouched but are no longer read or written: a lot's
// historical standing comes only from certificate chronology (coa_lots), never from stock or disposition.

export const REVIEW_STATUSES = ["needs_review", "reviewed"] as const;
export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export const VISIBILITY = ["hidden", "public"] as const;
export const INVENTORY_STATUSES = ["auto", "available", "unavailable"] as const;
export const VERIFICATION_STATUSES = ["none", "unchecked", "valid", "invalid"] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export type Visibility = (typeof VISIBILITY)[number];
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

// One test on a certificate. A test that is not on the certificate is never a pass.
export const TEST_STATUSES = ["passed", "failed", "not_performed", "pending", "unavailable", "requires_review"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];
export const TEST_STATUS_LABELS: Record<TestStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  not_performed: "Not performed",
  pending: "Pending",
  unavailable: "Unavailable",
  requires_review: "Requires review",
};

// The additional tests the system knows by name. Others can be recorded with a free-text name.
export const KNOWN_TESTS = [
  { key: "identity", name: "Identity" },
  { key: "sterility", name: "Sterility" },
  { key: "endotoxins", name: "Bacterial endotoxins" },
  { key: "heavy_metals", name: "Heavy metals" },
  { key: "fentanyl", name: "Fentanyl" },
  { key: "tfa", name: "TFA (trifluoroacetic acid)" },
  { key: "residual_solvents", name: "Residual solvents" },
] as const;

// One laboratory finding. `result` is exactly as printed and stays the authority; the structured parts are optional
// readings of it (never invented — a qualitative finding such as "Not detected" has no numeric value).
// `status` is the laboratory-reported status as confirmed by the administrator. The separate VeriCert acceptance-
// criteria judgment is computed (lib/coa/criteria.ts) and never stored here, so the two can't be conflated.
export type TestResult = {
  key: string; // a KNOWN_TESTS key, or a slug of a free-text name
  name: string;
  method: string | null;
  result: string | null; // exactly as printed on the certificate
  status: TestStatus;
  numeric?: number | null; // only when the printed result is one number
  unit?: string | null; // as printed, e.g. "EU/mg", "ppm"
  qualifier?: string | null; // "<", ">", "≤", "≥", "ND" … as printed
  limit?: string | null; // the reported specification / limit, as printed
  reportedStatus?: string | null; // the laboratory's own status word as printed ("Pass", "Conforms"…)
  source?: string | null; // the passage it was read from (extraction provenance)
};

export type CoaRecord = {
  id: string;
  lotNumber: string | null; // the VeriCert lot number — not the laboratory's report number; empty until known
  productSlug: string | null;
  compoundName: string | null;
  sizeLabel: string | null; // the strength's name when it was chosen, e.g. "10mg" — kept for display; NOT the matching key
  // The strength's permanent id (product_strengths.id) — THE matching key (certificate connectivity, Phase 1). Survives
  // a rename. Set from the administrator's existing strength choice; null only where no strength resolves exactly.
  strengthId: string | null;
  sku: string | null;
  inventoryLot: string | null; // the lot as held in the catalog (products.batch_numbers), once matched
  laboratoryId: string | null;
  laboratoryName: string | null;
  labReportId: string | null; // the laboratory's own report / certificate number
  testedOn: string | null; // YYYY-MM-DD
  issuedOn: string | null; // YYYY-MM-DD
  purityResult: string | null; // as printed
  purityPercent: number | null; // parsed from purityResult
  quantityResult: string | null; // as printed
  quantityMg: number | null; // parsed from quantityResult
  appearance: string | null;
  testResults: TestResult[];
  fileId: string | null;
  verificationUrl: string | null;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  verificationCheckedAt: string | null;
  extraction: ExtractionReport | null;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
  rejectionReason: string | null;
  publicVisibility: Visibility;
  inventoryStatus: InventoryStatus;
  historical: boolean;
  dispositionOn: string | null;
  isTest: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  approvedAt: string | null;
  approvedBy: string | null;
  // The deliberate PUBLISH (public_visibility = public is set in the same statement).
  publishedAt: string | null;
  publishedBy: string | null;
  // A person opened the laboratory link and confirmed it shows this report. Valid only while the stored URL and
  // report number still equal what was confirmed (linkConfirmed()).
  linkConfirmedUrl: string | null;
  linkConfirmedBy: string | null;
  linkConfirmedAt: string | null;
  linkConfirmedReportId: string | null;
  // Advisory quality warnings the owner acknowledged (code + exact message), so a changed finding needs a new one.
  warningsAcknowledged: AcknowledgedWarning[];
  warningsAcknowledgedBy: string | null;
  warningsAcknowledgedAt: string | null;
  // Recoverable deletion: never public once set.
  deletedAt: string | null;
  deletedBy: string | null;
  // Fields an administrator set by hand. Extraction never overwrites them.
  manualFields: string[];
  // --- Phase 1 (scripts/coa-phase1.mjs) ---
  // The SHA-256 of the PDF the laboratory link was confirmed against: a new PDF needs a new confirmation.
  linkConfirmedFileSha: string | null;
  // The laboratory record (coa_laboratories.id) the link confirmation was made under (Section 15.4): choosing another
  // laboratory — even one sharing an approved host — needs a new confirmation.
  linkConfirmedLaboratoryId: string | null;
  // The SHA-256 of the record's current PDF (read with the record; coa_files.sha256).
  fileSha: string | null;
  // A laboratory domain withdrawn for security: the independent link is disabled (the PDF stays available).
  verificationDisabledAt: string | null;
  verificationDisabledBy: string | null;
  verificationDisabledReason: string | null;
  // How the record entered the system: the four administrative operations (null = before Phase 1).
  entryKind: EntryKind | null;
  // Resolved identity findings (an extraction candidate shown to be wrong, or a documented association).
  identityResolutions: IdentityResolution[];
};

export const ENTRY_KINDS = ["new_lot", "historical_lot", "retest"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const ENTRY_KIND_LABELS: Record<EntryKind, string> = { new_lot: "New Lot", historical_lot: "Historical Lot", retest: "Retest" };

export type IdentityResolution = {
  code: string;
  message: string; // the exact finding resolved — a changed finding needs a new resolution
  resolution: "extraction_incorrect" | "documented_association";
  note: string;
  by: string;
  at: string;
};

export type AcknowledgedWarning = { code: string; message: string };

// A lot (coa_lots): its chronology and its physical identification.
// - firstUploadedAt: when the lot number was first entered — truthful and immutable.
// - effectiveOrderingAt: set only for a legitimate older lot entered late (Add Historical Lot). Ordering uses it in
//   place of firstUploadedAt; firstUploadedAt is never backdated.
// - cap/crimp: optional, the actual physical vial colors of THIS lot; never inferred.
export type CoaLot = {
  id: string;
  lotKey: string;
  lotNumber: string;
  productSlug: string | null;
  sizeLabel: string | null;
  firstUploadedAt: string;
  chronologySource: "upload" | "backfill";
  needsReview: boolean;
  reviewNote: string | null;
  strengthId: string | null;
  effectiveOrderingAt: string | null;
  effectiveReason: string | null;
  effectiveSetBy: string | null;
  effectiveSetAt: string | null;
  capColor: string | null;
  capSwatch: string | null;
  crimpColor: string | null;
  crimpSwatch: string | null;
  metadataUpdatedAt: string | null;
  metadataUpdatedBy: string | null;
};

// The date a lot is ordered by.
export const lotOrderingAt = (l: Pick<CoaLot, "effectiveOrderingAt" | "firstUploadedAt">) => l.effectiveOrderingAt ?? l.firstUploadedAt;

// A pending correction (new PDF) or edit (field changes) to a published report. The published version stays public
// until the revision is published.
export type CoaRevision = {
  id: string;
  recordId: string;
  kind: "correction" | "edit";
  fileId: string | null;
  patch: Record<string, unknown>;
  status: "pending" | "published" | "discarded";
  previous: Record<string, unknown> | null;
  createdAt: string;
  createdBy: string;
  decidedAt: string | null;
  decidedBy: string | null;
  fileSha?: string | null; // the SHA-256 of the revision's own PDF (a correction), read with it
  // A CORRECTED report's own explicit approval (Section 25.1). Cleared by any later change to the revision; required
  // (server-side, and again inside the publishing transaction) before a correction can replace the published report.
  approvedAt?: string | null;
  approvedBy?: string | null;
};

// QUALITY ALERT — REVIEW INVENTORY: open until an administrator acknowledges it.
export type InventoryAlert = {
  id: string;
  recordId: string;
  productSlug: string | null;
  sizeLabel: string | null;
  lotNumber: string | null;
  reason: string;
  details: unknown;
  createdAt: string;
  createdBy: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  acknowledgmentNote: string | null;
};

// What extraction found, field by field, with the exact text it came from. Values that could not be found in the
// document's text are not stored as values — they are listed in `missing` or `rejected` for the administrator.
export type ExtractionReport = {
  method: "ai" | "rules" | "none";
  model: string | null;
  at: string;
  pageCount: number | null;
  hasTextLayer: boolean;
  found: Record<string, { value: string; source: string }>;
  missing: string[];
  rejected: { field: string; value: string; reason: string }[];
  notes: string[];
  // Re-extraction: values the document gives that differ from a field an administrator set by hand. Never applied
  // without an explicit choice (accept_extracted).
  discrepancies?: { field: string; current: string | null; extracted: string; source: string }[];
};

export type Laboratory = {
  id: string;
  name: string;
  verificationHosts: string[]; // hosts on which this laboratory publishes per-certificate verification records
  accreditationNote: string | null;
};

export type AcceptanceCriteria = {
  productSlug: string; // '*' = default
  applies: boolean;
  minPurityPercent: number | null;
  quantityMinPercent: number | null;
  quantityMaxPercent: number | null;
  requiredTests: string[];
};

// A published finding that customers must not be left unaware of (Phase 1 data; wording and placement are Phase 2/3).
// Derived only from PUBLISHED reports. "laboratory_failure" = the laboratory reported a failed result;
// "outside_criteria" = the result is outside VeriCert's own acceptance criteria (not a laboratory status).
export type PublicWarning = {
  kind: "laboratory_failure" | "outside_criteria";
  reportId: string;
  test: string; // the test's name, e.g. "Bacterial endotoxins"
  // Deliberately NO result/value field (Section 27.3, public data minimization): the analytical value is read in the
  // laboratory's own report through the two verification links, and the registered product page gets it from the
  // "pdp" projection's findings (joined by reportId) — never from a warning.
};

// A recorded vial color: its name and a validated swatch (#rrggbb). Absent when not recorded — never guessed.
export type LotColor = { name: string; swatch: string };

// One published laboratory report as the public sees it. Deliberately no analytical values (purity, quantity,
// endotoxins, sterility…) on the public verification surfaces: the customer reads the full report through the two
// verification links. The registered product page receives them through the "pdp" projection (lib/coa/contract.ts).
export type PublicReport = {
  id: string;
  lotNumber: string;
  laboratoryName: string | null;
  labReportId: string | null;
  testedOn: string | null;
  issuedOn: string | null;
  testing: "original" | "retest" | null; // only where the dates support it
  pdfUrl: string; // VERIFY VERICERT COA — the original laboratory PDF, served by VeriCert
  verificationUrl: string | null; // VERIFY WITH [LABORATORY] — the exact stored, manually confirmed laboratory URL
  // Phase 1 contract fields (optional so older callers and fixtures stay valid).
  verificationAvailable?: boolean; // false = the independent record is unavailable (e.g. a domain withdrawn for security)
  corrected?: boolean; // a published corrected laboratory report ("Corrected Laboratory Report")
  revision?: string; // identifies this exact version of the report (PDF + values); changes when a correction publishes
  warnings?: PublicWarning[];
};

export type PublicLot = {
  lotNumber: string;
  reports: PublicReport[];
  // Phase 1 contract fields (optional; rendered from Phase 2).
  defaultReportId?: string; // the newest published testing — never an older, more favourable report
  orderingAt?: string; // the date the lot is ordered by (effective date for a late historical entry)
  firstEnteredAt?: string; // when the lot number was first entered (truthful)
  historicalEntry?: boolean; // entered late through Add Historical Lot
  cap?: LotColor | null;
  crimp?: LotColor | null;
  warnings?: PublicWarning[]; // every published warning in the lot, whichever report is selected
};

// One product + strength: its current lot and its historical lots (lib/coa/chronology.ts).
export type CertificateGroup = {
  key: string;
  compoundName: string;
  sizeLabel: string | null;
  sku: string | null;
  current: PublicLot | null;
  historical: PublicLot[];
  matchedLots: string[]; // lot numbers the query matched (to point the customer at them); empty for a name search
  preview?: boolean; // administrative PREVIEW / NOT PUBLIC only — never set on public results
  previewRecordId?: string; // the record being previewed (preview only)
  olderLotsAvailable?: number; // published lots outside the 12-month browsing window (still reachable by exact lot)
};
