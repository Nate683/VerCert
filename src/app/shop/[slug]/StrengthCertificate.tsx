"use client";

import Link from "next/link";
import { useState } from "react";
import { CertificateActions } from "@/components/verify/CertificateActions";
import { CertificateResultsDialog } from "@/components/verify/CertificateResults";
import type { StrengthCertificates } from "@/lib/coa/public";
import { formatPurity } from "@/lib/products/specs";
import { strengthKey } from "@/lib/products/strengths";
import { useStrength } from "./StrengthSelection";

// Certificate connectivity, Phase 2: the product page's certificate presence, for the SELECTED strength. Everything
// here reads the selected strength from the same StrengthProvider as the price and availability, so it changes in the
// same render when the strength changes.
//
// The data comes from lib/coa/public.ts strengthCertificates: published records only, matched on the strength's
// permanent id and the VeriCert lot number of the lot that would actually ship (FIFO). A strength with no published
// certificate has no entry, and then nothing at all is rendered — no panel, no message, no placeholder.

type Certificates = Record<string, StrengthCertificates>;

function formatDate(d: string | null): string | null {
  if (!d) return null;
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

// "99.1% Purity" beside the title: the laboratory's figure for the lot that would ship. Nothing otherwise.
export function CertifiedPurityBadge({ certificates }: { certificates: Certificates }) {
  const { selected } = useStrength();
  const purity = formatPurity(certificates[strengthKey(selected)]?.purityPercent);
  return purity ? <span className="purity-badge" data-certified-purity>{purity} Purity</span> : null;
}

// The "Purity" row of the specifications, from the same certified figure. Nothing otherwise.
export function CertifiedPuritySpec({ certificates }: { certificates: Certificates }) {
  const { selected } = useStrength();
  const purity = formatPurity(certificates[strengthKey(selected)]?.purityPercent);
  if (!purity) return null;
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between" data-certified-purity-spec>
      <dt className="text-xs uppercase tracking-[0.15em] text-gold-ink">Purity</dt>
      <dd className="text-sm text-gold-ink sm:text-right">{purity}</dd>
    </div>
  );
}

export function StrengthCertificatePanel({ productName, certificates }: { productName: string; certificates: Certificates }) {
  const { selected } = useStrength();
  const [historyOpen, setHistoryOpen] = useState(false);
  const data = certificates[strengthKey(selected)];
  if (!data) return null;
  // The same title the VERIFY search gives one product + strength.
  const title = `${productName} ${selected.label}`;
  return (
    <section aria-labelledby="coa-heading" className="mt-8 border border-hairline bg-surface p-5" data-strength-certificate={selected.label}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="coa-heading" className="text-xs uppercase tracking-[0.25em] text-gold-ink">
          Certificate of Analysis
        </h2>
        <Link
          href="/how-we-test"
          className="text-[11px] uppercase tracking-[0.15em] text-muted underline-offset-4 transition-colors hover:text-gold-ink hover:underline"
        >
          How we test →
        </Link>
      </div>
      {data.current && (
        <div data-current-certificate={data.current.lotNumber}>
          <p className="mt-3 text-sm text-muted">
            You&apos;ll receive lot <span className="font-semibold tabular-nums text-navy [overflow-wrap:anywhere]" data-certificate-lot>{data.current.lotNumber}</span>
          </p>
          <ul className="mt-1">
            {data.current.reports.map((r) => {
              const tested = formatDate(r.testedOn);
              const issued = formatDate(r.issuedOn);
              return (
                <li key={r.id} className="border-t border-hairline py-4 first:border-t-0 first:pt-3" data-certificate-report={r.id}>
                  <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm leading-relaxed">
                    <dt className="text-muted">Laboratory</dt>
                    <dd className="text-navy [overflow-wrap:anywhere]" data-certificate-lab>{r.laboratoryName ?? "—"}</dd>
                    <dt className="text-muted">{tested ? "Tested" : "Issued"}</dt>
                    <dd className="text-navy" data-certificate-date>
                      {tested ?? issued ?? "Not stated on the certificate"}
                      {r.testing && (
                        <span className="ml-2 inline-block border border-hairline px-1.5 py-px text-[10px] uppercase tracking-[0.12em] text-muted">
                          {r.testing === "original" ? "Original testing" : "Retest"}
                        </span>
                      )}
                    </dd>
                    {r.labReportId && (
                      <>
                        <dt className="text-muted">Report no.</dt>
                        <dd className="whitespace-pre-wrap tabular-nums text-navy [overflow-wrap:anywhere]" data-certificate-report-no>{r.labReportId}</dd>
                      </>
                    )}
                    {r.purityResult && (
                      <>
                        <dt className="text-muted">Purity</dt>
                        <dd className="text-navy [overflow-wrap:anywhere]" data-certificate-purity>{r.purityResult}</dd>
                      </>
                    )}
                  </dl>
                  <div className="mt-3">
                    <CertificateActions report={r} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button
        type="button"
        onClick={() => setHistoryOpen(true)}
        className={`${data.current ? "mt-1" : "mt-3"} inline-block py-1 text-left text-sm text-navy underline underline-offset-2 hover:text-gold-ink`}
        data-certificate-history
      >
        View published certificates — {title}
      </button>
      {historyOpen && <CertificateResultsDialog title={title} groups={[data.history]} onClose={() => setHistoryOpen(false)} />}
    </section>
  );
}
