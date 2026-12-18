"use client";

import { useEffect, useRef, useState } from "react";
import { CertificateResults } from "@/components/verify/CertificateResults";
import type { RecordPreview } from "@/lib/coa/contract";
import type { PublicLot, PublicReport } from "@/lib/coa/types";
import type { ReportFindings } from "@/lib/coa/report-view";
import { TEST_STATUS_LABELS } from "@/lib/coa/types";
import { Swatch } from "./CertificateLotDetails";

// PROTECTED PREVIEW (Executive Office only). Shows a certificate as it would read once published — in the real published
// chronology of its strength — in the two forms the customer-facing experiences will use:
//   1. Verify Before You Buy / Every Lot Certified: the existing public results component, as deployed, with the Phase 1
//      data (cap/crimp, corrected notation, warnings) shown in a marked provisional strip until Phase 2 designs them.
//   2. Product page data: the structured laboratory findings, history and lot identification the Phase 3 product page
//      will receive — a PROVISIONAL presentation, not the final design.
// Nothing here writes anything; the dialog reads the executive-only preview endpoint.

const LABEL = "text-[10px] uppercase tracking-[0.12em] text-muted";

// Remediation: every purity / quantity measurement with its component and sample, blend components with their labeled
// quantities, calculated per-sample totals (always labelled calculated), the shared assessment wording, and each
// finding's analytes and footnote. "Not reported" is only shown when nothing is recorded — never "not performed".
const measureLine = (m: { component: string | null; sample: string | null; result: string }) => [m.component, m.sample].filter(Boolean).join(", ") + ([m.component, m.sample].some(Boolean) ? ": " : "") + m.result;
function Findings({ f }: { f: ReportFindings }) {
  const acc = (s: string | null) => (s ? `VeriCert criteria: ${TEST_STATUS_LABELS[s as keyof typeof TEST_STATUS_LABELS] ?? s}` : null);
  const purity = f.purity.measurements?.length ? f.purity.measurements : null;
  const quantity = f.quantity.measurements?.length ? f.quantity.measurements : null;
  const rows: { name: string; result: string | null; lines?: string[]; detail: string[]; key: string }[] = [
    { key: "purity", name: f.purity.combinedBlend ? "Purity (combined, blend)" : "Purity", result: purity ? null : f.purity.result, lines: purity?.map(measureLine), detail: [acc(f.purity.acceptance), f.purity.detail].filter(Boolean) as string[] },
    {
      key: "quantity", name: "Measured quantity", result: quantity ? null : f.quantity.result, lines: quantity?.map(measureLine),
      detail: [
        ...(f.quantity.components ?? []).map((c) => `${c.name}: labeled ${c.labeledMg !== null ? `${c.labeledMg} mg` : "not established"}`),
        ...(f.quantity.totals ?? []).map((t) => `Combined${t.sample ? ` (${t.sample})` : ""}: ${t.mg.toFixed(2)} mg — calculated, not printed by the laboratory`),
        f.quantity.reportedTotal ? `Laboratory-reported total: ${f.quantity.reportedTotal}` : null,
        acc(f.quantity.acceptance), f.quantity.detail,
      ].filter(Boolean) as string[],
    },
    ...(f.appearance ? [{ key: "appearance", name: "Appearance", result: f.appearance, detail: [] }] : []),
    ...f.tests.map((t, n) => ({
      key: `${t.key}-${n}`,
      name: t.name,
      result: t.result,
      lines: t.analytes?.length ? t.analytes.map((a) => `${a.name}: ${a.result ?? "—"}${a.unit && /\d/.test(a.result ?? "") ? ` ${a.unit}` : ""}${a.loq ? ` (LOQ ${a.loq}${a.unit ? ` ${a.unit}` : ""})` : ""}`) : undefined,
      detail: [
        t.method ? `Method: ${t.method}` : null,
        t.limit ? `Limit: ${t.limit}` : null,
        t.sample ? `Sample: ${t.sample}` : null,
        `Laboratory status: ${TEST_STATUS_LABELS[t.laboratoryStatus]}${t.reportedStatus ? ` (“${t.reportedStatus}”)` : ""}`,
        t.footnote ? `Footnote: ${t.footnote}` : null,
        acc(t.acceptance),
      ].filter(Boolean) as string[],
    })),
  ];
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2" data-preview-findings>
      {rows.map((r) => (
        <div key={r.key} className="border-t border-hairline pt-2" data-preview-finding={r.key}>
          <dt className={LABEL}>{r.name}</dt>
          {r.lines?.length ? r.lines.map((l) => <dd key={l} className="text-sm text-navy">{l}</dd>) : <dd className="text-sm text-navy">{r.result ?? <span className="text-muted">Not reported</span>}</dd>}
          {r.detail.map((d) => <dd key={d} className="text-[11px] text-muted">{d}</dd>)}
        </div>
      ))}
    </dl>
  );
}

function ReportBlock({ r, lot, mine }: { r: PublicReport & { findings?: ReportFindings }; lot: PublicLot; mine: boolean }) {
  return (
    <div className={`mt-3 border border-hairline p-3 ${mine ? "border-l-2 border-l-gold" : ""}`} data-preview-report={r.id}>
      <p className="text-sm text-navy">
        Report <span className="font-semibold tabular-nums">{r.labReportId ?? "—"}</span> · {r.laboratoryName ?? "—"} · tested {r.testedOn ?? "not stated"} · issued {r.issuedOn ?? "not stated"}
        {r.id === lot.defaultReportId && <span className="ml-2 text-[10px] uppercase tracking-[0.12em] text-gold-ink">Default report</span>}
        {r.corrected && <span className="ml-2 text-[10px] uppercase tracking-[0.12em] text-navy" data-preview-corrected>Corrected Laboratory Report</span>}
      </p>
      <p className="mt-1 text-[11px] text-muted">
        PDF: <a href={r.pdfUrl} target="_blank" rel="noopener" className="underline">open</a> · Independent record:{" "}
        {r.verificationUrl ? <a href={r.verificationUrl} target="_blank" rel="noopener noreferrer" className="underline">{r.verificationUrl}</a> : <span>unavailable</span>}
      </p>
      {r.findings && <Findings f={r.findings} />}
    </div>
  );
}

export function CertificatePreviewDialog({ preview, onClose }: { preview: RecordPreview; onClose: () => void }) {
  const [tab, setTab] = useState<"verify" | "pdp">("verify");
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const p = preview.placement;
  const g = preview.pdp;
  const lots = g ? [g.current, ...g.historical].filter((l): l is PublicLot => Boolean(l)) : [];
  const where = p.position === "current" ? "CURRENT certificate" : p.position === "historical" ? `historical lot #${p.index}` : p.position === "outside_window" ? "older than the 12-month browsing window (reachable by exact lot number)" : "not placed (lot or strength missing)";
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy/40 font-sans sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="coa-preview-title" className="flex max-h-[92dvh] w-full max-w-4xl flex-col border border-hairline bg-paper text-navy" data-certificate-preview>
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a3b33]">Private preview — not public{preview.isTest ? " · synthetic test record" : ""}</p>
            <h2 id="coa-preview-title" className="mt-1 text-base font-semibold">Placement: {where}</h2>
            <p className="mt-1 text-xs text-muted" data-preview-placement>
              {p.orderingAt ? `Ordered as of ${new Date(p.orderingAt).toLocaleString()}${p.historicalEntry ? " (effective date of a historical entry)" : ""}` : ""}
              {p.displacesCurrent ? ` · lot ${p.displacesCurrent} would become historical` : ""}
              {!preview.linkConfirmed ? " · laboratory link NOT confirmed for this PDF, report and laboratory" : ""}
              {preview.corrected ? " · corrected laboratory report" : ""}
            </p>
          </div>
          <button ref={closeBtn} type="button" onClick={onClose} className="min-h-11 shrink-0 px-2 text-xs uppercase tracking-[0.14em] text-muted hover:text-navy">Close</button>
        </div>
        <div className="flex gap-1 border-b border-hairline px-5 pt-3" role="tablist">
          {(["verify", "pdp"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`border-b-2 px-3 py-2 text-xs uppercase tracking-[0.12em] ${tab === t ? "border-gold-ink text-navy" : "border-transparent text-muted"}`} data-preview-tab={t}>
              {t === "verify" ? "Verify Before You Buy / Every Lot Certified" : "Product page data (provisional)"}
            </button>
          ))}
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-5">
          {tab === "verify" ? (
            preview.groups.length ? <CertificateResults groups={preview.groups} /> : <p className="text-sm text-muted">Enter the lot number, product and strength to preview.</p>
          ) : (
            <div data-preview-pdp>
              <p className="border border-[#8a3b33]/30 bg-[#8a3b33]/5 px-3 py-2 text-[11px] text-[#8a3b33]">Provisional structured data for the Phase 3 product page — not the final customer-facing design.</p>
              {!g && <p className="mt-3 text-sm text-muted">No certificate to show for this strength.</p>}
              {lots.map((lot, i) => (
                <section key={lot.lotNumber} className="mt-5" data-preview-lot={lot.lotNumber}>
                  <h3 className="text-sm font-semibold">
                    {i === 0 ? "Current lot" : "Historical lot"} {lot.lotNumber}
                    {lot.historicalEntry && <span className="ml-2 text-[10px] uppercase tracking-[0.12em] text-muted">historical entry</span>}
                  </h3>
                  <p className="mt-1 flex flex-wrap gap-x-6 text-xs text-muted">
                    <span>Cap: <Swatch color={lot.cap ?? null} /></span>
                    <span>Crimp: <Swatch color={lot.crimp ?? null} /></span>
                  </p>
                  {(lot.warnings ?? []).length > 0 && (
                    <ul className="mt-2 text-xs text-[#8a3b33]" data-preview-warnings>
                      {lot.warnings!.map((w, n) => <li key={n}>{w.kind === "laboratory_failure" ? "Laboratory-reported failed result" : "Outside VeriCert acceptance criteria"} — {w.test}</li>)}
                    </ul>
                  )}
                  {lot.reports.map((r) => <ReportBlock key={r.id} r={r as PublicReport & { findings?: ReportFindings }} lot={lot} mine={r.id === g?.previewRecordId} />)}
                </section>
              ))}
              {g?.olderLotsAvailable ? <p className="mt-4 text-xs text-muted">{g.olderLotsAvailable} older lot(s) outside the 12-month window — reachable by exact lot number.</p> : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
