"use client";

import { useState } from "react";
import { PRESET_COLORS, presetColor } from "@/lib/coa/colors";
import type { CoaLot, LotColor } from "@/lib/coa/types";

// LOT DETAILS (Executive Office → Certificates): what belongs to the physical VeriCert lot rather than to one report —
// its optional cap and crimp colors, and, for a lot entered through Add Historical Lot, its effective chronological
// date. Shared by every report of the lot; corrections and retests never change it. Colors are never guessed: a lot
// without recorded colors shows "Not recorded". Every change is audited; changing a recorded value needs a reason.

const LABEL = "text-[10px] uppercase tracking-[0.1em] text-white/40";
const BUTTON = "border border-white/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-white/70 hover:border-[var(--x-muted)] hover:text-[var(--x-text)] disabled:opacity-30";

export function Swatch({ color, size = 14 }: { color: LotColor | null; size?: number }) {
  // Inherits the surrounding text colour, so it reads on the dark Executive Office and the light preview alike.
  if (!color) return <span className="opacity-60">Not recorded</span>;
  return (
    <span className="inline-flex items-center gap-1.5" data-color={color.name}>
      <span aria-hidden="true" className="inline-block shrink-0 border border-white/40" style={{ width: size, height: size, background: color.swatch }} />
      <span>{color.name}</span>
    </span>
  );
}

type ColorDraft = { choice: string; customName: string; customSwatch: string };
const toDraft = (c: LotColor | null): ColorDraft =>
  !c ? { choice: "", customName: "", customSwatch: "#888888" } : presetColor(c.name) ? { choice: presetColor(c.name)!.name, customName: "", customSwatch: c.swatch } : { choice: "__other__", customName: c.name, customSwatch: c.swatch };
const fromDraft = (d: ColorDraft) => (d.choice === "" ? null : d.choice === "__other__" ? { name: d.customName, swatch: d.customSwatch } : { name: d.choice, swatch: presetColor(d.choice)!.swatch });

function ColorField({ label, value, onChange, disabled }: { label: string; value: ColorDraft; onChange: (d: ColorDraft) => void; disabled: boolean }) {
  const shown = value.choice === "" ? null : value.choice === "__other__" ? (value.customName.trim() ? { name: value.customName.trim(), swatch: value.customSwatch } : null) : presetColor(value.choice) ?? null;
  return (
    <div data-color-field={label}>
      <span className={LABEL}>{label}</span>
      <select value={value.choice} disabled={disabled} onChange={(e) => onChange({ ...value, choice: e.target.value })} className="input-field mt-1" aria-label={label}>
        <option value="">Not recorded</option>
        {PRESET_COLORS.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        <option value="__other__">Other…</option>
      </select>
      {value.choice === "__other__" && (
        <div className="mt-2 flex items-center gap-2">
          <input value={value.customName} disabled={disabled} onChange={(e) => onChange({ ...value, customName: e.target.value })} placeholder="Color name" maxLength={40} className="input-field" aria-label={`${label} custom name`} />
          <input type="color" value={value.customSwatch} disabled={disabled} onChange={(e) => onChange({ ...value, customSwatch: e.target.value })} className="h-9 w-12 shrink-0 cursor-pointer border border-white/20 bg-transparent" aria-label={`${label} swatch`} />
        </div>
      )}
      <p className="mt-1 text-[11px] text-white/70" data-color-preview><Swatch color={shown} /></p>
    </div>
  );
}

const centralDay = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(iso)) : "");

export function LotDetails({
  lot, cap, crimp, historical, disabled, busy, onSave,
}: {
  lot: CoaLot | null;
  cap: LotColor | null;
  crimp: LotColor | null;
  historical: boolean; // entered through Add Historical Lot
  disabled: boolean;
  busy: boolean;
  onSave: (action: "set_lot_colors" | "set_lot_effective_date", payload: Record<string, unknown>, reason: string) => Promise<boolean>;
}) {
  const [capD, setCap] = useState(toDraft(cap));
  const [crimpD, setCrimp] = useState(toDraft(crimp));
  const [colorNote, setColorNote] = useState("");
  const [date, setDate] = useState(centralDay(lot?.effectiveOrderingAt ?? null));
  const [dateNote, setDateNote] = useState("");
  if (!lot) {
    return (
      <div className="mt-6 border border-white/10 p-4 text-xs text-white/50" data-lot-details>
        <p className={LABEL}>Lot details</p>
        <p className="mt-2">Save the VeriCert lot number first; cap and crimp colors belong to the lot.</p>
      </div>
    );
  }
  const colorsChanged = JSON.stringify([fromDraft(capD), fromDraft(crimpD)]) !== JSON.stringify([cap, crimp]);
  const changingRecorded = Boolean((cap && JSON.stringify(fromDraft(capD)) !== JSON.stringify(cap)) || (crimp && JSON.stringify(fromDraft(crimpD)) !== JSON.stringify(crimp)));
  return (
    <div className="mt-6 border border-white/10 p-4" data-lot-details={lot.lotNumber}>
      <p className={LABEL}>Lot details — lot {lot.lotNumber} (shared by every report of this lot)</p>
      <p className="mt-1 text-[11px] text-white/45">
        First entered {new Date(lot.firstUploadedAt).toLocaleString()}{lot.effectiveOrderingAt ? ` · ordered as of ${centralDay(lot.effectiveOrderingAt)} (historical entry${lot.effectiveReason ? `: ${lot.effectiveReason}` : ""})` : " · ordered by first entry"}
        {lot.metadataUpdatedAt ? ` · colors last set ${new Date(lot.metadataUpdatedAt).toLocaleString()} by ${lot.metadataUpdatedBy}` : ""}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ColorField label="Cap color" value={capD} onChange={setCap} disabled={disabled} />
        <ColorField label="Crimp color" value={crimpD} onChange={setCrimp} disabled={disabled} />
        <div className="flex flex-col justify-end gap-2">
          {changingRecorded && <input value={colorNote} onChange={(e) => setColorNote(e.target.value)} placeholder="Why the recorded color is corrected" className="input-field" aria-label="Color correction reason" />}
          <button type="button" disabled={disabled || busy || !colorsChanged || (changingRecorded && colorNote.trim().length < 3)} onClick={async () => { if (await onSave("set_lot_colors", { cap: fromDraft(capD), crimp: fromDraft(crimpD) }, colorNote)) setColorNote(""); }} className={BUTTON} data-save-colors>
            Save colors
          </button>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-white/40">Record only the colors of this lot&apos;s actual vials. Leave &ldquo;Not recorded&rdquo; if they weren&apos;t recorded — never copy them from another lot.</p>
      {(historical || lot.effectiveOrderingAt) && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr_auto]" data-effective-date>
          <label className="block">
            <span className={LABEL}>Effective chronological date (Central)</span>
            <input type="date" value={date} disabled={disabled} onChange={(e) => setDate(e.target.value)} className="input-field mt-1" aria-label="Effective chronological date" />
          </label>
          <label className="block">
            <span className={LABEL}>Reason</span>
            <input value={dateNote} disabled={disabled} onChange={(e) => setDateNote(e.target.value)} placeholder="Why this date (e.g. the lot's original release)" className="input-field mt-1" aria-label="Effective date reason" />
          </label>
          <div className="flex items-end">
            <button type="button" disabled={disabled || busy || !date || dateNote.trim().length < 3 || date === centralDay(lot.effectiveOrderingAt)} onClick={async () => { if (await onSave("set_lot_effective_date", { date }, dateNote)) setDateNote(""); }} className={BUTTON}>Set effective date</button>
          </div>
        </div>
      )}
    </div>
  );
}
