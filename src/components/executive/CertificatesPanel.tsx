"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AcceptanceCriteria, CoaLot, CoaRecord, CoaRevision, InventoryAlert, Laboratory, LotColor, PurityData, QuantityData, TestDefinition, TestResult } from "@/lib/coa/types";
import { ENTRY_KIND_LABELS, TEST_STATUS_LABELS } from "@/lib/coa/types";
import { FindingsEditor, MeasurementsEditor, TestLibrarySettings } from "./CertificateStructured";
import type { Issue, ProductInfo } from "@/lib/coa/validate";
import type { CriterionCheck } from "@/lib/coa/criteria";
import type { RecordPreview } from "@/lib/coa/contract";
import { CertificatePreviewDialog } from "./CertificatePreviewDialog";
import { LotDetails, Swatch } from "./CertificateLotDetails";

// Certificates tab (executive portal): the COA workflow (Phase 1).
//   Choose the operation — New Lot · Replace Existing COA · Add Historical Lot · Add Retest — and upload the laboratory
//   PDF → extraction proposes candidates with their source text → correct anything (SAVE CHANGES works on incomplete
//   drafts; RE-EXTRACT never overwrites what you set by hand) → resolve any genuine identity conflict → MARK REVIEWED →
//   OPEN LABORATORY LINK and CONFIRM it shows this report → ACKNOWLEDGE findings → APPROVE → PREVIEW → PUBLISH.
// Nothing is approved or published automatically; scientific findings are advisory (acknowledged, never a veto, never
// changed by acknowledgment); the server re-checks every rule (lib/coa/admin.ts). Synthetic test records can be
// previewed but never published. Approval authorizes publication — it does not mean every finding passed.

type RevisionView = CoaRevision & { issues: Issue[]; unacknowledged: Issue[]; canApprove: boolean; canPublish: boolean; linkConfirmed: boolean; reviewStatus: string };
type AdminRecord = CoaRecord & {
  issues: Issue[];
  checks: CriterionCheck[];
  unacknowledged: Issue[];
  linkConfirmed: boolean;
  canApprove: boolean;
  canPublish: boolean;
  isPublished: boolean;
  corrected: boolean;
  strengthLabel: string | null;
  lot: CoaLot | null;
  cap: LotColor | null;
  crimp: LotColor | null;
  pendingRevision: RevisionView | null;
  openAlert: InventoryAlert | null;
  openAlerts: InventoryAlert[];
  file: { fileName: string; sizeBytes: number; pageCount: number | null; sha256: string } | null;
};
type AuditEntry = { id: string; action: string; actor: string; at: string; details: unknown };
type Overview = { records: AdminRecord[]; products: ProductInfo[]; labs: Laboratory[]; criteria: AcceptanceCriteria[]; lots: CoaLot[]; alerts: InventoryAlert[]; serverToday: string; library: TestDefinition[] };
type Conflict = { kind: "duplicate_pdf" | "same_report" | "existing_lot"; recordId: string; lotNumber: string | null; labReportId: string | null; productSlug: string | null; sizeLabel: string | null; published: boolean; deleted: boolean };
type Mode = "new_lot" | "replace" | "historical_lot" | "retest";

const LABEL = "text-[10px] uppercase tracking-[0.1em] text-white/40";
const BUTTON = "border border-white/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-white/70 hover:border-[var(--x-muted)] hover:text-[var(--x-text)] disabled:opacity-30";
const FIELD_LABEL = "text-[10px] uppercase tracking-[0.08em] text-white/45"; // persistent field labels (same as CertificateStructured)
const PRIMARY = "border border-[var(--x-muted)] bg-[var(--x-raised)] px-4 py-2 text-xs uppercase tracking-[0.12em] text-[var(--x-text)] hover:border-[var(--x-text)] disabled:opacity-30";
const DANGER = "border border-[var(--x-negative)]/60 px-4 py-2 text-xs uppercase tracking-[0.12em] text-[var(--x-negative)] hover:bg-[var(--x-negative)]/10 disabled:opacity-30";

const MODES: { mode: Mode; label: string; help: string }[] = [
  { mode: "new_lot", label: "New Lot", help: "An ordinary newly tested VeriCert lot. It becomes current only when you publish it." },
  { mode: "replace", label: "Replace Existing COA", help: "The laboratory issued a corrected report. Choose the exact report it replaces; the published version stays public until you publish the correction." },
  { mode: "historical_lot", label: "Add Historical Lot", help: "A legitimate older lot entered late. It takes its place by the effective date you give, never ahead of a newer lot just because it was uploaded today." },
  { mode: "retest", label: "Add Retest", help: "Another genuine report for an existing lot. It joins that lot; the lot's place in the chronology and its colors don't change." },
];

// Readable names for the fields a pending revision changes.
const FIELD_LABELS: Record<string, string> = {
  labReportId: "Laboratory report number", verificationUrl: "Laboratory verification link", testedOn: "Date tested", issuedOn: "Date issued",
  purityResult: "Purity (as printed)", purityPercent: "Purity figure", quantityResult: "Measured quantity (as printed)", quantityMg: "Quantity figure (mg)",
  appearance: "Appearance", testResults: "Laboratory findings", purityData: "Purity results", quantityData: "Measured quantity results",
};

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
}
const recordLabel = (r: Pick<CoaRecord, "compoundName" | "sizeLabel" | "lotNumber" | "labReportId">) =>
  `${r.compoundName ?? "Product not set"}${r.sizeLabel ? ` ${r.sizeLabel}` : ""} · lot ${r.lotNumber ?? "—"}${r.labReportId ? ` · report ${r.labReportId}` : ""}`;
const alertText = (a: InventoryAlert) => {
  const d = a.details as { laboratory?: string[]; criteria?: string[]; failed?: string[] } | null;
  return [...(d?.laboratory ?? []), ...(d?.criteria ?? []), ...(d?.failed ?? [])].join(" ") || a.reason;
};
// Alerts raised before Phase 1 carried an inventory instruction; they are shown with certificate wording.
const alertTitle = (a: InventoryAlert) => (/REVIEW INVENTORY/.test(a.reason) ? "LABORATORY QUALITY ALERT — FAILED TEST RESULT" : a.reason);

function StatusLine({ r }: { r: AdminRecord }) {
  const errors = r.issues.filter((i) => i.level === "error").length;
  const chip = "border px-1.5 py-0.5";
  return (
    <div className="space-y-1 text-[11px]">
      <div className="flex flex-wrap gap-1">
        {r.deletedAt && <span className={`${chip} border-[var(--x-negative)]/60 text-[var(--x-negative)]`}>DELETED</span>}
        {r.isTest && <span className={`${chip} border-[var(--x-warning)]/60 text-[var(--x-warning)]`}>TEST DATA</span>}
        {r.entryKind && <span className={`${chip} border-white/20 text-white/60`}>{ENTRY_KIND_LABELS[r.entryKind]}</span>}
        <span className={`${chip} ${r.approvalStatus === "approved" ? "border-[var(--x-positive)]/50 text-[var(--x-positive)]" : r.approvalStatus === "rejected" ? "border-[var(--x-negative)]/50 text-[var(--x-negative)]" : "border-white/20 text-white/60"}`}>{r.approvalStatus}</span>
        <span className={`${chip} ${r.isPublished ? "border-[var(--x-gold)] text-[var(--x-gold)]" : "border-white/15 text-white/40"}`}>{r.isPublished ? "PUBLISHED" : "not public"}</span>
        {r.corrected && <span className={`${chip} border-white/20 text-white/60`}>corrected report</span>}
        {r.linkConfirmed && <span className={`${chip} border-white/20 text-white/60`}>link confirmed</span>}
        {r.verificationDisabledAt && <span className={`${chip} border-[var(--x-negative)]/60 text-[var(--x-negative)]`}>link disabled</span>}
        {r.pendingRevision && <span className={`${chip} border-[var(--x-warning)]/60 text-[var(--x-warning)]`}>{r.pendingRevision.kind === "correction" ? "correction pending" : "revision pending"}</span>}
        {r.openAlerts.length > 0 && <span className={`${chip} border-[var(--x-negative)]/60 text-[var(--x-negative)]`}>LAB QUALITY ALERT</span>}
      </div>
      <p className="text-white/50">
        {r.reviewStatus === "reviewed" ? "Reviewed" : "Needs review"}
        {!r.isPublished && !r.deletedAt && ` · ${errors ? `${errors} requirement${errors === 1 ? "" : "s"} open` : r.unacknowledged.length ? `${r.unacknowledged.length} finding${r.unacknowledged.length === 1 ? "" : "s"} to acknowledge` : r.approvalStatus === "pending" ? "ready to approve" : "ready to publish"}`}
      </p>
    </div>
  );
}

// DELETE COA confirmation, naming exactly what will be deleted. A published certificate needs a reason (a withdrawal).
function DeleteConfirm({ r, onCancel, onConfirm, busy }: { r: AdminRecord; onCancel: () => void; onConfirm: (reason: string) => void; busy: boolean }) {
  const [why, setWhy] = useState("");
  return (
    <div role="alertdialog" aria-labelledby={`del-${r.id}`} className="mt-3 border border-[var(--x-negative)]/50 bg-[var(--x-negative)]/5 p-4 text-xs text-white/80">
      <p id={`del-${r.id}`} className="font-semibold uppercase tracking-[0.12em] text-[var(--x-negative)]">Delete this certificate?</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
        <dt className="text-white/50">Product</dt><dd>{r.compoundName ?? "—"}</dd>
        <dt className="text-white/50">Strength</dt><dd>{r.strengthLabel ?? "—"}</dd>
        <dt className="text-white/50">VeriCert lot</dt><dd className="font-mono">{r.lotNumber ?? "—"}</dd>
        <dt className="text-white/50">Laboratory report</dt><dd className="font-mono">{r.labReportId ?? "—"}</dd>
      </dl>
      <p className="mt-2 text-white/60">
        {r.isPublished ? "It is published: it leaves the public search, lot page and PDF link immediately. " : ""}
        Other reports in this lot are not affected. The record, its PDF and its history are kept and can be restored.
      </p>
      {r.isPublished && <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (required for a published certificate)" className="input-field mt-2 max-w-md" aria-label="Deletion reason" />}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy || (r.isPublished && why.trim().length < 3)} onClick={() => onConfirm(why)} className={DANGER}>Delete COA</button>
        <button type="button" disabled={busy} onClick={onCancel} className={BUTTON}>Cancel</button>
      </div>
    </div>
  );
}

export function CertificatesPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [isTest, setIsTest] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [conflict, setConflict] = useState<{ file: File; conflict: Conflict; message: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [pendingSelect, setPendingSelect] = useState<string | null>(null);
  // The operation and its inputs.
  const [mode, setMode] = useState<Mode>("new_lot");
  const [lotInput, setLotInput] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [opReason, setOpReason] = useState("");
  const [retestLot, setRetestLot] = useState("");
  const [replaceId, setReplaceId] = useState("");
  const editorDirty = useRef(false);
  const onEditorDirty = useCallback((d: boolean) => { editorDirty.current = d; }, []);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/executive/certificates", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(json.error ?? "Couldn't load certificates."); return; }
    setData(json);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch
    load();
  }, [load]);

  // Switching to another record never silently drops unsaved edits.
  function trySelect(id: string | null) {
    if (editorDirty.current && id !== selected) { setPendingSelect(id ?? "__close__"); return; }
    editorDirty.current = false;
    setSelected(id);
  }

  const liveRecords = data?.records.filter((r) => !r.deletedAt) ?? [];
  const retestLots = (data?.lots ?? []).filter((l) => liveRecords.some((r) => r.lotNumber && r.lotNumber.trim().toUpperCase() === l.lotKey));
  const ready =
    mode === "new_lot" ? true
    : mode === "replace" ? Boolean(replaceId)
    : mode === "retest" ? Boolean(retestLot)
    : Boolean(lotInput.trim() && effectiveDate && opReason.trim().length >= 3);

  async function sendUpload(file: File, opts: { asNew?: boolean; mode?: Mode; lot?: string } = {}) {
    const m = opts.mode ?? mode;
    if (m === "replace") return uploadAsCorrection(file, replaceId, opReason);
    const body = new FormData();
    body.set("file", file);
    body.set("mode", m);
    if (isTest) body.set("isTest", "1");
    if (opts.asNew) body.set("asNew", "1");
    const lot = opts.lot ?? (m === "retest" ? retestLot : lotInput.trim());
    if (lot) body.set("lotNumber", lot);
    if (m === "historical_lot") { body.set("effectiveDate", effectiveDate); body.set("reason", opReason); }
    const res = await fetch("/api/executive/certificates", { method: "POST", body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (json.conflict) setConflict({ file, conflict: json.conflict, message: json.error });
      else setError(`${file.name}: ${json.error ?? "upload failed."}`);
      return;
    }
    setNotice(`Uploaded ${file.name} (${MODES.find((x) => x.mode === m)?.label}). Check the extracted fields against the PDF; it is saved as a draft and nothing is public.`);
    trySelect(json.record.id);
  }

  async function upload(files: FileList | File[]) {
    setError(null); setNotice(null); setConflict(null);
    if (!ready) { setError("Complete the operation's details first."); return; }
    const list = Array.from(files);
    if (mode !== "new_lot" && list.length > 1) { setError("Upload one PDF at a time for this operation."); return; }
    for (const file of list) {
      setUploading(file.name);
      await sendUpload(file);
    }
    setUploading(null);
    await load();
  }

  async function uploadAsCorrection(file: File, recordId: string, reason = "") {
    setUploading(file.name); setError(null);
    const body = new FormData();
    body.set("file", file);
    if (reason) body.set("reason", reason);
    const res = await fetch(`/api/executive/certificates/${recordId}`, { method: "POST", body });
    const json = await res.json().catch(() => ({}));
    setUploading(null);
    setConflict(null);
    if (!res.ok) { setError(json.error ?? "Couldn't upload the correction."); return; }
    setNotice(json.record.pendingRevision ? "Corrected report saved as a pending correction. The published version stays public until you review it, confirm its link, approve it and publish the correction." : "Corrected PDF attached to the draft. Review it again.");
    trySelect(recordId);
    await load();
  }

  async function quickAction(r: AdminRecord, action: string, reason?: string) {
    setError(null); setNotice(null);
    const res = await fetch(`/api/executive/certificates/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(`${json.error ?? "That didn't work."}${json.issues ? ` ${json.issues.map((i: Issue) => i.message).join(" ")}` : ""}`); return false; }
    setNotice(`${action.replace(/_/g, " ")}: ${recordLabel(r)} — done.`);
    await load();
    return true;
  }

  async function remove(r: AdminRecord, reason: string) {
    const res = await fetch(`/api/executive/certificates/${r.id}?reason=${encodeURIComponent(reason)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setConfirmDelete(null);
    if (!res.ok) { setError(json.error ?? "Couldn't delete."); return; }
    setNotice(`Deleted ${recordLabel(r)}. It can be restored from "Show deleted".`);
    await load();
  }

  const visible = data?.records.filter((r) => showDeleted || !r.deletedAt) ?? [];
  const openAlerts = data?.alerts.filter((a) => !a.acknowledgedAt) ?? [];

  return (
    <div className="space-y-6">
      {openAlerts.length > 0 && (
        <div role="alert" className="command-panel border border-[var(--x-negative)]/60 p-5" data-quality-alerts>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--x-negative)]">Laboratory quality alerts</p>
          <ul className="mt-2 space-y-1 text-xs text-white/80">
            {openAlerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-2">
                <span>
                  <span className="font-semibold">{alertTitle(a)}</span> · {data?.products.find((p) => p.slug === a.productSlug)?.name ?? a.productSlug ?? "—"} {a.sizeLabel ?? ""} · lot <span className="font-mono">{a.lotNumber ?? "—"}</span> — {alertText(a)}
                </span>
                <button type="button" onClick={() => trySelect(a.recordId)} className={BUTTON}>Open record</button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-white/50">Each alert stays until you acknowledge it in the record. Acknowledging records your review; it never changes the laboratory finding, approves or publishes anything.</p>
        </div>
      )}

      <div className="command-panel p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">Certificates of Analysis</p>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-white/70">
          Choose the operation, then upload the laboratory&apos;s original PDF. Extraction proposes values with the text it read
          them from; check and correct every field against the PDF — drafts save at any point. Then mark it reviewed, open the
          laboratory link and confirm it shows this report, acknowledge any findings, approve and publish. Only certificates
          you publish appear publicly.
        </p>

        <div className="mt-5" role="radiogroup" aria-label="Certificate operation" data-operations>
          <div className="flex flex-wrap gap-2">
            {MODES.map((m) => (
              <button key={m.mode} type="button" role="radio" aria-checked={mode === m.mode} onClick={() => setMode(m.mode)} className={`${mode === m.mode ? "border-[var(--x-gold)] text-[var(--x-gold)]" : "border-white/20 text-white/70"} border px-3 py-1.5 text-[11px] uppercase tracking-[0.12em]`} data-operation={m.mode}>
                {m.label}
              </button>
            ))}
          </div>
          <p className="mt-2 max-w-3xl text-xs text-white/55">{MODES.find((m) => m.mode === mode)!.help}</p>
          <div className="mt-3 grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
            {mode === "new_lot" && (
              <label className="block">
                <span className={LABEL}>VeriCert lot number (optional — read from the PDF if left empty)</span>
                <input value={lotInput} onChange={(e) => setLotInput(e.target.value)} className="input-field mt-1 font-mono" aria-label="New lot number" />
              </label>
            )}
            {mode === "replace" && (
              <>
                <label className="block sm:col-span-2">
                  <span className={LABEL}>Report being replaced</span>
                  <select value={replaceId} onChange={(e) => setReplaceId(e.target.value)} className="input-field mt-1" aria-label="Report being replaced">
                    <option value="">— choose the exact report —</option>
                    {liveRecords.filter((r) => r.lotNumber && r.approvalStatus !== "rejected").map((r) => <option key={r.id} value={r.id}>{recordLabel(r)}{r.isPublished ? " (published)" : ""}</option>)}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className={LABEL}>Reason for the replacement (optional)</span>
                  <input value={opReason} onChange={(e) => setOpReason(e.target.value)} className="input-field mt-1" aria-label="Replacement reason" />
                </label>
              </>
            )}
            {mode === "historical_lot" && (
              <>
                <label className="block">
                  <span className={LABEL}>Printed VeriCert lot number</span>
                  <input value={lotInput} onChange={(e) => setLotInput(e.target.value)} className="input-field mt-1 font-mono" aria-label="Historical lot number" />
                </label>
                <label className="block">
                  <span className={LABEL}>Effective chronological date (Central)</span>
                  <input type="date" value={effectiveDate} max={data?.serverToday} onChange={(e) => setEffectiveDate(e.target.value)} className="input-field mt-1" aria-label="Effective chronological date" />
                </label>
                <label className="block sm:col-span-2">
                  <span className={LABEL}>Why it is entered now</span>
                  <input value={opReason} onChange={(e) => setOpReason(e.target.value)} className="input-field mt-1" aria-label="Historical entry reason" />
                </label>
              </>
            )}
            {mode === "retest" && (
              <label className="block sm:col-span-2">
                <span className={LABEL}>Existing lot</span>
                <select value={retestLot} onChange={(e) => setRetestLot(e.target.value)} className="input-field mt-1" aria-label="Retest lot">
                  <option value="">— choose the lot —</option>
                  {retestLots.map((l) => <option key={l.id} value={l.lotNumber}>{l.lotNumber}{l.sizeLabel ? ` · ${data?.products.find((p) => p.slug === l.productSlug)?.name ?? l.productSlug} ${l.sizeLabel}` : ""}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
          className={`mt-5 flex flex-col items-center justify-center gap-3 border border-dashed px-6 py-8 text-center transition-colors ${dragging ? "border-[var(--x-text)] bg-[var(--x-raised)]" : "border-white/20"}`}
        >
          <p className="text-sm text-white/70">{uploading ? `Uploading and reading ${uploading}…` : `Drop the certificate PDF${mode === "new_lot" ? "s" : ""} here — ${MODES.find((m) => m.mode === mode)!.label}`}</p>
          <button type="button" disabled={Boolean(uploading) || !ready} onClick={() => fileInput.current?.click()} className={BUTTON} data-choose-pdf>Choose PDF{mode === "new_lot" ? " files" : ""}</button>
          <input ref={fileInput} type="file" accept="application/pdf" multiple={mode === "new_lot"} className="hidden" onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ""; }} aria-label="Certificate PDF files" />
          {mode !== "replace" && (
            <label className="flex items-center gap-2 text-xs text-white/60">
              <input type="checkbox" checked={isTest} onChange={(e) => setIsTest(e.target.checked)} className="h-4 w-4 accent-[var(--x-warning)]" aria-label="Synthetic test record" />
              Synthetic test record — flagged as test data, can be previewed, never published
            </label>
          )}
          <p className="text-[11px] text-white/40">PDF only, up to 4 MB. The file is stored exactly as uploaded and is never altered.</p>
        </div>

        {conflict && (
          <div role="alertdialog" aria-label="Upload conflict" className="mt-4 border border-[var(--x-warning)]/50 bg-[var(--x-warning)]/5 p-4 text-xs text-white/80" data-upload-conflict>
            <p className="font-semibold text-[var(--x-warning)]">{conflict.file.name}: {conflict.message}</p>
            <p className="mt-1 text-white/60">
              Existing record: {data?.products.find((p) => p.slug === conflict.conflict.productSlug)?.name ?? conflict.conflict.productSlug ?? "—"} {conflict.conflict.sizeLabel ?? ""} · lot {conflict.conflict.lotNumber ?? "—"} · report {conflict.conflict.labReportId ?? "—"} · {conflict.conflict.deleted ? "deleted" : conflict.conflict.published ? "published" : "not published"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => { if (conflict.conflict.deleted) setShowDeleted(true); trySelect(conflict.conflict.recordId); setConflict(null); }} className={BUTTON}>Open existing record</button>
              {(conflict.conflict.kind === "same_report" || conflict.conflict.kind === "existing_lot") && !conflict.conflict.deleted && (
                <button type="button" onClick={() => uploadAsCorrection(conflict.file, conflict.conflict.recordId)} className={BUTTON}>Replace that report with this corrected PDF</button>
              )}
              {conflict.conflict.kind === "existing_lot" && conflict.conflict.lotNumber && (
                <button type="button" onClick={async () => { const f = conflict.file; const lot = conflict.conflict.lotNumber!; setConflict(null); setUploading(f.name); await sendUpload(f, { mode: "retest", lot }); setUploading(null); await load(); }} className={BUTTON}>Add it as a retest of lot {conflict.conflict.lotNumber}</button>
              )}
              {conflict.conflict.kind === "same_report" && (
                <button type="button" onClick={async () => { const f = conflict.file; setConflict(null); setUploading(f.name); await sendUpload(f, { asNew: true }); setUploading(null); await load(); }} className={BUTTON}>Keep as a separate record</button>
              )}
              <button type="button" onClick={() => setConflict(null)} className={BUTTON}>Cancel</button>
            </div>
          </div>
        )}

        {pendingSelect && (
          <div role="alertdialog" aria-label="Unsaved changes" className="mt-4 border border-[var(--x-warning)]/50 p-3 text-xs text-white/80">
            You have unsaved changes in the open certificate.
            <span className="ml-3 inline-flex gap-2">
              <button type="button" onClick={() => { editorDirty.current = false; setSelected(pendingSelect === "__close__" ? null : pendingSelect); setPendingSelect(null); }} className={BUTTON}>Discard and continue</button>
              <button type="button" onClick={() => setPendingSelect(null)} className={BUTTON}>Keep editing</button>
            </span>
          </div>
        )}
        {notice && <p role="status" className="mt-4 border border-[var(--x-positive)]/40 p-3 text-xs text-[var(--x-positive)]">{notice}</p>}
        {error && <p role="alert" className="mt-4 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}

        <div className="mt-4 flex items-center gap-2 text-xs text-white/60">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} className="h-4 w-4" aria-label="Show deleted certificates" />
            Show deleted
          </label>
        </div>

        <div className="mt-3 overflow-x-auto">
          {!data ? (
            <p className="text-sm text-white/30">Loading…</p>
          ) : visible.length === 0 ? (
            <p className="text-sm text-white/30">No certificates yet.</p>
          ) : (
            <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/15 text-xs uppercase tracking-[0.1em] text-white/40">
                  <th className="pb-3 pr-4 font-normal">Title</th>
                  <th className="pb-3 pr-4 font-normal">Report</th>
                  <th className="pb-3 pr-4 font-normal">Status</th>
                  <th className="pb-3 pr-4 font-normal">Dates</th>
                  <th className="pb-3 pr-4 font-normal">Last modified</th>
                  <th className="pb-3 font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} data-certificate={r.id} className={`border-b border-white/5 align-top ${r.deletedAt ? "opacity-60" : ""}`}>
                    <td className="py-3 pr-4">
                      <p className="text-white">{r.compoundName ?? "Product not set"}{r.strengthLabel ? ` · ${r.strengthLabel}` : ""}</p>
                      <p className="font-mono text-xs text-white/60">Lot {r.lotNumber ?? "—"}</p>
                      {r.lot && <p className="text-[10px] text-white/35">{r.lot.effectiveOrderingAt ? `Historical lot, ordered as of ${new Date(r.lot.effectiveOrderingAt).toLocaleDateString()}` : `Lot first entered ${when(r.lot.firstUploadedAt)}`}{r.lot.needsReview ? " · needs review" : ""}</p>}
                      {(r.cap || r.crimp) && <p className="mt-0.5 flex gap-3 text-[10px] text-white/55"><span>Cap <Swatch color={r.cap} size={10} /></span><span>Crimp <Swatch color={r.crimp} size={10} /></span></p>}
                    </td>
                    <td className="py-3 pr-4 text-xs text-white/60">
                      <p>{r.laboratoryName ?? "Laboratory not set"} · report {r.labReportId ?? "—"}</p>
                      <p>Purity {r.purityResult ?? "—"} · Quantity {r.quantityResult ?? "—"}</p>
                      {r.fileId && <a href={`/api/executive/certificates/${r.id}/pdf`} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-white">Open PDF</a>}
                    </td>
                    <td className="py-3 pr-4"><StatusLine r={r} /></td>
                    <td className="py-3 pr-4 text-xs text-white/60">
                      <p>Tested {r.testedOn ?? "—"}</p>
                      <p>Issued {r.issuedOn ?? "—"}</p>
                      {r.publishedAt && <p>Published {when(r.publishedAt)}</p>}
                    </td>
                    <td className="py-3 pr-4 text-xs text-white/60">
                      {when(r.updatedAt)}
                      <span className="block text-[10px] text-white/35">{r.updatedBy}</span>
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => trySelect(r.id)} className={BUTTON}>{r.deletedAt ? "View" : "Edit"}</button>
                        {r.deletedAt ? (
                          <button type="button" onClick={() => quickAction(r, "restore")} className={BUTTON}>Restore</button>
                        ) : (
                          <>
                            <button type="button" disabled={!r.canApprove} onClick={() => quickAction(r, "approve")} className={BUTTON} title={r.canApprove ? "" : "Open the editor to see what's left"}>Approve</button>
                            {!r.isPublished && <button type="button" disabled={!r.canPublish} onClick={() => quickAction(r, "publish")} className={BUTTON} title={r.canPublish ? "" : "Open the editor to see what's left"}>Publish</button>}
                            <button type="button" onClick={() => setConfirmDelete(r.id)} className={BUTTON}>Delete</button>
                          </>
                        )}
                      </div>
                      {confirmDelete === r.id && <DeleteConfirm r={r} busy={false} onCancel={() => setConfirmDelete(null)} onConfirm={(why) => remove(r, why)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {selected && data && (
        <RecordEditor
          key={selected}
          id={selected}
          overview={data}
          onDirty={onEditorDirty}
          onClose={() => trySelect(null)}
          onChanged={async (msg) => { if (msg) setNotice(msg); await load(); }}
        />
      )}

      {data && <Settings overview={data} onChanged={load} />}
    </div>
  );
}

// --- Editor ------------------------------------------------------------------------------------------------------------

type Form = {
  lotNumber: string; productSlug: string; strengthId: string; laboratoryId: string; labReportId: string; testedOn: string; issuedOn: string;
  purityResult: string; purityPercent: string; quantityResult: string; quantityMg: string; appearance: string; verificationUrl: string;
  testResults: TestResult[];
  purityData: PurityData | null;
  quantityData: QuantityData | null;
};
const toForm = (r: CoaRecord): Form => ({
  lotNumber: r.lotNumber ?? "", productSlug: r.productSlug ?? "", strengthId: r.strengthId ?? "", laboratoryId: r.laboratoryId ?? "", labReportId: r.labReportId ?? "",
  testedOn: r.testedOn ?? "", issuedOn: r.issuedOn ?? "", purityResult: r.purityResult ?? "", purityPercent: r.purityPercent?.toString() ?? "",
  quantityResult: r.quantityResult ?? "", quantityMg: r.quantityMg?.toString() ?? "", appearance: r.appearance ?? "", verificationUrl: r.verificationUrl ?? "",
  testResults: r.testResults, purityData: r.purityData ?? null, quantityData: r.quantityData ?? null,
});
// The single "as printed" input edits the structured data only while it holds at most one plain measurement (no
// component, no sample); otherwise the structured editor below is the only way to change it.
const singleMode = (d: PurityData | QuantityData | null) => !d || (d.measurements.length <= 1 && d.measurements.every((m) => !m.componentKey && !m.sample) && !((d as QuantityData).components?.length > 1));
function withSingle<T extends PurityData | QuantityData>(d: T | null, kind: "purity" | "quantity", printed: string): T | null {
  if (!d) return d; // a record from before the remediation: the legacy single value only
  const m = d.measurements[0];
  const ms = printed.trim()
    ? [m ? { ...m, printed } : { id: `${kind}-1`, componentKey: null, sample: null, position: 1, printed, method: null, page: null, source: null, origin: "manual" as const }]
    : [];
  return { ...d, measurements: ms };
}

function IssueList({ issues, acknowledged }: { issues: Issue[]; acknowledged: { code: string; message: string }[] }) {
  const errors = issues.filter((i) => i.level === "error");
  const advisories = issues.filter((i) => i.level === "advisory");
  const notes = issues.filter((i) => i.level === "warning");
  const acked = (i: Issue) => acknowledged.some((a) => a.code === i.code && a.message === i.message);
  const serious = (i: Issue) => i.code.startsWith("test_failed_") || i.code.startsWith("oos_");
  return (
    <div className="space-y-3 text-xs" data-issues>
      <div>
        <p className="text-[10px] uppercase tracking-[0.1em] text-red-300">Required before approval and publication</p>
        {errors.length === 0 ? <p className="mt-1 text-[var(--x-positive)]">All met.</p> : (
          <ul className="mt-1 space-y-1">{errors.map((i, n) => <li key={n} data-level="error" data-code={i.code} className="text-red-300">{i.message}</li>)}</ul>
        )}
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--x-warning)]">Findings — advisory; acknowledge to proceed (acknowledging never changes a result)</p>
        {advisories.length === 0 ? <p className="mt-1 text-white/50">None.</p> : (
          <ul className="mt-1 space-y-1">
            {advisories.map((i, n) => (
              <li key={n} data-level="advisory" data-code={i.code} className={acked(i) ? "text-white/50" : serious(i) ? "font-semibold text-[var(--x-negative)]" : "text-[var(--x-warning)]"}>
                {acked(i) ? "Acknowledged (still as reported) — " : ""}{i.message}
              </li>
            ))}
          </ul>
        )}
      </div>
      {notes.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40">Notes</p>
          <ul className="mt-1 space-y-1">{notes.map((i, n) => <li key={n} data-level="warning" className="text-white/60">{i.message}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

// A genuine identity conflict (printed compound / strength / lot vs the record) is resolved, not acknowledged.
function IdentityResolver({ issues, busy, onResolve }: { issues: Issue[]; busy: boolean; onResolve: (code: string, resolution: string, note: string, correctedValue?: string) => Promise<boolean> }) {
  const open = issues.filter((i) => i.level === "error" && i.code.startsWith("identity_"));
  const [res, setRes] = useState<Record<string, { resolution: string; note: string; corrected?: string }>>({});
  if (!open.length) return null;
  return (
    <div className="mt-4 border border-red-500/40 p-4 text-xs" data-identity-findings>
      <p className="font-semibold uppercase tracking-[0.12em] text-red-300">Identity findings — resolve before publication</p>
      <p className="mt-1 text-white/55">If the extracted value is wrong, correct the record or mark the extraction candidate incorrect. If the laboratory document genuinely uses another identifier (e.g. the supplier&apos;s lot number), record the documented association. A real mismatch must be fixed, not acknowledged.</p>
      {open.map((i) => {
        const v = res[i.code] ?? { resolution: "extraction_incorrect", note: "" };
        // Strength (Remediation final corrections): never resolved by association. Choose the matching strength — or,
        // only when the extraction read the wrong line, give the strength the PDF prints (the server checks it is printed
        // in the PDF and matches the chosen strength).
        if (i.code === "identity_strength") {
          const corrected = v.corrected ?? "";
          return (
            <div key={i.code} className="mt-3 border-t border-white/10 pt-3" data-identity-code={i.code}>
              <p className="text-red-300">{i.message}</p>
              <p className="mt-1 text-white/55" data-strength-conflict-help>A strength printed on the laboratory document can&apos;t be overridden. Choose the strength above that matches the document. Only if the extraction took the wrong line, enter the strength exactly as the PDF prints it.</p>
              {/* Owner Decision 4: every instruction is visible text with a persistent label — never only a placeholder,
                  which disappears once typing starts and is clipped in narrow fields. */}
              <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-end">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className={FIELD_LABEL} data-field-label>Strength exactly as printed on the PDF</span>
                  <input value={corrected} onChange={(e) => setRes({ ...res, [i.code]: { ...v, corrected: e.target.value } })} placeholder="e.g. 5mg / 5mg" className="input-field" aria-label="Strength as printed on the PDF" />
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className={FIELD_LABEL} data-field-label>Which line the extraction took instead (required)</span>
                  <input value={v.note} onChange={(e) => setRes({ ...res, [i.code]: { ...v, note: e.target.value } })} placeholder="e.g. the Amount line on page 1" className="input-field" aria-label={`Resolution note for ${i.code}`} />
                </label>
                <button type="button" disabled={busy || v.note.trim().length < 3 || !corrected.trim()} onClick={() => onResolve(i.code, "extraction_incorrect", v.note, corrected.trim())} className={`${BUTTON} py-2`} data-correct-strength>Correct the extracted strength</button>
              </div>
              <p className="mt-2 text-white/45" data-strength-correction-rule>The server accepts the correction only if that strength is printed in the PDF and matches the strength chosen above.</p>
            </div>
          );
        }
        return (
          <div key={i.code} className="mt-3 border-t border-white/10 pt-3" data-identity-code={i.code}>
            <p className="text-red-300">{i.message}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_auto] sm:items-end">
              <label className="flex min-w-0 flex-col gap-1">
                <span className={FIELD_LABEL} data-field-label>Resolution</span>
                <select value={v.resolution} onChange={(e) => setRes({ ...res, [i.code]: { ...v, resolution: e.target.value } })} className="input-field" aria-label={`Resolution for ${i.code}`}>
                  <option value="extraction_incorrect">The extraction candidate is incorrect</option>
                  <option value="documented_association">Documented association (another genuine identifier)</option>
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className={FIELD_LABEL} data-field-label>What the document shows (required)</span>
                <input value={v.note} onChange={(e) => setRes({ ...res, [i.code]: { ...v, note: e.target.value } })} className="input-field" aria-label={`Resolution note for ${i.code}`} />
              </label>
              <button type="button" disabled={busy || v.note.trim().length < 3} onClick={() => onResolve(i.code, v.resolution, v.note)} className={`${BUTTON} py-2`}>Resolve</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecordEditor({ id, overview, onClose, onChanged, onDirty }: { id: string; overview: Overview; onClose: () => void; onChanged: (msg?: string) => Promise<void>; onDirty: (dirty: boolean) => void }) {
  const [record, setRecord] = useState<AdminRecord | null>(null);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");
  const [ackNote, setAckNote] = useState("");
  const [alertNotes, setAlertNotes] = useState<Record<string, string>>({});
  const [openedUrl, setOpenedUrl] = useState<string | null>(null);
  const [openedRevUrl, setOpenedRevUrl] = useState<string | null>(null);
  const [accept, setAccept] = useState<string[]>([]);
  const [preview, setPreview] = useState<RecordPreview | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const correctionInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/executive/certificates/${id}`, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(json.error ?? "Couldn't load the record."); return; }
    setRecord(json.record);
    setForm(toForm(json.record));
    setAuditLog(json.audit);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  // Unsaved-change protection: the panel won't switch records, and the browser warns before leaving the page.
  const dirty = Boolean(record && form && JSON.stringify(form) !== JSON.stringify(toForm(record)));
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  if (!record || !form) return <div className="command-panel p-6"><p className="text-sm text-white/40">{err ?? "Loading…"}</p></div>;
  const product = overview.products.find((p) => p.slug === form.productSlug);
  const locked = record.approvalStatus === "rejected" || Boolean(record.deletedAt);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function send(body: object, success: string | ((json: { revision?: boolean }) => string)) {
    setBusy(true); setErr(null); setMsg(null);
    const res = await fetch(`/api/executive/certificates/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(`${json.error ?? "That didn't work."}${json.issues ? " " + json.issues.map((i: Issue) => i.message).join(" ") : ""}`); return false; }
    setMsg(typeof success === "function" ? success(json) : success);
    await load();
    await onChanged();
    return true;
  }

  function save() {
    const f = form!;
    send({
      fields: {
        lotNumber: f.lotNumber || null, productSlug: f.productSlug || null, strengthId: f.strengthId || null, laboratoryId: f.laboratoryId || null,
        labReportId: f.labReportId || null, testedOn: f.testedOn || null, issuedOn: f.issuedOn || null, purityResult: f.purityResult || null,
        quantityResult: f.quantityResult || null, appearance: f.appearance || null, verificationUrl: f.verificationUrl || null, testResults: f.testResults,
        ...(f.purityPercent !== (record!.purityPercent?.toString() ?? "") ? { purityPercent: f.purityPercent === "" ? null : f.purityPercent } : {}),
        ...(f.quantityMg !== (record!.quantityMg?.toString() ?? "") ? { quantityMg: f.quantityMg === "" ? null : f.quantityMg } : {}),
        // Structured purity / quantity (Remediation): sent only when changed.
        ...(JSON.stringify(f.purityData) !== JSON.stringify(record!.purityData ?? null) ? { purityData: f.purityData } : {}),
        ...(JSON.stringify(f.quantityData) !== JSON.stringify(record!.quantityData ?? null) ? { quantityData: f.quantityData } : {}),
      },
    }, (json) =>
      json.revision
        ? "Saved into the pending revision. The published version stays public until you review, approve and publish the revision."
        : "Saved (draft). Nothing was published.");
  }

  async function uploadCorrection(file: File) {
    setBusy(true); setErr(null); setMsg(null);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch(`/api/executive/certificates/${id}`, { method: "POST", body });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(json.error ?? "Couldn't upload the corrected PDF."); return; }
    setMsg(json.record.pendingRevision ? "Corrected PDF saved as a pending correction. The published version stays public until you publish it." : "Corrected PDF attached to this draft. Review it again.");
    await load();
    await onChanged();
  }

  async function openPreview() {
    setErr(null);
    const res = await fetch(`/api/executive/certificates/${id}/preview`, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(json.error ?? "Couldn't build the preview."); return; }
    if (!json.groups.length) { setErr("Enter the lot number, product and strength to preview."); return; }
    setPreview(json);
  }

  const input = (k: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input value={String(form[k] ?? "")} disabled={locked} onChange={(e) => set(k, e.target.value as never)} className="input-field mt-1" aria-label={label} {...props} />
    </label>
  );
  const found = record.extraction?.found ?? {};
  const source = (key: string) => found[key] ? <span className="mt-1 block text-[10px] text-white/35" data-source={key}>PDF: &ldquo;{found[key].source}&rdquo;</span> : null;
  const savedUrl = record.verificationUrl;
  const urlUnsaved = form.verificationUrl !== (savedUrl ?? "");
  const rev = record.pendingRevision;
  const revUrl = rev ? ((rev.patch.verificationUrl as string | undefined) ?? savedUrl) : null;
  const discrepancies = (rev ? (rev.patch.extraction as CoaRecord["extraction"] | undefined)?.discrepancies : undefined) ?? record.extraction?.discrepancies ?? [];

  return (
    <div className="command-panel p-6" data-editor={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">
          Certificate — {record.compoundName ?? "product not set"} {record.strengthLabel ?? ""} · lot {record.lotNumber ?? "—"} {record.entryKind && <span>· {ENTRY_KIND_LABELS[record.entryKind]}</span>} {record.isTest && <span className="text-[var(--x-warning)]">· TEST DATA</span>}
          {record.isPublished && <span className="text-[var(--x-gold)]"> · PUBLISHED</span>}
          {record.corrected && <span> · corrected laboratory report</span>}
          {record.deletedAt && <span className="text-[var(--x-negative)]"> · DELETED</span>}
        </p>
        <div className="flex gap-2">
          {record.fileId && <a href={`/api/executive/certificates/${id}/pdf`} target="_blank" rel="noopener" className={BUTTON}>Open PDF</a>}
          <button type="button" onClick={onClose} className={BUTTON}>Close</button>
        </div>
      </div>
      {record.file && <p className="mt-1 text-[11px] text-white/40">{record.file.fileName} · {(record.file.sizeBytes / 1024).toFixed(0)} KB · {record.file.pageCount ?? "?"} page(s) · SHA-256 {record.file.sha256.slice(0, 16)}…</p>}
      {record.approvalStatus === "rejected" && <p className="mt-3 text-xs text-[var(--x-negative)]">Rejected: {record.rejectionReason}. This record is closed.</p>}
      {record.deletedAt && <p className="mt-3 text-xs text-[var(--x-negative)]">Deleted {when(record.deletedAt)} by {record.deletedBy}. Restore it from the list to edit or publish it again.</p>}

      {msg && <p role="status" className="mt-4 border border-[var(--x-positive)]/40 p-3 text-xs text-[var(--x-positive)]">{msg}</p>}
      {err && <p role="alert" className="mt-4 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">{err}</p>}
      {dirty && <p className="mt-3 text-[11px] text-[var(--x-warning)]">Unsaved changes.</p>}

      {record.openAlerts.map((a) => (
        <div key={a.id} className="mt-4 border border-[var(--x-negative)]/60 p-4 text-xs" data-record-alert={a.id}>
          <p className="font-semibold uppercase tracking-[0.14em] text-[var(--x-negative)]">{alertTitle(a)}</p>
          <p className="mt-1 text-white/70">{alertText(a)}</p>
          <p className="mt-1 text-white/50">Raised {when(a.createdAt)}{(a.details as { stage?: string } | null)?.stage ? ` at ${(a.details as { stage: string }).stage.replace(/_/g, " ")}` : ""}. The finding stays as reported; acknowledging records your review only.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input value={alertNotes[a.id] ?? ""} onChange={(e) => setAlertNotes({ ...alertNotes, [a.id]: e.target.value })} placeholder="Your review of the finding" className="input-field max-w-md" aria-label="Quality alert acknowledgment" />
            <button type="button" disabled={busy || (alertNotes[a.id] ?? "").trim().length < 3} onClick={() => send({ action: "acknowledge_alert", reason: alertNotes[a.id], payload: { alertId: a.id } }, "Laboratory quality alert acknowledged. The finding is unchanged.")} className={BUTTON} data-acknowledge-alert>Acknowledge alert</button>
          </div>
        </div>
      ))}

      {rev && (
        <div className="mt-4 border border-[var(--x-warning)]/50 p-4 text-xs" data-pending-revision>
          <p className="font-semibold uppercase tracking-[0.14em] text-[var(--x-warning)]">Pending {rev.kind === "correction" ? "corrected laboratory report" : "revision"} — not public yet</p>
          <p className="mt-1 text-white/60">The published version (PDF, report number, link, dates and findings) stays public until you publish this. Saved {when(rev.createdAt)} by {rev.createdBy}.</p>
          <ul className="mt-2 space-y-0.5 text-white/70">
            {Object.entries(rev.patch).filter(([k]) => FIELD_LABELS[k]).map(([k, v]) => (
              <li key={k}>{FIELD_LABELS[k]}: <span className="text-white/40">{k === "testResults" ? `${((record as Record<string, unknown>)[k] as unknown[] | null)?.length ?? 0} finding(s)` : JSON.stringify((record as Record<string, unknown>)[k] ?? null)}</span> → {k === "testResults" ? `${(v as unknown[] | null)?.length ?? 0} finding(s)` : JSON.stringify(v)}</li>
            ))}
            {rev.fileId && <li>New PDF: <a href={`/api/executive/certificates/${id}/pdf?revision=1`} target="_blank" rel="noopener" className="underline underline-offset-2">open corrected PDF</a> (replaces the published PDF on publication)</li>}
          </ul>
          <p className={`mt-2 ${rev.reviewStatus === "reviewed" ? "text-[var(--x-positive)]" : "text-[var(--x-warning)]"}`}>{rev.reviewStatus === "reviewed" ? "Revision reviewed." : "Revision not reviewed yet."} {rev.linkConfirmed ? "Its laboratory link is confirmed for its PDF, report and laboratory." : "Its laboratory link must be confirmed for its PDF, report and laboratory."}</p>
          <p className={`mt-1 ${rev.approvedAt ? "text-[var(--x-positive)]" : "text-[var(--x-warning)]"}`} data-revision-approval>
            {rev.approvedAt
              ? `${rev.kind === "correction" ? "Corrected report" : "Revision"} approved by ${rev.approvedBy} on ${when(rev.approvedAt)}.`
              : `${rev.kind === "correction" ? "Corrected report" : "Revision"} not approved yet: approve it after review, link confirmation and findings, then publish it. Any later change withdraws the approval.`}
          </p>
          <div className="mt-3"><IssueList issues={rev.issues} acknowledged={record.warningsAcknowledged} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy || rev.reviewStatus === "reviewed" || dirty} onClick={() => send({ action: "review_revision" }, "Revision marked reviewed.")} className={BUTTON}>Mark revision reviewed</button>
            <a href={revUrl ?? undefined} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!revUrl) { e.preventDefault(); return; } setOpenedRevUrl(revUrl); }} className={`${BUTTON} ${!revUrl ? "pointer-events-none opacity-30" : ""}`} data-open-revision-link>Open laboratory link</a>
            <button type="button" disabled={busy || !revUrl || openedRevUrl !== revUrl || rev.linkConfirmed} title={openedRevUrl !== revUrl ? "Open the link first" : ""} onClick={() => send({ action: "confirm_revision_link", url: openedRevUrl }, "Laboratory link confirmed for the corrected report.")} className={BUTTON} data-confirm-revision-link>Confirm laboratory link</button>
            <button type="button" disabled={busy || dirty || !rev.canApprove} onClick={() => send({ action: "approve_revision" }, rev.kind === "correction" ? "Corrected report approved. It is not public until you publish it." : "Revision approved. It is not public until you publish it.")} className={BUTTON} data-approve-revision>{rev.kind === "correction" ? "Approve corrected report" : "Approve revision"}</button>
            <button type="button" disabled={busy || !rev.canPublish} onClick={() => send({ action: "publish_revision" }, rev.kind === "correction" ? "Corrected report published. The previous version and its PDF are no longer public; they are kept privately." : "Revision published.")} className={PRIMARY} data-publish-revision>Publish {rev.kind === "correction" ? "correction" : "revision"}</button>
            <button type="button" disabled={busy} onClick={() => send({ action: "discard_revision" }, "Revision discarded.")} className={BUTTON}>Discard</button>
          </div>
        </div>
      )}

      <IdentityResolver issues={[...record.issues, ...(rev?.issues ?? [])]} busy={busy} onResolve={(code, resolution, note, correctedValue) => send({ action: "resolve_identity", reason: note, payload: { code, resolution, ...(correctedValue ? { correctedValue } : {}) } }, "Identity finding resolved (recorded in the audit trail).")} />

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block">
          <span className={LABEL}>VeriCert lot number</span>
          <input value={form.lotNumber} disabled={locked || record.entryKind === "retest"} onChange={(e) => set("lotNumber", e.target.value)} className="input-field mt-1 font-mono" aria-label="VeriCert lot number" />
          {source("lotNumber")}
          {record.entryKind === "retest" && <span className="mt-1 block text-[10px] text-white/35">A retest keeps its lot.</span>}
        </label>
        <label className="block">
          <span className={LABEL}>Product</span>
          <select value={form.productSlug} disabled={locked} onChange={(e) => { set("productSlug", e.target.value); set("strengthId", ""); }} className="input-field mt-1" aria-label="Product">
            <option value="">— choose —</option>
            {overview.products.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
          {source("compoundName")}
        </label>
        <label className="block">
          <span className={LABEL}>Strength</span>
          <select value={form.strengthId} disabled={locked || !product} onChange={(e) => set("strengthId", e.target.value)} className="input-field mt-1" aria-label="Strength">
            <option value="">— choose —</option>
            {product?.strengths.map((s) => <option key={s.id} value={s.id}>{s.label}{s.active ? "" : " (inactive)"}</option>)}
            {form.strengthId && product && !product.strengths.some((s) => s.id === form.strengthId) && <option value={form.strengthId}>(not a strength of this product)</option>}
          </select>
          {source("strength")}
        </label>
        <label className="block">
          <span className={LABEL}>Laboratory</span>
          <select value={form.laboratoryId} disabled={locked} onChange={(e) => set("laboratoryId", e.target.value)} className="input-field mt-1" aria-label="Laboratory">
            <option value="">— choose —</option>
            {overview.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          {source("laboratoryName")}
        </label>
        <div>{input("labReportId", "Laboratory report number")}{source("labReportId")}</div>
        <div>{input("appearance", "Appearance")}{source("appearance")}</div>
        <div>{input("testedOn", "Date tested", { type: "date" })}{source("testedOn")}</div>
        <div>{input("issuedOn", "Date issued", { type: "date" })}{source("issuedOn")}</div>
        <div />
        {singleMode(form.purityData) ? (
          <>
            <div>
              <label className="block">
                <span className={LABEL}>Purity result (as printed)</span>
                <input value={form.purityResult} disabled={locked} onChange={(e) => setForm((f) => (f ? { ...f, purityResult: e.target.value, purityData: withSingle(f.purityData, "purity", e.target.value) } : f))} className="input-field mt-1" aria-label="Purity result (as printed)" />
              </label>
              {source("purityResult")}
            </div>
            <div>{input("purityPercent", "Purity figure (%) — only if the printed result isn't a single number", { inputMode: "decimal" })}</div>
            <div />
          </>
        ) : <div className="sm:col-span-3 text-[11px] text-white/50" data-purity-summary>Purity (as printed): {record.purityResult ?? "—"} — {form.purityData!.measurements.length} results; edit them below.</div>}
        {singleMode(form.quantityData) ? (
          <>
            <div>
              <label className="block">
                <span className={LABEL}>Measured quantity (as printed — never the label claim)</span>
                <input value={form.quantityResult} disabled={locked} onChange={(e) => setForm((f) => (f ? { ...f, quantityResult: e.target.value, quantityData: withSingle(f.quantityData, "quantity", e.target.value) } : f))} className="input-field mt-1" aria-label="Measured quantity (as printed — never the label claim)" />
              </label>
              {source("quantityResult")}
            </div>
            <div>{input("quantityMg", "Quantity figure (mg) — only if the printed result isn't a single number", { inputMode: "decimal" })}</div>
            <div />
          </>
        ) : <div className="sm:col-span-3 text-[11px] text-white/50" data-quantity-summary>Measured quantity (as printed): {record.quantityResult ?? "—"} — {form.quantityData!.measurements.length} results; edit them below.</div>}
        <div className="sm:col-span-2" data-lab-link>
          {input("verificationUrl", "Laboratory verification link (exact certificate record)", { type: "url", placeholder: "https://…" })}
          {source("verificationUrl")}
          {record.verificationDisabledAt && <p className="mt-1 text-[11px] text-[var(--x-negative)]">Disabled for security {when(record.verificationDisabledAt)} by {record.verificationDisabledBy}: {record.verificationDisabledReason}</p>}
          <p className={`mt-1 text-[11px] ${record.linkConfirmed ? "text-[var(--x-positive)]" : "text-[var(--x-warning)]"}`} data-link-confirmation>
            {record.linkConfirmed
              ? `Confirmed by ${record.linkConfirmedBy} on ${when(record.linkConfirmedAt)} — shows report ${record.linkConfirmedReportId}, for this PDF and laboratory (${record.laboratoryName ?? "—"}).`
              : record.linkConfirmedAt
                ? "The PDF, the link, the report number or the laboratory changed since it was confirmed — open it and confirm again."
                : "Not confirmed yet: open the link, compare it with the PDF, then confirm."}
          </p>
          {urlUnsaved && <p className="mt-1 text-[11px] text-[var(--x-warning)]">Save the new link before opening and confirming it.</p>}
        </div>
        <div className="flex flex-col items-start justify-end gap-2">
          <a
            href={savedUrl && !urlUnsaved ? savedUrl : undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!savedUrl || urlUnsaved}
            onClick={(e) => { if (!savedUrl || urlUnsaved) { e.preventDefault(); return; } setOpenedUrl(savedUrl); }}
            className={`${BUTTON} ${!savedUrl || urlUnsaved ? "pointer-events-none opacity-30" : ""}`}
            data-open-lab-link
          >
            Open laboratory link
          </a>
          <button
            type="button"
            disabled={busy || locked || !savedUrl || urlUnsaved || openedUrl !== savedUrl || record.linkConfirmed || Boolean(record.verificationDisabledAt)}
            title={openedUrl !== savedUrl ? "Open the link first" : ""}
            onClick={() => send({ action: "confirm_link", url: openedUrl }, "Laboratory link confirmed for this report and this PDF.")}
            className={BUTTON}
            data-confirm-lab-link
          >
            Confirm laboratory link
          </button>
        </div>
      </div>

      {/* Purity, measured quantity (every component / sample) and laboratory findings — Remediation */}
      <MeasurementsEditor kind="purity" data={form.purityData} locked={locked} legacyText={record.purityData ? null : record.purityResult} onChange={(d) => setForm((f) => (f ? { ...f, purityData: d as PurityData, ...(singleMode(d) ? { purityResult: d.measurements[0]?.printed ?? "" } : {}) } : f))} />
      <MeasurementsEditor kind="quantity" data={form.quantityData} locked={locked} legacyText={record.quantityData ? null : record.quantityResult} onChange={(d) => setForm((f) => (f ? { ...f, quantityData: d as QuantityData, ...(singleMode(d) ? { quantityResult: d.measurements[0]?.printed ?? "" } : {}) } : f))} />
      <FindingsEditor tests={form.testResults} library={overview.library ?? []} locked={locked} onChange={(t) => set("testResults", t)} />

      <LotDetails
        key={`${record.lot?.id ?? "none"}-${record.lot?.metadataUpdatedAt ?? ""}-${record.lot?.effectiveSetAt ?? ""}`}
        lot={record.lot}
        cap={record.cap}
        crimp={record.crimp}
        historical={record.entryKind === "historical_lot"}
        disabled={locked}
        busy={busy}
        onSave={(action, payload, why) => send({ action, payload, reason: why }, action === "set_lot_colors" ? "Lot colors saved." : "Effective date saved.")}
      />

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" disabled={busy || locked} onClick={save} className={PRIMARY}>{busy ? "Working…" : "Save draft"}</button>
        <button type="button" disabled={busy || locked || record.approvalStatus !== "pending" || record.reviewStatus === "reviewed" || dirty} onClick={() => send({ action: "mark_reviewed" }, "Marked reviewed.")} className={PRIMARY}>Mark reviewed</button>
        <button type="button" disabled={busy || !record.canApprove || dirty} onClick={() => send({ action: "approve" }, "Approved — publication is authorized. Approval doesn't mean every finding passed.")} className={PRIMARY} title="Authorizes publication; it is not a statement that every laboratory finding passed">Approve</button>
        {!record.isPublished && (
          <button type="button" disabled={busy || !record.canPublish || dirty} onClick={() => send({ action: "publish" }, "Published.")} className={PRIMARY} title={record.isTest ? "Test records are never published" : ""} data-publish>Publish</button>
        )}
        <button type="button" disabled={busy || Boolean(record.deletedAt)} onClick={openPreview} className={PRIMARY} data-preview>Preview</button>
        <button type="button" disabled={busy || locked || !record.fileId || dirty} onClick={() => send({ action: "reextract" }, "Re-extracted. Fields you set by hand were kept; any different reading is listed below.")} className={PRIMARY} data-reextract>Re-extract PDF</button>
        <button type="button" disabled={busy || locked || !record.fileId} onClick={() => correctionInput.current?.click()} className={PRIMARY}>Replace with corrected PDF</button>
        <input ref={correctionInput} type="file" accept="application/pdf" className="hidden" aria-label="Corrected certificate PDF" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCorrection(f); e.target.value = ""; }} />
        {!record.deletedAt && <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={DANGER}>Delete COA</button>}
      </div>
      {record.isPublished && (
        <div className="mt-3 flex flex-wrap items-center gap-2" data-withdraw>
          <input value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} placeholder="Reason for withdrawing (required)" className="input-field max-w-md" aria-label="Withdrawal reason" />
          <button type="button" disabled={busy || withdrawReason.trim().length < 3} onClick={() => send({ action: "unpublish", reason: withdrawReason }, "Withdrawn — removed from the public search, lot page and PDF link. The document and its history are kept privately.")} className={BUTTON}>Withdraw (unpublish)</button>
          <span className="text-[11px] text-white/40">Unfavourable laboratory findings are not, by themselves, a reason to withdraw genuine documentation.</span>
        </div>
      )}
      {confirmDelete && (
        <DeleteConfirm
          r={record}
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async (why) => {
            setBusy(true);
            const res = await fetch(`/api/executive/certificates/${id}?reason=${encodeURIComponent(why)}`, { method: "DELETE" });
            const json = await res.json().catch(() => ({}));
            setBusy(false); setConfirmDelete(false);
            if (!res.ok) { setErr(json.error ?? "Couldn't delete."); return; }
            setMsg("Deleted. It can be restored from the list (Show deleted).");
            await load(); await onChanged();
          }}
        />
      )}
      {!locked && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for rejection" className="input-field max-w-md" aria-label="Rejection reason" />
          <button type="button" disabled={busy || reason.trim().length < 3} onClick={() => send({ action: "reject", reason }, "Rejected.")} className={BUTTON}>Reject</button>
        </div>
      )}

      {/* Validation */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <p className={LABEL}>VeriCert acceptance criteria (advisory — not the laboratory&apos;s own status)</p>
          {record.checks.length === 0 ? <p className="mt-2 text-xs text-white/50">No criteria apply to this product, or no product is set.</p> : (
            <ul className="mt-2 space-y-1 text-xs">
              {record.checks.map((c, n) => (
                <li key={`${c.key}-${n}`} data-check={c.key} data-check-status={c.status} className={c.status === "passed" ? "text-[var(--x-positive)]" : c.status === "failed" ? "text-[var(--x-negative)]" : "text-[var(--x-warning)]"}>
                  {TEST_STATUS_LABELS[c.status]} — {c.label}: {c.detail}
                </li>
              ))}
            </ul>
          )}
          <p className={`${LABEL} mt-5`}>Findings</p>
          <div className="mt-2"><IssueList issues={record.issues} acknowledged={record.warningsAcknowledged} /></div>
          {[...record.unacknowledged, ...(rev?.unacknowledged ?? [])].length > 0 && !locked && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input value={ackNote} onChange={(e) => setAckNote(e.target.value)} placeholder="Note (optional)" className="input-field max-w-xs" aria-label="Acknowledgment note" />
              <button type="button" disabled={busy || dirty} onClick={() => send({ action: "acknowledge_warnings", reason: ackNote }, "Findings acknowledged. The results themselves are unchanged.")} className={BUTTON} data-acknowledge-warnings>Acknowledge findings</button>
            </div>
          )}
          {record.warningsAcknowledgedAt && <p className="mt-2 text-[11px] text-white/40">Last acknowledged by {record.warningsAcknowledgedBy} on {when(record.warningsAcknowledgedAt)}.</p>}
        </div>
        <div>
          <p className={LABEL}>Extraction ({record.extraction?.method ?? "none"}{record.extraction?.model ? `, ${record.extraction.model}` : ""})</p>
          {record.extraction ? (
            <div className="mt-2 space-y-2 text-xs text-white/60" data-extraction>
              <p>Found in the PDF: {Object.keys(record.extraction.found).map((k) => `${k}${record.extraction!.pages?.[k] ? ` (p. ${record.extraction!.pages[k]})` : ""}`).join(", ") || "nothing"}.{record.extraction.pageCount ? ` ${record.extraction.pageCount} page(s) read.` : ""}</p>
              {/* Only what is STILL empty — a value entered since extraction is no longer "not located". */}
              {(() => {
                const still = record.issues.find((i) => i.code === "extraction_missing");
                return still ? <p data-not-located>{still.message}</p> : null;
              })()}
              {(record.extraction.dateCandidates ?? []).length > 0 && (
                <p data-date-candidates>Dates printed: {record.extraction.dateCandidates!.map((d) => `${d.label} “${d.printed}”${d.page ? ` (p. ${d.page})` : ""} → ${d.date ?? "not read (day/month order unknown)"}${d.note ? ` — ${d.note}` : ""}`).join("; ")}.</p>
              )}
              {record.extraction.rejected.map((r, n) => <p key={n} className="text-[var(--x-warning)]">Discarded {r.field} &ldquo;{r.value}&rdquo;: {r.reason}.</p>)}
              {(record.extraction.unrecognized ?? []).map((u, n) => <p key={`u${n}`} className="text-[var(--x-warning)]" data-unrecognized>Results-table row not in the testing library (not recorded): &ldquo;{u.name}&rdquo; {u.result ? `— ${u.result}` : ""}{u.page ? ` (p. ${u.page})` : ""}. Add it as a finding, or add the name in Settings → Testing library.</p>)}
              {(record.extraction.skippedRemoved ?? []).length > 0 && <p data-skipped-removed>Not re-added (removed by hand earlier): {record.extraction.skippedRemoved!.join(", ")}.</p>}
              {record.extraction.notes.filter((n) => !/not on the certificate/.test(n)).map((note, n) => <p key={n}>{note}</p>)}
              {record.manualFields.length > 0 && <p className="text-white/45">Set by hand (extraction never overwrites): {record.manualFields.join(", ")}.</p>}
            </div>
          ) : <p className="mt-2 text-xs text-white/50">No extraction.</p>}
          {discrepancies.length > 0 && !locked && (
            <div className="mt-3 border border-[var(--x-warning)]/40 p-3 text-xs" data-discrepancies>
              <p className="text-[var(--x-warning)]">The PDF reads differently from values set by hand. Nothing was replaced; choose any extracted value to accept.</p>
              {discrepancies.map((d) => (
                <label key={d.field} className="mt-2 flex items-start gap-2 text-white/70">
                  <input type="checkbox" checked={accept.includes(d.field)} onChange={(e) => setAccept(e.target.checked ? [...accept, d.field] : accept.filter((x) => x !== d.field))} className="mt-0.5 h-4 w-4" aria-label={`Accept extracted ${d.field}`} />
                  <span>{d.label ?? FIELD_LABELS[d.field] ?? d.field}: “{d.current ?? "—"}” → <span className="text-white">“{d.extracted}”</span><span className="block text-[10px] text-white/40">PDF{d.page ? ` p. ${d.page}` : ""}: “{d.source}”</span></span>
                </label>
              ))}
              <button type="button" disabled={busy || !accept.length || dirty} onClick={async () => { if (await send({ action: "accept_extracted", payload: { fields: accept } }, "Extracted values accepted.")) setAccept([]); }} className={`${BUTTON} mt-2`}>Accept selected extracted values</button>
            </div>
          )}
          <p className={`${LABEL} mt-5`}>Audit trail</p>
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-[11px] text-white/50" data-audit>
            {auditLog.map((a) => <li key={a.id}>{when(a.at)} · {a.actor} · {a.action.replace(/_/g, " ")}</li>)}
          </ul>
        </div>
      </div>

      {preview && <CertificatePreviewDialog preview={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

// --- Laboratories and criteria -------------------------------------------------------------------------------------------

const EMPTY_LAB = { id: "", name: "", hosts: "", note: "", dateOrder: "" as "" | "MDY" | "DMY" };
type Affected = { published: { id: string; lotNumber: string | null; labReportId: string | null; url: string | null }[]; unpublished: { id: string; lotNumber: string | null; labReportId: string | null; url: string | null }[] };

function Settings({ overview, onChanged }: { overview: Overview; onChanged: () => Promise<void> }) {
  const [lab, setLab] = useState(EMPTY_LAB);
  // Owner policy (Remediation): measured quantity has a minimum only — the maximum is shown only where a value from
  // before the policy is still stored, to keep or remove.
  const critOf = (slug: string) => {
    const c = overview.criteria.find((x) => x.productSlug === slug);
    return c
      ? { productSlug: slug, applies: c.applies, minPurity: c.minPurityPercent?.toString() ?? "", qMin: c.quantityMinPercent?.toString() ?? "", qMax: c.quantityMaxPercent?.toString() ?? "", tests: c.requiredTests.join(", ") }
      : { productSlug: slug, applies: true, minPurity: "99.0", qMin: "100", qMax: "", tests: "" };
  };
  const [crit, setCrit] = useState(() => critOf("*"));
  const storedMax = overview.criteria.find((x) => x.productSlug === crit.productSlug)?.quantityMaxPercent ?? null;
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [affected, setAffected] = useState<Affected | null>(null);
  const [securityReason, setSecurityReason] = useState("");
  const [library, setLibrary] = useState<{ definitions: TestDefinition[]; customAliases: { aliasKey: string; alias: string; definitionId: string; createdBy: string; createdAt: string }[] } | null>(null);
  const loadLibrary = useCallback(async () => {
    const res = await fetch("/api/executive/certificates/settings", { cache: "no-store" });
    if (res.ok) setLibrary(await res.json());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch (same pattern as the panel's load)
    loadLibrary();
  }, [loadLibrary]);

  async function post(body: object, ok: string): Promise<boolean> {
    setMsg(null); setErr(null);
    const res = await fetch("/api/executive/certificates/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(json.error ?? "Couldn't save."); if (json.affected) setAffected(json.affected); return false; }
    setMsg(json.disabled ? `${ok} ${json.disabled} laboratory link(s) disabled for security; their PDFs remain available.` : ok);
    setAffected(null); setSecurityReason("");
    await onChanged();
    await loadLibrary();
    return true;
  }
  async function del(query: string, ok: string) {
    setMsg(null); setErr(null);
    if (!window.confirm("Remove it?")) return;
    const res = await fetch(`/api/executive/certificates/settings?${query}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(json.error ?? "Couldn't remove."); return; }
    setMsg(ok);
    await onChanged();
    await loadLibrary();
  }
  function loadCriteria(slug: string) {
    setCrit(critOf(slug));
  }
  const labBody = (extra: object = {}) => ({ kind: "lab", id: lab.id || undefined, name: lab.name, verificationHosts: lab.hosts.split(","), accreditationNote: lab.note, dateOrder: lab.dateOrder || null, ...extra });

  return (
    <div className="command-panel p-6">
      <p className="text-xs uppercase tracking-[0.2em] text-white/40">Laboratories &amp; acceptance criteria</p>
      {msg && <p role="status" className="mt-3 text-xs text-[var(--x-positive)]">{msg}</p>}
      {err && <p role="alert" className="mt-3 text-xs text-red-300">{err}</p>}
      <div className="mt-4 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div>
          <p className={LABEL}>Laboratories</p>
          <ul className="mt-2 space-y-2 text-sm">
            {overview.labs.length === 0 && <li className="text-xs text-white/40">None yet.</li>}
            {overview.labs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/5 pb-2">
                <span className="text-white">{l.name}<span className="block text-[11px] text-white/45">Verification hosts: {l.verificationHosts.join(", ") || "none"}{l.accreditationNote ? ` · ${l.accreditationNote}` : ""} · dates: {l.dateOrder === "MDY" ? "month first" : l.dateOrder === "DMY" ? "day first" : "order not set"}</span></span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => { setAffected(null); setLab({ id: l.id, name: l.name, hosts: l.verificationHosts.join(", "), note: l.accreditationNote ?? "", dateOrder: l.dateOrder ?? "" }); }} className={BUTTON}>Edit</button>
                  <button type="button" onClick={() => del(`lab=${l.id}`, "Laboratory removed.")} className={BUTTON}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-1 gap-2">
            <input value={lab.name} onChange={(e) => setLab({ ...lab, name: e.target.value })} placeholder="Laboratory name" className="input-field" aria-label="Laboratory name" />
            <input value={lab.hosts} onChange={(e) => setLab({ ...lab, hosts: e.target.value })} placeholder="Verification hosts, comma separated (e.g. verify.examplelab.com)" className="input-field" aria-label="Verification hosts" />
            <input value={lab.note} onChange={(e) => setLab({ ...lab, note: e.target.value })} placeholder="Accreditation and its scope, as the laboratory states it (optional)" className="input-field" aria-label="Accreditation note" />
            <select value={lab.dateOrder} onChange={(e) => setLab({ ...lab, dateOrder: e.target.value as "" | "MDY" | "DMY" })} className="input-field" aria-label="Laboratory date order">
              <option value="">Numeric dates: order not set (a date like 4/11/2026 is left for you to enter)</option>
              <option value="MDY">Numeric dates are month first (9/25/2026)</option>
              <option value="DMY">Numeric dates are day first (25/9/2026)</option>
            </select>
            <div className="flex gap-2">
              <button type="button" onClick={async () => { if (await post(labBody(), "Laboratory saved.")) setLab(EMPTY_LAB); }} className={BUTTON}>{lab.id ? "Save laboratory" : "Add laboratory"}</button>
              {lab.id && <button type="button" onClick={() => { setAffected(null); setLab(EMPTY_LAB); }} className={BUTTON}>Cancel</button>}
            </div>
            {affected && (
              <div className="border border-[var(--x-negative)]/50 p-3 text-xs text-white/75" data-host-protection>
                <p className="font-semibold text-[var(--x-negative)]">This change would remove a host that published certificates link to:</p>
                <ul className="mt-1 space-y-0.5">{affected.published.map((r) => <li key={r.id} className="font-mono text-[11px]">lot {r.lotNumber ?? "—"} · report {r.labReportId ?? "—"} · {r.url}</li>)}</ul>
                {affected.unpublished.length > 0 && <p className="mt-1 text-white/50">Also {affected.unpublished.length} unpublished record(s).</p>}
                <p className="mt-2 text-white/60">Keep the host to leave these links working. Only if the domain has become unsafe, withdraw it as a security response: the links are disabled and shown as unavailable; the original PDFs stay available.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input value={securityReason} onChange={(e) => setSecurityReason(e.target.value)} placeholder="Security reason (required)" className="input-field max-w-sm" aria-label="Security reason" />
                  <button type="button" disabled={securityReason.trim().length < 3} onClick={async () => { if (await post(labBody({ securityReason }), "Laboratory saved.")) setLab(EMPTY_LAB); }} className={DANGER}>Withdraw domain for security</button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div>
          <p className={LABEL}>Acceptance criteria</p>
          <ul className="mt-2 space-y-1 text-xs text-white/60">
            {overview.criteria.map((c) => (
              <li key={c.productSlug}>
                <button type="button" onClick={() => loadCriteria(c.productSlug)} className="underline underline-offset-2 hover:text-white">
                  {c.productSlug === "*" ? "Default" : overview.products.find((p) => p.slug === c.productSlug)?.name ?? c.productSlug}
                </button>
                {": "}
                {c.applies ? `purity ≥ ${c.minPurityPercent ?? "—"}%, measured quantity ≥ ${c.quantityMinPercent ?? "—"}% of label (no maximum)${c.quantityMaxPercent !== null ? ` · legacy maximum ${c.quantityMaxPercent}% kept for owner review (flags, never fails)` : ""}${c.requiredTests.length ? `, requires ${c.requiredTests.join(", ")}` : ""}` : "not applicable"}
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <select value={crit.productSlug} onChange={(e) => loadCriteria(e.target.value)} className="input-field col-span-2" aria-label="Criteria product">
              <option value="*">Default (all products without their own)</option>
              {overview.products.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
            </select>
            <label className="input-field col-span-2 flex items-center gap-3">
              <input type="checkbox" checked={crit.applies} onChange={(e) => setCrit({ ...crit, applies: e.target.checked })} className="h-4 w-4" aria-label="Criteria apply" />
              <span className="text-sm text-white/70">Peptide criteria apply to this product</span>
            </label>
            <input value={crit.minPurity} onChange={(e) => setCrit({ ...crit, minPurity: e.target.value })} placeholder="Min purity %" className="input-field" aria-label="Minimum purity" />
            <span />
            <input value={crit.qMin} onChange={(e) => setCrit({ ...crit, qMin: e.target.value })} placeholder="Quantity min % of label" className="input-field" aria-label="Quantity minimum" />
            {storedMax !== null ? (
              <label className="input-field flex items-center gap-2 text-[11px] text-white/60" data-legacy-max>
                <input type="checkbox" checked={crit.qMax !== ""} onChange={(e) => setCrit({ ...crit, qMax: e.target.checked ? String(storedMax) : "" })} className="h-4 w-4" aria-label="Keep legacy quantity maximum" />
                Keep legacy maximum {storedMax}% (flags for review only)
              </label>
            ) : <span className="self-center text-[11px] text-white/40">No maximum (owner policy)</span>}
            <input value={crit.tests} onChange={(e) => setCrit({ ...crit, tests: e.target.value })} placeholder="Required tests (testing-library ids, e.g. sterility, endotoxins, heavy_metals)" className="input-field col-span-2" aria-label="Required tests" />
            <div className="col-span-2 flex gap-2">
              <button type="button" onClick={() => post({ kind: "criteria", productSlug: crit.productSlug, applies: crit.applies, minPurityPercent: crit.minPurity, quantityMinPercent: crit.qMin, quantityMaxPercent: crit.qMax, requiredTests: crit.tests.split(",") }, "Criteria saved.")} className={BUTTON}>Save criteria</button>
              {crit.productSlug !== "*" && overview.criteria.some((c) => c.productSlug === crit.productSlug) && (
                <button type="button" onClick={() => del(`criteria=${encodeURIComponent(crit.productSlug)}`, "Product criteria removed (the default applies).")} className={BUTTON}>Use default</button>
              )}
            </div>
          </div>
        </div>
      </div>
      <TestLibrarySettings library={library} onPost={post} onDelete={del} />
    </div>
  );
}
