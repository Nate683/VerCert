"use client";

import { useState } from "react";
import type { LotCertificateAlert } from "@/lib/lot-certificate-alerts";

// Certificate connectivity, Phase 5: the persistent "released lot without a published certificate" alert, at the top of
// the Executive Office stock panel (command and office alike). The same treatment as the certificate QUALITY ALERT.
// It stays until an administrator acknowledges it with a note of what was decided about the stock; acknowledging is
// recorded in the lot's inventory history and the activity log, and changes nothing else.

const BUTTON = "border border-white/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] text-white/80 hover:text-white disabled:opacity-40";

// The alerts, as loaded by the stock panel together with its own data — so the banner is already in place when the
// panel scrolls a requested strength into view, and nothing shifts after that scroll.
export async function fetchLotCertificateAlerts(): Promise<LotCertificateAlert[]> {
  const res = await fetch("/api/executive/lot-certificate-alerts", { cache: "no-store" });
  return res.ok ? ((await res.json()).alerts ?? []) : [];
}

export function LotCertificateAlerts({
  alerts,
  onChanged,
  onOpenStrength,
}: {
  alerts: LotCertificateAlert[];
  onChanged: () => Promise<void>;
  onOpenStrength?: (strengthId: string) => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const load = onChanged;

  async function acknowledge(a: LotCertificateAlert) {
    setBusy(a.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/executive/lot-certificate-alerts/${encodeURIComponent(a.id)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: notes[a.id] ?? "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setMessage({ ok: false, text: data.error ?? `Not saved (${res.status}).` });
      setMessage({ ok: true, text: `Acknowledged: lot ${a.lotCode}. Recorded in the lot's history.` });
      await load();
    } finally {
      setBusy(null);
    }
  }

  const open = alerts.filter((a) => !a.acknowledgedAt);
  if (!open.length && !message) return null;
  return (
    // An alert only while one is open; afterwards just the confirmation, in a plain panel.
    <div role={open.length ? "alert" : undefined} className={`command-panel p-5 ${open.length ? "border border-[var(--x-negative)]/60" : ""}`} data-lot-certificate-alerts>
      {open.length > 0 && (
        <>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--x-negative)]">Released lot without a published certificate — review inventory</p>
          <ul className="mt-3 space-y-3 text-xs text-white/80">
            {open.map((a) => (
              <li key={a.id} className="border-t border-white/10 pt-3 first:border-t-0 first:pt-0" data-lot-certificate-alert={a.lotCode}>
                <p>
                  {a.productName} {a.strengthLabel} · lot <span className="font-mono">{a.lotCode}</span> · VeriCert lot{" "}
                  <span className="font-mono">{a.vericertLotNumber ?? "—"}</span> · {a.physical} units — released, but no certificate is published
                  for this lot and strength.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    value={notes[a.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                    maxLength={500}
                    placeholder="What was decided about this stock?"
                    aria-label={`Acknowledgment note for lot ${a.lotCode}`}
                    className="input-field min-w-[16rem] flex-1"
                  />
                  <button type="button" onClick={() => acknowledge(a)} disabled={busy !== null || (notes[a.id] ?? "").trim().length < 3} className={BUTTON} data-acknowledge-lot-alert={a.lotCode}>
                    {busy === a.id ? "Saving…" : "Acknowledge"}
                  </button>
                  {onOpenStrength && <button type="button" onClick={() => onOpenStrength(a.strengthId)} className={BUTTON}>Open lots</button>}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-white/50">
            The lot stays released: nothing in inventory, availability or checkout was changed automatically. The alert stays until acknowledged.
          </p>
        </>
      )}
      {message && <p role="status" className={`mt-3 text-xs ${message.ok ? "text-white/80" : "text-red-300"}`} data-lot-alert-message>{message.text}</p>}
    </div>
  );
}
