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
//
// Phase 1 Remediation (all optional, so findings recorded before it stay valid unchanged):
// - definitionId: the testing-library definition (lib/coa/library.ts built-in, or a custom one) — stable; the finding
//   keeps its own name/method/category as recorded, so editing a definition never rewrites history;
// - analytes: individually reported analytes (heavy metals, solvents, counterions…), each with its own result/limits;
// - page/footnote/sample: where it is printed, a footnote printed with it, the sample it belongs to (only when printed);
// - origin/review/corrected: extracted or entered by hand; flagged for review; corrected by hand after extraction.
export type TestResult = {
  key: string; // a library definition id (built-in keys are the Phase 1 KNOWN_TESTS keys), or a slug of a free-text name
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
  id?: string;
  definitionId?: string | null;
  category?: string | null;
  analytes?: Analyte[];
  page?: number | null;
  footnote?: string | null;
  sample?: string | null;
  origin?: ResultOrigin;
  review?: boolean;
  corrected?: boolean;
};

// Where a value came from. "extracted" = read from the PDF by the system; "manual" = entered by an administrator.
export type ResultOrigin = "extracted" | "manual";

// One individually reported analyte of a finding. Detection / quantification limits are analytical limits, never the
// laboratory's acceptance limit; "ND" stays "ND" (never zero, never a pass).
export type Analyte = {
  id: string;
  name: string;
  method: string | null;
  result: string | null; // as printed
  unit: string | null; // as printed (or from the column header, e.g. "LOQ (ppm)")
  loq: string | null; // limit of quantification, as printed
  lod: string | null; // limit of detection, as printed
  limit: string | null; // the laboratory's acceptance limit, as printed
  reportedStatus: string | null; // the laboratory's own status word, as printed
  sample: string | null; // only when printed
  page: number | null;
  source: string | null;
  origin: ResultOrigin;
  qualifier?: string | null;
  numeric?: number | null;
  corrected?: boolean;
};

// --- Measured quantity and chromatographic purity (Phase 1 Remediation) -----------------------------------------------
// A certificate may report several compounds (blends) and several sample vials. Every reported measurement is kept, as
// printed, with its component, its sample (only when the laboratory prints one) and its page. Nothing is averaged,
// nothing is summed across vials, and no component ratio is ever assumed.

// The component a measurement belongs to. labeledMg is the labeled component quantity ONLY when established: from the
// catalog's structured blend composition, from a single-compound strength, or entered by an administrator.
export type QuantityComponent = {
  key: string; // normalized name — the join key for measurements
  name: string; // as printed, or the catalog name
  productSlug: string | null; // permanent component association (the catalog component product), when matched
  labeledMg: number | null;
  labeledSource: "catalog" | "strength" | "manual" | null;
};

export type Measurement = {
  id: string;
  componentKey: string | null; // null = the product as a whole (single compound), or combined (purity of a blend)
  sample: string | null; // as printed ("Vial 1"); null when the laboratory prints no sample identifier
  position: number; // printed order (1-based) — an ordering, never a sample identifier
  printed: string; // exactly as printed, e.g. "11.98 mg", ">99.80%"
  method: string | null;
  page: number | null;
  source: string | null;
  origin: ResultOrigin;
  review?: boolean; // extraction could not read it with certainty
  corrected?: boolean; // an extracted value an administrator corrected by hand
  note?: string | null;
};

// A statement the laboratory printed (a reported total, or that the test was not performed), with its provenance.
export type PrintedStatement = { printed: string; page: number | null; source: string | null };

// How the value was located by extraction (never a laboratory finding): "extracted" = located completely;
// "incomplete" = located, but a part could not be read; "not_located" = extraction found nothing (NOT "not tested").
export type LocateState = "extracted" | "incomplete" | "not_located" | "manual";

export type QuantityData = {
  components: QuantityComponent[];
  measurements: Measurement[];
  reportedTotal: PrintedStatement | null; // only when the laboratory prints a total
  notPerformed: PrintedStatement | null; // only when the laboratory explicitly prints that it was not tested
  located: LocateState;
};

export type PurityData = {
  measurements: Measurement[]; // componentKey null = combined chromatographic purity of the whole product
  notPerformed: PrintedStatement | null;
  located: LocateState;
};

// An extracted item an administrator deliberately removed: re-extraction never silently brings it back.
export type RemovedItem = { kind: "finding" | "analyte" | "quantity" | "purity"; fingerprint: string; label: string; by: string; at: string };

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
  // --- Phase 1 Remediation (scripts/coa-remediation.mjs) ---
  // Structured purity / measured quantity (every component, every sample). NULL = a record from before the
  // remediation: its single legacy purity/quantity values are read as they are and flagged where they can't be
  // interpreted (never silently converted into a complete blend measurement) — lib/coa/measurements.ts.
  purityData: PurityData | null;
  quantityData: QuantityData | null;
  // Extracted items deliberately removed by an administrator (re-extraction never re-adds them).
  removedItems: RemovedItem[];
};

export const ENTRY_KINDS = ["new_lot", "historical_lot", "retest"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const ENTRY_KIND_LABELS: Record<EntryKind, string> = { new_lot: "New Lot", historical_lot: "Historical Lot", retest: "Retest" };

export type IdentityResolution = {
  code: string;
  message: string; // the exact finding resolved — a changed finding needs a new resolution
  resolution: "extraction_incorrect" | "documented_association";
  note: string;
  // Strength only (Remediation final corrections): the strength the PDF really prints, verified by the server to be
  // printed in the stored PDF. A strength conflict has no other resolution.
  correctedValue?: string;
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
  // without an explicit choice (accept_extracted). `field` is a record field, or (Remediation) a structured item path
  // such as "finding:heavy_metals", "analyte:heavy_metals/arsenic", "quantity:ipamorelin#1", "purity:#2".
  // `value`: the extracted item itself (a finding, or a purity / quantity structure), applied as-is when accepted.
  discrepancies?: { field: string; current: string | null; extracted: string; source: string; page?: number | null; label?: string; value?: unknown }[];
  // --- Phase 1 Remediation ---
  // The page each found scalar field was read from (found[field] keeps value + source).
  pages?: Record<string, number | null>;
  // Dates: every candidate printed under a recognised label, so a conflict is shown, never silently resolved.
  dateCandidates?: { field: "issuedOn" | "testedOn"; printed: string; date: string | null; label: string; page: number | null; source: string; note?: string }[];
  // Rows found inside a results table that match no testing definition: shown for review, recordable by hand.
  unrecognized?: { name: string; result: string | null; page: number | null; source: string }[];
  // Extracted findings / measurements not re-added because an administrator removed them earlier.
  skippedRemoved?: string[];
  // The structured layer's version (lets a later reader tell which rules produced the record).
  engine?: string;
};

export type Laboratory = {
  id: string;
  name: string;
  verificationHosts: string[]; // hosts on which this laboratory publishes per-certificate verification records
  accreditationNote: string | null;
  // How this laboratory prints numeric dates (Remediation): "MDY" = 9/25/2026, "DMY" = 25/9/2026. Only used to read a
  // date whose day and month are both ≤ 12; unset = such a date is left empty for the administrator (never guessed).
  dateOrder?: "MDY" | "DMY" | null;
};

// --- Laboratory testing library (Phase 1 Remediation; lib/coa/library.ts) ------------------------------------------------
export const TEST_CATEGORIES = [
  { key: "identity", name: "Identity and Characterization" },
  { key: "physical", name: "Physical and Chemical Properties" },
  { key: "microbiological", name: "Microbiological Testing" },
  { key: "contaminants", name: "Contaminants and Impurities" },
  { key: "consistency", name: "Consistency and Uniformity" },
  { key: "packaging", name: "Packaging and Container Integrity" },
  { key: "advanced", name: "Advanced Analytical Testing" },
] as const;
export type TestCategory = (typeof TEST_CATEGORIES)[number]["key"];
export const RESULT_FORMATS = ["qualitative", "numeric", "analytes", "text"] as const;
export type ResultFormat = (typeof RESULT_FORMATS)[number];

// A testing definition: what a finding IS (never that it was performed — only documented findings populate results).
export type TestDefinition = {
  id: string; // stable: built-in ids are fixed in code; custom ids are "custom_<slug>" and never change
  name: string;
  category: TestCategory;
  methods: string[]; // analytical methods associated with it (an identity finding by HPLC vs by LC-MS, …)
  resultFormat: ResultFormat;
  units: string[];
  limits: string | null; // typical limit text, informational only (the printed limit is what a finding records)
  analyteMode: boolean; // results are reported per analyte (elements, solvents, counterions…)
  aliases: string[]; // printed names recognised for it (built-in + administrator-added)
  builtin: boolean;
  active: boolean;
  dedicated?: "purity" | "quantity" | "appearance"; // recorded in a dedicated certificate field, not as a finding
  knownAnalytes?: string[]; // common analyte names — a hint for table reading, never a list of expected results
  note?: string; // the scientific distinction it keeps (e.g. bioburden is not sterility)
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
