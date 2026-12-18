"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Analyte, Measurement, PurityData, QuantityComponent, QuantityData, TestDefinition, TestResult, TestStatus } from "@/lib/coa/types";
import { TEST_CATEGORIES, TEST_STATUSES, TEST_STATUS_LABELS } from "@/lib/coa/types";
import { componentKey, totals } from "@/lib/coa/measurements";

// Certificates Phase 1 Remediation — the structured parts of the certificate editor (client):
// - PURITY and MEASURED QUANTITY: every measurement as printed, with its component (blends), its sample (only when the
//   laboratory prints one), page and source; extracted / corrected / entered-by-hand marked on each. Blend components
//   show their labeled quantity and where it comes from (the catalog's composition, or entered by hand) — never a
//   ratio. A combined total is shown only per sample, always labelled calculated.
// - FINDINGS: grouped by category (Section 17), searchable, each expandable to its individually reported analytes;
//   tests are added from the testing library (built-in and custom), never assumed performed.
// - TESTING LIBRARY settings: custom tests and printed-name aliases, managed without code changes (Section 18).

const LABEL = "text-[10px] uppercase tracking-[0.1em] text-white/40";
const BUTTON = "border border-white/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-white/70 hover:border-[var(--x-muted)] hover:text-[var(--x-text)] disabled:opacity-30";
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

// ---------------------------------------------------------------- persistent field labels (owner Decision 4)
// Every structured field keeps a visible name after a value is entered (a placeholder disappears). From the sm
// breakpoint up, each table shows ONE row of column headings and the per-field label is kept for assistive technology
// only; below it (phones), rows stack, so each field shows its own label. LOQ, LOD and the laboratory's acceptance
// limit are named separately: LOQ / LOD are detection limits, never acceptance limits.
const FIELD_LABEL = "text-[10px] uppercase tracking-[0.08em] text-white/45";
const ACTION_COL = "5.5rem"; // the Remove column: fixed, so column headings line up with the rows
const MEASURE_GRID = "sm:grid-cols-[1fr_0.7fr_1fr_0.9fr_5.5rem]";
const FINDING_GRID = "sm:grid-cols-[minmax(0,1.2fr)_0.8fr_1fr_0.8fr_160px_5.5rem]";
const ANALYTE_GRID = "sm:grid-cols-[minmax(0,1.6fr)_0.8fr_0.5fr_0.75fr_0.75fr_0.9fr_5.5rem]";
export const FIELD_NAMES = {
  component: "Component", appliesTo: "Applies to", sample: "Sample identification", reported: "Reported result (as printed)",
  method: "Analytical method", test: "Test (as printed)", limit: "Laboratory acceptance limit", status: "Laboratory-reported status",
  analyte: "Analyte name", result: "Reported result", unit: "Unit", loq: "LOQ — limit of quantification", lod: "LOD — limit of detection",
} as const;

function Field({ label, headed, plain, className = "", children }: { label: string; headed: boolean; plain?: boolean; className?: string; children: ReactNode }) {
  const Tag = plain ? "div" : "label"; // plain: a read-only value, no control to name
  return (
    <Tag className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span className={`${FIELD_LABEL} ${headed ? "sm:sr-only" : ""}`} data-field-label>{label}</span>
      {children}
    </Tag>
  );
}

function ColumnHeads({ grid, names, className = "" }: { grid: string; names: string[]; className?: string }) {
  return (
    <div aria-hidden className={`hidden gap-2 sm:grid ${grid} ${FIELD_LABEL} ${className}`} data-column-heads>
      {names.map((n) => <span key={n}>{n}</span>)}
      <span style={{ width: ACTION_COL }} />
    </div>
  );
}

// A one-line text field that WRAPS and grows instead of clipping (long scientific names stay fully readable and
// editable). Line breaks can't be typed or pasted: the value stays a single line, exactly as stored.
export function AutoText({ value, onChange, disabled, ariaLabel, placeholder }: { value: string; onChange: (v: string) => void; disabled?: boolean; ariaLabel: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }; // + the 1px borders
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
      className="input-field block resize-none overflow-hidden whitespace-pre-wrap break-words leading-snug"
      data-autotext
    />
  );
}

export function Origin({ origin, corrected, review }: { origin?: string; corrected?: boolean; review?: boolean }) {
  const text = corrected ? "corrected by hand" : origin === "extracted" ? "extracted" : origin === "manual" ? "entered by hand" : "recorded before structured data";
  return (
    <span className={`text-[10px] uppercase tracking-[0.08em] ${corrected || origin === "manual" ? "text-[var(--x-warning)]" : "text-white/35"}`} data-origin={corrected ? "corrected" : origin ?? "legacy"}>
      {text}{review ? " · check the PDF" : ""}
    </span>
  );
}

// ---------------------------------------------------------------- purity / quantity
type Kind = "purity" | "quantity";
export function MeasurementsEditor({ kind, data, locked, onChange, legacyText }: {
  kind: Kind;
  data: PurityData | QuantityData | null;
  locked: boolean;
  onChange: (d: PurityData | QuantityData) => void;
  legacyText: string | null;
}) {
  const [newComp, setNewComp] = useState("");
  const q = kind === "quantity" ? (data as QuantityData | null) : null;
  const components = q?.components ?? [];
  const ms = data?.measurements ?? [];
  const blend = components.length > 1;
  const base = (): PurityData | QuantityData => data ?? (kind === "quantity" ? { components: [], measurements: [], reportedTotal: null, notPerformed: null, located: "manual" } : { measurements: [], notPerformed: null, located: "manual" });
  const setMs = (next: Measurement[]) => onChange({ ...base(), measurements: next.map((m, i) => ({ ...m, position: i + 1 })) });
  const setM = (i: number, patch: Partial<Measurement>) => setMs(ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const calc = q ? totals(q) : null;
  const title = kind === "purity" ? "Chromatographic purity" : "Measured quantity";

  return (
    <div className="mt-6" data-measurements={kind}>
      <p className={LABEL}>{title} — every result as printed{kind === "quantity" ? " (never the label claim)" : ""}</p>
      {data === null && legacyText && <p className="mt-1 text-[11px] text-[var(--x-warning)]" data-legacy={kind}>Recorded before structured {kind} data as one value: &ldquo;{legacyText}&rdquo;. Add each {kind === "quantity" ? "component / sample" : "sample"} below to record it completely.</p>}
      {kind === "quantity" && components.length > 0 && (
        <div className="mt-2 border border-white/10 p-3 text-xs" data-components>
          <p className="text-white/60">Components {blend ? "(blend — each judged on its own labeled quantity; no ratio is ever assumed)" : ""}</p>
          <ul className="mt-1 space-y-1">
            {components.map((c, ci) => (
              <li key={c.key} className="flex flex-wrap items-center gap-2" data-component={c.key}>
                <span className="text-white">{c.name}</span>
                <span className="text-white/50">labeled: {c.labeledMg !== null ? `${c.labeledMg} mg` : "not established"}</span>
                <span className="text-[10px] uppercase tracking-[0.08em] text-white/35">{c.labeledSource === "catalog" ? "from the catalog's blend composition" : c.labeledSource === "manual" ? "entered by hand" : "—"}</span>
                {c.labeledSource !== "catalog" && !locked && (
                  <input
                    defaultValue={c.labeledSource === "manual" && c.labeledMg !== null ? String(c.labeledMg) : ""}
                    placeholder="labeled mg (only if documented)"
                    inputMode="decimal"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      const next: QuantityComponent[] = components.map((x, j) => (j === ci ? { ...x, labeledMg: v ? Number(v) : null, labeledSource: v ? "manual" : null } : x));
                      onChange({ ...(base() as QuantityData), components: next });
                    }}
                    className="input-field max-w-[12rem]"
                    aria-label={`Labeled quantity of ${c.name}`}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-2 space-y-2">
        {ms.length > 0 && <ColumnHeads grid={MEASURE_GRID} names={[kind === "quantity" ? FIELD_NAMES.component : FIELD_NAMES.appliesTo, FIELD_NAMES.sample, FIELD_NAMES.reported, FIELD_NAMES.method]} />}
        {ms.map((m, i) => (
          <div key={m.id} className={`grid grid-cols-1 gap-2 ${MEASURE_GRID}`} data-measurement={m.id}>
            {kind === "quantity" ? (
              <Field label={FIELD_NAMES.component} headed>
                <select value={m.componentKey ?? ""} disabled={locked} onChange={(e) => setM(i, { componentKey: e.target.value || null })} className="input-field" aria-label={`${title} ${i + 1} component`}>
                  <option value="">{blend ? "— component —" : "the product"}</option>
                  {components.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </Field>
            ) : (
              <Field label={FIELD_NAMES.appliesTo} headed plain className="sm:justify-center">
                <span className="text-[11px] text-white/45">{blend ? "combined (blend)" : "the product"}</span>
              </Field>
            )}
            <Field label={FIELD_NAMES.sample} headed>
              <input value={m.sample ?? ""} disabled={locked} placeholder="only if printed" onChange={(e) => setM(i, { sample: e.target.value || null })} className="input-field" aria-label={`${title} ${i + 1} sample`} />
            </Field>
            <Field label={FIELD_NAMES.reported} headed>
              <input value={m.printed} disabled={locked} placeholder={kind === "purity" ? "e.g. 99.71%" : "e.g. 10.62 mg"} onChange={(e) => setM(i, { printed: e.target.value })} className="input-field" aria-label={`${title} ${i + 1} result`} />
            </Field>
            <Field label={FIELD_NAMES.method} headed>
              <input value={m.method ?? ""} disabled={locked} placeholder="e.g. HPLC-UV/VIS" onChange={(e) => setM(i, { method: e.target.value || null })} className="input-field" aria-label={`${title} ${i + 1} method`} />
            </Field>
            <button type="button" disabled={locked} onClick={() => setMs(ms.filter((_, j) => j !== i))} className={BUTTON}>Remove</button>
            <span className="block text-[10px] text-white/35 sm:col-span-5">
              <Origin origin={m.origin} corrected={m.corrected} review={m.review} />
              {m.page ? ` · page ${m.page}` : ""}{m.source ? ` · PDF: “${m.source}”` : ""}{m.note ? ` · ${m.note}` : ""}
            </span>
          </div>
        ))}
        {ms.length === 0 && <p className="text-[11px] text-white/45" data-not-located={kind}>{data?.notPerformed ? `The laboratory reports: “${data.notPerformed.printed}”.` : "Not located by extraction — check the PDF and add it. Nothing missing is ever treated as a pass."}</p>}
      </div>
      {!locked && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => setMs([...ms, { id: uid(kind), componentKey: null, sample: null, position: ms.length + 1, printed: "", method: null, page: null, source: null, origin: "manual" }])} className={BUTTON} data-add-measurement={kind}>+ {kind === "purity" ? "Purity result" : "Quantity result"}</button>
          {kind === "quantity" && (
            <span className="flex items-center gap-1">
              <input value={newComp} onChange={(e) => setNewComp(e.target.value)} placeholder="Component, as printed" className="input-field max-w-[12rem]" aria-label="New component name" />
              <button type="button" disabled={!newComp.trim() || components.some((c) => c.key === componentKey(newComp))} onClick={() => { onChange({ ...(base() as QuantityData), components: [...components, { key: componentKey(newComp), name: newComp.trim(), productSlug: null, labeledMg: null, labeledSource: null }] }); setNewComp(""); }} className={BUTTON} data-add-component>+ Component</button>
            </span>
          )}
          <label className="flex items-center gap-2 text-[11px] text-white/55">
            <span>Laboratory states not performed (as printed):</span>
            <input value={data?.notPerformed?.printed ?? ""} onChange={(e) => onChange({ ...base(), notPerformed: e.target.value.trim() ? { printed: e.target.value, page: null, source: null } : null })} className="input-field max-w-[14rem]" aria-label={`${title} not performed statement`} placeholder="only if printed" />
          </label>
        </div>
      )}
      {kind === "quantity" && q && (
        <div className="mt-2 text-[11px] text-white/55" data-totals>
          {q.reportedTotal && <p>Laboratory-reported total: {q.reportedTotal.printed}</p>}
          {calc?.totals.map((t) => <p key={t.sample ?? "-"} data-calculated-total>Combined measured quantity{t.sample ? ` (${t.sample})` : ""}: {t.parts.map((p) => p.mg.toFixed(2)).join(" + ")} = <span className="text-white">{t.mg.toFixed(2)} mg</span> <span className="uppercase tracking-[0.08em] text-white/35">calculated — not printed by the laboratory</span></p>)}
          {blend && !calc?.totals.length && calc?.withheld && <p>No combined total: {calc.withheld}.</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- findings
export function FindingsEditor({ tests, library, locked, onChange }: { tests: TestResult[]; library: TestDefinition[]; locked: boolean; onChange: (t: TestResult[]) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [picker, setPicker] = useState(false);
  const [pickQuery, setPickQuery] = useState("");
  const defOf = (t: TestResult) => library.find((d) => d.id === (t.definitionId ?? t.key));
  const categoryOf = (t: TestResult) => t.category ?? defOf(t)?.category ?? "other";
  const q = search.trim().toLowerCase();
  const visible = tests.map((t, i) => ({ t, i })).filter(({ t }) => !q || [t.name, t.method, t.result, ...(t.analytes ?? []).map((a) => a.name)].some((x) => x?.toLowerCase().includes(q)));
  const groups = [...TEST_CATEGORIES.map((c) => ({ key: c.key as string, name: c.name })), { key: "other", name: "Other (not in the testing library)" }]
    .map((g) => ({ ...g, rows: visible.filter(({ t }) => categoryOf(t) === g.key) }))
    .filter((g) => g.rows.length);
  const set = (i: number, patch: Partial<TestResult>) => onChange(tests.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const setA = (i: number, ai: number, patch: Partial<Analyte>) => set(i, { analytes: (tests[i].analytes ?? []).map((a, k) => (k === ai ? { ...a, ...patch } : a)) });
  const pickable = useMemo(() => {
    const pq = pickQuery.trim().toLowerCase();
    return library.filter((d) => d.active && !d.dedicated && (!pq || [d.name, ...d.aliases, ...d.methods].some((x) => x.toLowerCase().includes(pq))));
  }, [library, pickQuery]);

  return (
    <div className="mt-6" data-findings>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={LABEL}>Laboratory findings (as reported on the certificate) — {tests.length}</p>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search findings and analytes" className="input-field max-w-xs" aria-label="Search findings" />
      </div>
      <div className="mt-2 space-y-4">
        {groups.map((g) => (
          <div key={g.key} data-finding-group={g.key}>
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/50">{g.name} ({g.rows.length})</p>
            <div className="mt-1 space-y-2">
              <ColumnHeads grid={FINDING_GRID} names={[FIELD_NAMES.test, FIELD_NAMES.method, FIELD_NAMES.reported, FIELD_NAMES.limit, FIELD_NAMES.status]} className="px-[9px]" />
              {g.rows.map(({ t, i }) => {
                const key = t.id ?? `${t.key}-${i}`;
                const isOpen = open[key] ?? false;
                return (
                  <div key={key} className="border border-white/10 p-2" data-test-row={t.key}>
                    <div className={`grid grid-cols-1 gap-2 ${FINDING_GRID}`}>
                      <Field label={FIELD_NAMES.test} headed>
                        <AutoText value={t.name} disabled={locked} onChange={(v) => set(i, { name: v })} ariaLabel={`Test ${i + 1} name`} />
                      </Field>
                      <Field label={FIELD_NAMES.method} headed>
                        <input value={t.method ?? ""} disabled={locked} placeholder="e.g. ICP-MS" onChange={(e) => set(i, { method: e.target.value || null })} className="input-field" aria-label={`Test ${i + 1} method`} />
                      </Field>
                      <Field label={FIELD_NAMES.reported} headed>
                        <input value={t.result ?? ""} disabled={locked} placeholder={t.analytes?.length ? "Reported per analyte" : "as printed"} onChange={(e) => set(i, { result: e.target.value || null, numeric: null, unit: null, qualifier: null })} className="input-field" aria-label={`Test ${i + 1} result`} />
                      </Field>
                      <Field label={FIELD_NAMES.limit} headed>
                        <input value={t.limit ?? ""} disabled={locked} placeholder="only if printed" onChange={(e) => set(i, { limit: e.target.value || null })} className="input-field" aria-label={`Test ${i + 1} limit`} />
                      </Field>
                      <Field label={FIELD_NAMES.status} headed>
                        <select value={t.status} disabled={locked} onChange={(e) => set(i, { status: e.target.value as TestStatus })} className="input-field" aria-label={`Test ${i + 1} laboratory status`}>
                          {TEST_STATUSES.map((s) => <option key={s} value={s}>{TEST_STATUS_LABELS[s]}</option>)}
                        </select>
                      </Field>
                      <button type="button" disabled={locked} onClick={() => onChange(tests.filter((_, j) => j !== i))} className={BUTTON}>Remove</button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-white/35">
                      <Origin origin={t.origin} corrected={t.corrected} review={t.review} />
                      {t.page ? <span>page {t.page}</span> : null}
                      {t.sample ? <span data-finding-sample>{FIELD_NAMES.sample}: {t.sample}</span> : null}
                      {t.reportedStatus ? <span>laboratory status printed: “{t.reportedStatus}”</span> : null}
                      <button type="button" onClick={() => setOpen({ ...open, [key]: !isOpen })} className="underline underline-offset-2 hover:text-white" aria-expanded={isOpen} data-expand-finding={t.key}>
                        {isOpen ? "Hide details" : `Details${t.analytes?.length ? ` · ${t.analytes.length} analyte(s)` : ""}`}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="mt-2 space-y-1 text-[11px] text-white/55" data-finding-details={t.key}>
                        {t.source && <p>PDF: &ldquo;{t.source}&rdquo;</p>}
                        {t.footnote && <p data-footnote>Footnote: {t.footnote}</p>}
                        {defOf(t)?.note && <p className="text-white/40">{defOf(t)!.note}</p>}
                        <div className="mt-1 space-y-1" data-analytes={t.key}>
                          {(t.analytes ?? []).length > 0 && (
                            <ColumnHeads grid={ANALYTE_GRID} names={[FIELD_NAMES.analyte, FIELD_NAMES.result, FIELD_NAMES.unit, FIELD_NAMES.loq, FIELD_NAMES.lod, FIELD_NAMES.limit]} className="sticky top-0 z-10 bg-[var(--x-panel)] py-1" />
                          )}
                          {(t.analytes ?? []).map((a, ai) => (
                            <div key={a.id} className="border-b border-white/5 pb-2 sm:border-0 sm:pb-0" data-analyte={a.name}>
                              <div className={`grid grid-cols-2 gap-x-2 gap-y-1 ${ANALYTE_GRID}`}>
                                <Field label={FIELD_NAMES.analyte} headed className="col-span-2 sm:col-span-1">
                                  <AutoText value={a.name} disabled={locked} onChange={(v) => setA(i, ai, { name: v })} ariaLabel={`${t.name} analyte ${ai + 1} name`} />
                                </Field>
                                <Field label={FIELD_NAMES.result} headed>
                                  <input value={a.result ?? ""} disabled={locked} placeholder="e.g. ND" onChange={(e) => setA(i, ai, { result: e.target.value || null })} className="input-field" aria-label={`${t.name} analyte ${ai + 1} result`} />
                                </Field>
                                <Field label={FIELD_NAMES.unit} headed>
                                  <input value={a.unit ?? ""} disabled={locked} placeholder="e.g. ppm" onChange={(e) => setA(i, ai, { unit: e.target.value || null })} className="input-field" aria-label={`${t.name} analyte ${ai + 1} unit`} />
                                </Field>
                                <Field label={FIELD_NAMES.loq} headed>
                                  <input value={a.loq ?? ""} disabled={locked} placeholder="only if printed" onChange={(e) => setA(i, ai, { loq: e.target.value || null })} className="input-field" aria-label={`${t.name} analyte ${ai + 1} LOQ`} />
                                </Field>
                                <Field label={FIELD_NAMES.lod} headed>
                                  <input value={a.lod ?? ""} disabled={locked} placeholder="only if printed" onChange={(e) => setA(i, ai, { lod: e.target.value || null })} className="input-field" aria-label={`${t.name} analyte ${ai + 1} LOD`} />
                                </Field>
                                <Field label={FIELD_NAMES.limit} headed>
                                  <input value={a.limit ?? ""} disabled={locked} placeholder="only if printed" onChange={(e) => setA(i, ai, { limit: e.target.value || null })} className="input-field" aria-label={`${t.name} analyte ${ai + 1} limit`} />
                                </Field>
                                <button type="button" disabled={locked} onClick={() => set(i, { analytes: (t.analytes ?? []).filter((_, k) => k !== ai) })} className={`${BUTTON} self-end py-2 sm:self-stretch sm:py-1`}>Remove</button>
                              </div>
                              {(a.sample || a.reportedStatus) && (
                                <p className="mt-1 text-[10px] text-white/40" data-analyte-meta>
                                  {a.sample ? <span>{FIELD_NAMES.sample}: {a.sample}</span> : null}
                                  {a.sample && a.reportedStatus ? " · " : ""}
                                  {a.reportedStatus ? <span>{FIELD_NAMES.status} (as printed): {a.reportedStatus}</span> : null}
                                </p>
                              )}
                            </div>
                          ))}
                          {!locked && <button type="button" onClick={() => set(i, { analytes: [...(t.analytes ?? []), { id: uid("a"), name: "", method: t.method, result: null, unit: null, loq: null, lod: null, limit: null, reportedStatus: null, sample: null, page: null, source: null, origin: "manual" }] })} className={BUTTON} data-add-analyte={t.key}>+ Analyte</button>}
                          <p className="text-white/35">LOQ (limit of quantification) and LOD (limit of detection) are the method&apos;s detection limits — not acceptance limits. The laboratory acceptance limit is recorded only when the laboratory prints one. &ldquo;ND&rdquo; stays &ldquo;ND&rdquo; — never zero.</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {tests.length === 0 && <p className="text-[11px] text-white/45">No findings recorded. Only findings printed on the certificate are recorded — nothing is assumed performed or not performed.</p>}
      </div>
      {!locked && (
        <div className="mt-3">
          <button type="button" onClick={() => setPicker(!picker)} className={BUTTON} data-open-test-picker aria-expanded={picker}>+ Add a finding from the testing library</button>
          {picker && (
            <div className="mt-2 border border-white/10 p-3" data-test-picker>
              <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="Search tests, printed names and methods" className="input-field" aria-label="Search the testing library" />
              <div className="mt-2 max-h-72 space-y-3 overflow-y-auto">
                {TEST_CATEGORIES.map((c) => {
                  const defs = pickable.filter((d) => d.category === c.key);
                  if (!defs.length) return null;
                  return (
                    <div key={c.key} data-picker-group={c.key}>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-white/45">{c.name}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {defs.map((d) => (
                          <button key={d.id} type="button" title={[d.note, d.methods.length ? `Methods: ${d.methods.join(", ")}` : ""].filter(Boolean).join(" · ")}
                            onClick={() => { onChange([...tests, { key: d.id, definitionId: d.id, category: d.category, name: d.name, method: null, result: null, status: "requires_review", origin: "manual", id: uid(d.id), ...(d.analyteMode ? { analytes: [] } : {}) }]); setPicker(false); setPickQuery(""); }}
                            className={BUTTON} data-pick-test={d.id}>
                            + {d.name}{d.builtin ? "" : " (custom)"}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {pickable.length === 0 && <p className="text-[11px] text-white/45">No test matches. Add it as a custom test in Settings → Testing library.</p>}
              </div>
            </div>
          )}
        </div>
      )}
      <p className="mt-2 text-[11px] text-white/40">The status is the laboratory&apos;s reported status. A blank result is never a pass; &ldquo;Not detected&rdquo; stays &ldquo;Not detected&rdquo;. Removing an extracted finding is remembered: re-extraction won&apos;t add it back.</p>
    </div>
  );
}

// ---------------------------------------------------------------- testing library settings
type LibraryView = { definitions: TestDefinition[]; customAliases: { aliasKey: string; alias: string; definitionId: string; createdBy: string; createdAt: string }[] };
export function TestLibrarySettings({ library, onPost, onDelete }: { library: LibraryView | null; onPost: (body: object, ok: string) => Promise<boolean>; onDelete: (query: string, ok: string) => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [def, setDef] = useState({ id: "", name: "", category: "physical", methods: "", resultFormat: "qualitative", units: "", limits: "", active: true });
  const [alias, setAlias] = useState({ alias: "", definitionId: "" });
  if (!library) return <p className="mt-2 text-xs text-white/40">Loading the testing library…</p>;
  const q = search.trim().toLowerCase();
  const defs = library.definitions.filter((d) => !q || [d.name, ...d.aliases, ...d.methods].some((x) => x.toLowerCase().includes(q)));
  return (
    <div className="mt-8" data-test-library>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={LABEL}>Testing library — {library.definitions.length} tests ({library.definitions.filter((d) => !d.builtin).length} custom)</p>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tests and printed names" className="input-field max-w-xs" aria-label="Search the testing library settings" />
      </div>
      <div className="mt-2 space-y-2">
        {TEST_CATEGORIES.map((c) => {
          const rows = defs.filter((d) => d.category === c.key);
          if (!rows.length) return null;
          const isOpen = open[c.key] ?? Boolean(q);
          return (
            <div key={c.key} className="border border-white/10" data-library-group={c.key}>
              <button type="button" onClick={() => setOpen({ ...open, [c.key]: !isOpen })} className="flex w-full items-baseline justify-between px-3 py-2 text-left text-xs text-white/75" aria-expanded={isOpen}>
                <span>{c.name}</span><span className="text-white/40">{rows.length}</span>
              </button>
              {isOpen && (
                <ul className="space-y-1 px-3 pb-3 text-[11px] text-white/60">
                  {rows.map((d) => (
                    <li key={d.id} data-library-test={d.id}>
                      <span className="text-white">{d.name}</span>{d.builtin ? "" : <span className="text-[var(--x-gold)]"> · custom</span>}{d.active ? "" : <span className="text-[var(--x-warning)]"> · inactive</span>}
                      {d.dedicated ? <span className="text-white/40"> · recorded in its own field</span> : null}
                      <span className="block text-white/40">Recognised as: {d.aliases.join(", ")}{d.methods.length ? ` · methods: ${d.methods.join(", ")}` : ""}</span>
                      {!d.builtin && <button type="button" onClick={() => setDef({ id: d.id, name: d.name, category: d.category, methods: d.methods.join(", "), resultFormat: d.resultFormat, units: d.units.join(", "), limits: d.limits ?? "", active: d.active })} className="mt-1 underline underline-offset-2">Edit</button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-2 gap-2" data-custom-test-form>
          <p className={`${LABEL} col-span-2`}>{def.id ? "Edit custom test" : "Add a custom test"}</p>
          <input value={def.name} onChange={(e) => setDef({ ...def, name: e.target.value })} placeholder="Test name" className="input-field col-span-2" aria-label="Custom test name" />
          <select value={def.category} onChange={(e) => setDef({ ...def, category: e.target.value })} className="input-field" aria-label="Custom test category">
            {TEST_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
          <select value={def.resultFormat} onChange={(e) => setDef({ ...def, resultFormat: e.target.value })} className="input-field" aria-label="Custom test result format">
            <option value="qualitative">Qualitative (Pass / Conforms…)</option><option value="numeric">Numeric with unit</option><option value="analytes">Per analyte</option><option value="text">Text</option>
          </select>
          <input value={def.methods} onChange={(e) => setDef({ ...def, methods: e.target.value })} placeholder="Methods, comma separated" className="input-field" aria-label="Custom test methods" />
          <input value={def.units} onChange={(e) => setDef({ ...def, units: e.target.value })} placeholder="Units, comma separated" className="input-field" aria-label="Custom test units" />
          <input value={def.limits} onChange={(e) => setDef({ ...def, limits: e.target.value })} placeholder="Typical limit (information only)" className="input-field col-span-2" aria-label="Custom test limits" />
          <label className="col-span-2 flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={def.active} onChange={(e) => setDef({ ...def, active: e.target.checked })} className="h-4 w-4" aria-label="Custom test active" /> Active (inactive tests stay on the records that use them)</label>
          <div className="col-span-2 flex gap-2">
            <button type="button" disabled={def.name.trim().length < 2} onClick={async () => { if (await onPost({ kind: "test_definition", id: def.id || undefined, name: def.name, category: def.category, resultFormat: def.resultFormat, methods: def.methods.split(","), units: def.units.split(","), limits: def.limits, active: def.active }, def.id ? "Custom test saved." : "Custom test added.")) setDef({ id: "", name: "", category: "physical", methods: "", resultFormat: "qualitative", units: "", limits: "", active: true }); }} className={BUTTON} data-save-custom-test>{def.id ? "Save test" : "Add test"}</button>
            {def.id && <button type="button" onClick={() => setDef({ id: "", name: "", category: "physical", methods: "", resultFormat: "qualitative", units: "", limits: "", active: true })} className={BUTTON}>Cancel</button>}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2" data-alias-form>
          <p className={LABEL}>Recognise another printed name</p>
          <input value={alias.alias} onChange={(e) => setAlias({ ...alias, alias: e.target.value })} placeholder="Name exactly as a laboratory prints it" className="input-field" aria-label="Alias printed name" />
          <select value={alias.definitionId} onChange={(e) => setAlias({ ...alias, definitionId: e.target.value })} className="input-field" aria-label="Alias test">
            <option value="">— the test it means —</option>
            <option value="dedicated:purity">Chromatographic purity (dedicated field)</option>
            <option value="dedicated:quantity">Measured quantity (dedicated field)</option>
            {library.definitions.filter((d) => !d.dedicated).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <button type="button" disabled={alias.alias.trim().length < 2 || !alias.definitionId} onClick={async () => { if (await onPost({ kind: "test_alias", ...alias }, "Printed name added.")) setAlias({ alias: "", definitionId: "" }); }} className={BUTTON} data-save-alias>Add printed name</button>
          {library.customAliases.length > 0 && (
            <ul className="mt-1 space-y-1 text-[11px] text-white/60" data-custom-aliases>
              {library.customAliases.map((a) => (
                <li key={a.aliasKey} className="flex items-center justify-between gap-2">
                  <span>&ldquo;{a.alias}&rdquo; → {library.definitions.find((d) => d.id === a.definitionId)?.name ?? a.definitionId.replace("dedicated:", "")} <span className="text-white/35">({a.createdBy})</span></span>
                  <button type="button" onClick={() => onDelete(`alias=${encodeURIComponent(a.alias)}`, "Printed name removed.")} className={BUTTON}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
