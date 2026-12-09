import { criteriaFor, evaluateCriteria, type CriterionCheck } from "./criteria";
import { checkVerificationUrl } from "./verification-url";
import { lotOrderingAt, type AcceptanceCriteria, type AcknowledgedWarning, type CoaLot, type CoaRecord, type IdentityResolution, type Laboratory } from "./types";

// What stands between a certificate record and approval/publication. Pure; client-safe.
//
// Three levels (owner decisions D1 2026-11-14 and Phase 1 decisions 13, 14, 17 — the owner controls publication;
// quality scoring never decides it):
// - error:    a hard requirement. Blocks approval and publication: document identity (product, permanent strength,
//             VeriCert lot, laboratory and report), the original PDF, the laboratory link with its manual confirmation
//             bound to this PDF, report and laboratory, valid structured dates, review, duplicates, genuine identity conflicts and
//             synthetic data. Saving a draft is never blocked.
// - advisory: a scientific, date or extraction finding (failed/missing tests, out-of-specification results,
//             unexpected genuine dates). Never blocks by itself: the owner must ACKNOWLEDGE it (who and when), and
//             then may approve and publish. Acknowledgment never changes the finding.
// - warning:  information only.
//
// Nothing here reads inventory, stock, availability or catalog lot lists (Phase 1, owner decision 4).

export type IssueLevel = "error" | "advisory" | "warning";
export type Issue = { level: IssueLevel; code: string; message: string };

// The catalog identity a certificate is checked against — never stock.
export type ProductInfo = {
  slug: string;
  name: string;
  alternateNames: string[];
  strengths: { id: string; label: string; active: boolean }[];
  active?: boolean;
};

type Other = Pick<CoaRecord, "id" | "lotNumber" | "labReportId" | "approvalStatus" | "productSlug" | "sizeLabel" | "strengthId" | "deletedAt" | "publicVisibility" | "createdAt"> &
  Partial<Pick<CoaRecord, "publishedAt" | "isTest">>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const lotKeyOf = (s: string) => s.trim().toUpperCase();

function validDate(d: string): boolean {
  if (!DATE.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

// A person opened the laboratory link and confirmed it shows this report — for the link, the report number, the
// LABORATORY RECORD (Section 15.4) and (when `requireFile`) the very PDF as they are NOW. Changing any of them after
// confirmation makes this false; choosing another laboratory does so even when both laboratories share an approved host
// (the URL alone can't tell them apart, so the binding is to the laboratory's own id, not to its host).
// Approval and publication (`requireFile`) require the full binding: PDF and laboratory. Public display of an
// already-published report checks link + report — and the laboratory whenever the confirmation recorded one — so a
// confirmation made before PDF/laboratory binding existed doesn't silently remove a published link.
export function linkConfirmed(
  r: Pick<CoaRecord, "verificationUrl" | "labReportId" | "linkConfirmedUrl" | "linkConfirmedAt" | "linkConfirmedReportId"> &
    Partial<Pick<CoaRecord, "linkConfirmedFileSha" | "fileSha" | "linkConfirmedLaboratoryId" | "laboratoryId">>,
  opts: { requireFile?: boolean } = {}
): boolean {
  const base = Boolean(r.verificationUrl && r.linkConfirmedAt && r.linkConfirmedUrl === r.verificationUrl && (r.linkConfirmedReportId ?? "") === (r.labReportId ?? ""));
  if (!base) return false;
  const labBound = Boolean(r.laboratoryId && r.linkConfirmedLaboratoryId && r.linkConfirmedLaboratoryId === r.laboratoryId);
  if (!opts.requireFile) return r.linkConfirmedLaboratoryId ? labBound : true;
  return labBound && Boolean(r.fileSha && r.linkConfirmedFileSha && r.linkConfirmedFileSha === r.fileSha);
}

// Every advisory finding has an acknowledgment with the same code AND the same wording (so a changed finding — a
// different purity figure, a different failed test — needs a fresh acknowledgment).
export function unacknowledged(issues: Issue[], acknowledged: AcknowledgedWarning[]): Issue[] {
  return issues.filter((i) => i.level === "advisory" && !acknowledged.some((a) => a.code === i.code && a.message === i.message));
}

// An identity finding the administrator resolved — for exactly this wording.
const resolvedBy = (i: { code: string; message: string }, resolutions: IdentityResolution[]) =>
  resolutions.find((r) => r.code === i.code && r.message === i.message) ?? null;

// The current label of a record's strength, through its permanent id (a rename never detaches it).
export function strengthOf(record: Pick<CoaRecord, "strengthId">, product: ProductInfo | null) {
  return record.strengthId ? product?.strengths.find((s) => s.id === record.strengthId) ?? null : null;
}

export function validateRecord(
  record: CoaRecord,
  ctx: {
    product: ProductInfo | null;
    criteria: AcceptanceCriteria[];
    labs: Laboratory[];
    others: Other[];
    lots?: CoaLot[];
    today: string; // YYYY-MM-DD (Central Time)
  }
): { issues: Issue[]; checks: CriterionCheck[] } {
  const issues: Issue[] = [];
  const err = (code: string, message: string) => issues.push({ level: "error", code, message });
  const advise = (code: string, message: string) => issues.push({ level: "advisory", code, message });
  const warn = (code: string, message: string) => issues.push({ level: "warning", code, message });
  // A genuine identity conflict: a hard requirement until the administrator resolves it — by showing the extraction
  // candidate was wrong, or by recording a documented association (e.g. a supplier's own identifier) with a note.
  const identity = (code: string, message: string) => {
    const r = resolvedBy({ code, message }, record.identityResolutions ?? []);
    if (r) warn(`resolved_${code}`, `Resolved (${r.resolution === "extraction_incorrect" ? "extraction candidate incorrect" : "documented association"}) by ${r.by}: ${message} Note: ${r.note}`);
    else issues.push({ level: "error", code, message });
  };

  // Required fields (hard). The issue date is advisory: the certificate may genuinely not print one.
  const required: [keyof CoaRecord, string][] = [
    ["lotNumber", "VeriCert lot number"],
    ["productSlug", "Product"],
    ["laboratoryId", "Laboratory"],
    ["labReportId", "Laboratory report number"],
    ["fileId", "Original laboratory PDF"],
    ["verificationUrl", "Laboratory verification link"],
  ];
  for (const [key, label] of required) {
    const v = record[key];
    if (v === null || v === undefined || (typeof v === "string" && !v.trim())) err(`missing_${key}`, `${label} is required.`);
  }
  if (!record.issuedOn) advise("missing_issuedOn", "No issue date recorded. Leave it empty only if the certificate doesn't print one.");
  if (!record.testedOn) warn("missing_testedOn", "No test date recorded. Leave it empty only if the certificate doesn't state one.");
  if (record.labReportId && record.lotNumber && norm(record.labReportId) === norm(record.lotNumber)) {
    warn("same_ids", "The laboratory report number is the same as the VeriCert lot number. They are normally different values — check both.");
  }
  if (record.isTest) err("test_record", "This is a synthetic test record. Test records can be previewed but never published.");

  // Dates (decision 14): a structured date must be a real date (hard); a genuine but unexpected date is advisory.
  for (const [key, label] of [["testedOn", "Test date"], ["issuedOn", "Issue date"]] as const) {
    const v = record[key];
    if (!v) continue;
    if (!validDate(v)) err(`bad_${key}`, `${label} must be a real date (YYYY-MM-DD).`);
    else if (v > ctx.today) advise(`future_${key}`, `${label} ${v} is after today (${ctx.today}, Central Time). Check it against the PDF; if the laboratory printed it, keep it as printed.`);
  }
  if (record.testedOn && record.issuedOn && validDate(record.testedOn) && validDate(record.issuedOn) && record.testedOn > record.issuedOn) {
    advise("date_order", `The test date (${record.testedOn}) is after the issue date (${record.issuedOn}). Check both against the PDF; if the laboratory printed them this way, keep them as printed.`);
  }

  // Product and PERMANENT strength (hard). Display labels are presentation only (decision on unknown_size).
  const p = ctx.product;
  if (record.productSlug && !p) err("unknown_product", `No product "${record.productSlug}" in the catalog.`);
  const strength = strengthOf(record, p);
  if (!record.strengthId) {
    if (record.sizeLabel) err("unresolved_strength", `The strength "${record.sizeLabel}" isn't linked to a permanent strength. Choose the strength from the list.`);
    else err("missing_strength", "Strength is required.");
  } else if (p && !strength) {
    err("strength_product_mismatch", `The chosen strength doesn't belong to ${p.name}. Choose one of its strengths.`);
  }
  if (p) {
    const printedCompound = record.extraction?.found.compoundName?.value;
    if (printedCompound) {
      const names = [p.name, ...p.alternateNames].map(norm).filter(Boolean);
      const printed = norm(printedCompound);
      if (!names.some((n) => printed.includes(n) || n.includes(printed))) {
        identity("identity_compound", `The certificate names "${printedCompound}", which doesn't match ${p.name}${p.alternateNames.length ? ` (${p.alternateNames.join(", ")})` : ""}.`);
      }
    }
    const printedStrength = record.extraction?.found.strength?.value;
    const label = strength?.label ?? record.sizeLabel;
    if (printedStrength && label && norm(printedStrength) !== norm(label)) {
      identity("identity_strength", `The certificate states strength "${printedStrength}", but the record is for ${label}.`);
    }
    if (p.active === false) warn("product_hidden", `${p.name} is hidden from the storefront. A published certificate stays searchable regardless.`);
  }
  const printedLot = record.extraction?.found.lotNumber?.value;
  if (printedLot && record.lotNumber && lotKeyOf(printedLot) !== lotKeyOf(record.lotNumber)) {
    identity("identity_lot", `The certificate prints lot "${printedLot}", but the record is for VeriCert lot ${record.lotNumber}.`);
  }

  // Laboratory.
  if (record.laboratoryId && !ctx.labs.some((l) => l.id === record.laboratoryId)) err("unknown_lab", "The laboratory isn't on the laboratory list.");

  // One VeriCert lot number = one physical lot = one product + strength (decision 10). Other records under the same lot:
  // an identical report number is a duplicate (hard); a different report is a genuine retest (information); a
  // different product or strength under the same lot is a conflict to resolve before publication (hard).
  const live = ctx.others.filter((o) => o.id !== record.id && !o.deletedAt && record.lotNumber && o.lotNumber && lotKeyOf(o.lotNumber) === lotKeyOf(record.lotNumber));
  for (const o of live) {
    if (norm(o.labReportId ?? "") === norm(record.labReportId ?? "")) err("duplicate", `Another record already holds lot ${record.lotNumber} with this laboratory report number. If this is a corrected report, use Replace Existing COA on that record instead.`);
    else warn("other_certificate", `Lot ${record.lotNumber} has another report (${o.labReportId ?? "—"}, ${o.publicVisibility === "public" ? "published" : o.approvalStatus}). Each genuine report keeps its own identity.`);
    const differs = o.strengthId && record.strengthId ? o.strengthId !== record.strengthId
      : Boolean((o.productSlug && record.productSlug && o.productSlug !== record.productSlug) || (o.sizeLabel && record.sizeLabel && norm(o.sizeLabel) !== norm(record.sizeLabel)));
    if (differs) err("lot_identity_conflict", `Lot ${record.lotNumber} is already recorded for ${o.productSlug ?? "?"} ${o.sizeLabel ?? ""}. A VeriCert lot number belongs to one product and strength — correct whichever is wrong.`);
  }
  const lot = record.lotNumber ? ctx.lots?.find((l) => l.lotKey === lotKeyOf(record.lotNumber!)) ?? null : null;
  if (lot?.strengthId && record.strengthId && lot.strengthId !== record.strengthId && !live.length) {
    err("lot_identity_conflict", `Lot ${record.lotNumber} was first entered for a different strength. A VeriCert lot number belongs to one product and strength.`);
  }

  // The four administrative operations (decision 6). Records from before Phase 1 (entryKind null) aren't checked.
  if (record.entryKind === "new_lot" || record.entryKind === "historical_lot") {
    const earlier = live.filter((o) => o.createdAt < record.createdAt);
    if (earlier.length) err("lot_already_entered", `Lot ${record.lotNumber} was already entered (report ${earlier[0].labReportId ?? "—"}). For another genuine report of the same lot use Add Retest; for a corrected report use Replace Existing COA.`);
  }
  if (record.entryKind === "retest" && record.lotNumber && !live.length) {
    err("retest_without_lot", `A retest belongs to an existing lot, but lot ${record.lotNumber} has no other report. Choose the existing lot, or enter it as a New Lot.`);
  }
  if (record.entryKind === "historical_lot" && record.lotNumber) {
    if (!lot?.effectiveOrderingAt) err("historical_date_missing", "A historical lot needs its effective chronological date (Lot details).");
    else if (record.strengthId) {
      // It must not become the current certificate merely because it was entered recently: if another published lot of
      // this strength exists, the historical lot has to sort below the newest of them.
      const others = (ctx.others as Other[])
        .filter((o) => o.strengthId === record.strengthId && !o.deletedAt && !o.isTest && o.publishedAt && o.publicVisibility === "public" && o.lotNumber && lotKeyOf(o.lotNumber) !== lot.lotKey)
        .map((o) => ctx.lots?.find((l) => l.lotKey === lotKeyOf(o.lotNumber!)))
        .filter((l): l is CoaLot => Boolean(l));
      const newest = others.map(lotOrderingAt).sort().pop();
      if (newest && lot.effectiveOrderingAt >= newest) {
        err("historical_would_be_current", `With the effective date ${lot.effectiveOrderingAt.slice(0, 10)} this historical lot would become the CURRENT certificate, ahead of a newer published lot. Correct the effective date.`);
      }
    }
  }

  // Specification (the acceptance criteria): every finding is advisory — it flags, it never decides.
  const checks = evaluateCriteria(record, criteriaFor(record.productSlug, ctx.criteria), strength?.label ?? record.sizeLabel);
  for (const c of checks) {
    // A required test the laboratory itself reported as failed is a laboratory failure (below), not a VeriCert judgment.
    if (c.status === "failed" && record.testResults.some((t) => t.key === c.key && t.status === "failed")) continue;
    if (c.status === "failed") advise(`oos_${c.key}`, `Outside VeriCert acceptance criteria — ${c.label}: ${c.detail}`);
    else if (c.status === "not_performed") advise(`missing_test_${c.key}`, `Missing — ${c.label}: ${c.detail}`);
    else if (c.status !== "passed") advise(`review_${c.key}`, `${c.label} needs a decision: ${c.detail}`);
  }
  for (const t of record.testResults) {
    if (t.status === "failed") advise(`test_failed_${t.key}`, `Laboratory reported a failed result — ${t.name}${t.result ? `: ${t.result}` : ""}.`);
    else if (checks.some((c) => c.key === t.key)) continue;
    else if (t.status === "requires_review" || t.status === "pending") advise(`test_open_${t.key}`, `${t.name} is "${t.status.replace("_", " ")}".`);
  }

  // Laboratory verification link. Hard: it exists, passes the address rules (https, a host recorded for this
  // laboratory, a specific record page — lib/coa/verification-url.ts), has not been disabled for security, and a person
  // confirmed it shows this report in THIS PDF. There is no automatic page check (decision 11).
  if (record.verificationUrl) {
    const lab = ctx.labs.find((l) => l.id === record.laboratoryId) ?? null;
    const structural = checkVerificationUrl(record.verificationUrl, lab, record);
    if (record.verificationDisabledAt) err("verification_disabled", `The laboratory link was disabled for security (${record.verificationDisabledReason ?? "no reason recorded"}). Enter the laboratory's new record URL.`);
    else if (!structural.ok) err("verification_link_address", `The laboratory verification link can't be used: ${structural.reason}`);
    else if (!linkConfirmed(record, { requireFile: true })) {
      err("link_not_confirmed", record.linkConfirmedAt
        ? "The PDF, the link, the report number or the laboratory changed after the link was confirmed. Open the laboratory link and confirm it again."
        : "Open the laboratory link and confirm it shows this report (Confirm Laboratory Link).");
    }
  }

  // Extraction findings the administrator should see.
  for (const r of record.extraction?.rejected ?? []) warn("extraction_rejected", `Extraction proposed ${r.field} "${r.value}" but it was discarded: ${r.reason}`);
  if (record.extraction && record.extraction.missing.length) warn("extraction_missing", `Not found in the PDF (left empty): ${record.extraction.missing.join(", ")}.`);
  for (const d of record.extraction?.discrepancies ?? []) {
    advise(`extraction_discrepancy_${d.field}`, `Re-extraction reads ${d.field} as "${d.extracted}" (PDF: "${d.source}"), but the value entered by hand is "${d.current ?? "—"}". Keep it or accept the extracted value.`);
  }

  if (record.reviewStatus !== "reviewed") err("not_reviewed", "Review every field against the PDF, then mark the record reviewed.");
  return { issues, checks };
}

// The confirmed failed findings of a record (for the persistent laboratory quality alert): laboratory-reported
// failures are kept apart from results outside VeriCert's own acceptance criteria.
export function failedFindings(issues: Issue[]): { laboratory: string[]; criteria: string[] } {
  return {
    laboratory: issues.filter((i) => i.level === "advisory" && i.code.startsWith("test_failed_")).map((i) => i.message),
    criteria: issues.filter((i) => i.level === "advisory" && i.code.startsWith("oos_")).map((i) => i.message),
  };
}
