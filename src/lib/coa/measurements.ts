import type { CoaRecord, Measurement, PurityData, QuantityComponent, QuantityData, TestStatus } from "./types";

// The ONE authoritative reading of a certificate's chromatographic purity and measured quantity (Phase 1 Remediation,
// Checkpoint 5). Pure; client-safe. The acceptance criteria panel, the advisory findings, the extraction summary, the
// private preview and the product-page projection all read purity and quantity through here, so they cannot disagree
// (the root cause of the contradictory "passed" / "not performed" quantity messages was two separate code paths).
//
// Rules:
// - a result is kept exactly as printed; a qualified result (">99.50%") is an INTERVAL, never the figure 99.50;
// - nothing missing is a pass; nothing merely not located is "not performed" (only the laboratory's own printed
//   statement is); nothing ambiguous is decided either way — it requires review;
// - every component and every sample is judged on its own: overfill never offsets underfill, an average never hides an
//   underfilled vial;
// - totals are calculated only within one sample, only from exact figures in the same unit, only when every component
//   of that sample is reported — and are always labelled calculated;
// - component ratios are never assumed: without an established labeled component quantity, no component determination.

// ---------------------------------------------------------------- printed values → intervals
export type Reading = {
  value: number | null; // an exact figure
  lo: number | null; hi: number | null; loOpen: boolean; hiOpen: boolean; // the interval the printed result establishes
  qualifier: string | null; // ">", "≥", "<", "≤", "range", "ND"
  unit: string | null;
  nd: boolean;
};

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const toNum = (s: string) => Number(s.replace(",", "."));
const unitRe = String.raw`\s*(mg|mcg|µg|μg|g|%|iu)?`;

// Reads a printed result. Textual qualifiers ("greater than", "not less than", "at least", "less than or equal to")
// and mathematical ones (> ≥ >= < ≤ <=), ranges ("99.1–99.4%", "between 99.1 and 99.4 %"). Anything else → no reading.
export function readPrinted(printed: string | null | undefined): Reading {
  const none: Reading = { value: null, lo: null, hi: null, loOpen: false, hiOpen: false, qualifier: null, unit: null, nd: false };
  if (!printed) return none;
  const s = printed.normalize("NFKC").replace(/[‐-―−]/g, "-").replace(/\s+/g, " ").trim().replace(/[*†‡§]+$/, "").trim();
  if (/^(nd|not detected|none detected|below detection)\b/i.test(s)) return { ...none, nd: true, qualifier: "ND" };
  const unitOf = (u: string | undefined) => (u ? u.replace("μ", "µ").toLowerCase().replace("mcg", "µg") : null);
  let m = s.match(new RegExp(`^(?:between\\s+)?${NUM}${unitRe}\\s*(?:-|to|and)\\s*${NUM}${unitRe}$`, "i"));
  if (m) {
    const a = toNum(m[1]), b = toNum(m[3]);
    if (a <= b) return { ...none, lo: a, hi: b, qualifier: "range", unit: unitOf(m[4] ?? m[2]) };
  }
  const Q: [RegExp, string][] = [
    [/^(?:>=|≥|not less than|nlt|at least|greater than or equal to|no less than)\s*/i, "≥"],
    [/^(?:<=|≤|not more than|nmt|at most|less than or equal to|no more than)\s*/i, "≤"],
    [/^(?:>|greater than|more than|above)\s*/i, ">"],
    [/^(?:<|less than|below)\s*/i, "<"],
  ];
  for (const [re, q] of Q) {
    const mm = s.match(re);
    if (!mm) continue;
    const rest = s.slice(mm[0].length);
    const n = rest.match(new RegExp(`^${NUM}${unitRe}$`, "i"));
    if (!n) return none;
    const x = toNum(n[1]);
    const unit = unitOf(n[2]);
    if (q === "≥") return { ...none, lo: x, hi: null, qualifier: q, unit };
    if (q === ">") return { ...none, lo: x, hi: null, loOpen: true, qualifier: q, unit };
    if (q === "≤") return { ...none, lo: null, hi: x, qualifier: q, unit };
    return { ...none, lo: null, hi: x, hiOpen: true, qualifier: q, unit };
  }
  m = s.match(new RegExp(`^${NUM}${unitRe}$`, "i"));
  if (m) { const x = toNum(m[1]); return { ...none, value: x, lo: x, hi: x, unit: unitOf(m[2]) }; }
  return none;
}

// Does the printed interval satisfy "≥ min"? met = every value in the interval is ≥ min; not_met = every value is
// below min; otherwise the printed bounds don't establish it → review.
export function againstMinimum(r: Reading, min: number): "met" | "not_met" | "review" {
  if (r.lo === null && r.hi === null) return "review";
  if (r.lo !== null && r.lo >= min) return "met";
  if (r.hi !== null && (r.hi < min || (r.hi === min && r.hiOpen))) return "not_met";
  return "review";
}

// ---------------------------------------------------------------- keys, legacy records, summaries
export const componentKey = (name: string | null | undefined) => (name ?? "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "");

// A record from before the remediation has only the single legacy values. They are read as ONE measurement, flagged as
// legacy; on a blend they are never treated as a complete component measurement (Section 31).
export function purityOf(r: Pick<CoaRecord, "purityData" | "purityResult">): PurityData & { legacy: boolean } {
  if (r.purityData) return { ...r.purityData, legacy: false };
  return {
    measurements: r.purityResult ? [{ id: "legacy-purity", componentKey: null, sample: null, position: 1, printed: r.purityResult, method: null, page: null, source: null, origin: "manual", note: "Recorded before structured purity (single value)." }] : [],
    notPerformed: null,
    located: r.purityResult ? "manual" : "not_located",
    legacy: true,
  };
}

export function quantityOf(r: Pick<CoaRecord, "quantityData" | "quantityResult" | "quantityMg">): QuantityData & { legacy: boolean } {
  if (r.quantityData) return { ...r.quantityData, legacy: false };
  const printed = r.quantityResult ?? (r.quantityMg !== null && r.quantityMg !== undefined ? `${r.quantityMg} mg` : null);
  return {
    components: [],
    measurements: printed ? [{ id: "legacy-quantity", componentKey: null, sample: null, position: 1, printed, method: null, page: null, source: null, origin: "manual", note: "Recorded before structured quantities (single value)." }] : [],
    reportedTotal: null,
    notPerformed: null,
    located: printed ? "manual" : "not_located",
    legacy: true,
  };
}

const label = (m: Measurement, comps: QuantityComponent[] = []) => {
  const c = m.componentKey ? comps.find((x) => x.key === m.componentKey)?.name ?? m.componentKey : null;
  return [c, m.sample].filter(Boolean).join(", ");
};

// The legacy single-value columns, kept in step for every reader that predates the remediation (public projections,
// search): one measurement → exactly as printed; several → each as printed with its component / sample.
export function summary(ms: Measurement[], comps: QuantityComponent[] = []): string | null {
  if (!ms.length) return null;
  if (ms.length === 1 && !ms[0].componentKey && !ms[0].sample) return ms[0].printed;
  return ms.map((m) => (label(m, comps) ? `${label(m, comps)}: ${m.printed}` : m.printed)).join(" · ");
}

// ---------------------------------------------------------------- totals
export type Total = { sample: string | null; mg: number; parts: { componentKey: string; mg: number }[]; calculated: true };

// Combined measured quantity, per sample. Only when: ≥ 2 components; every component of the record has exactly one
// measurement in that sample; every one is an exact figure in mg. A laboratory-printed total is reported separately.
export function totals(q: QuantityData): { totals: Total[]; withheld: string | null } {
  const keys = q.components.map((c) => c.key);
  if (keys.length < 2) return { totals: [], withheld: null };
  const samples = [...new Set(q.measurements.map((m) => m.sample ?? ""))];
  const out: Total[] = [];
  const reasons: string[] = [];
  for (const s of samples) {
    const inS = q.measurements.filter((m) => (m.sample ?? "") === s);
    const parts: Total["parts"] = [];
    let ok = true;
    for (const k of keys) {
      const ms = inS.filter((m) => m.componentKey === k);
      if (ms.length !== 1) { ok = false; reasons.push(ms.length ? `several ${k} results${s ? ` in ${s}` : ""} with no sample association` : `no ${k} result${s ? ` in ${s}` : ""}`); break; }
      const r = readPrinted(ms[0].printed);
      if (r.value === null || (r.unit !== "mg" && r.unit !== null) || r.qualifier) { ok = false; reasons.push(`"${ms[0].printed}" is not an exact figure in mg`); break; }
      if (r.unit === null) { ok = false; reasons.push(`"${ms[0].printed}" has no unit`); break; }
      parts.push({ componentKey: k, mg: r.value });
    }
    if (ok && inS.some((m) => !m.componentKey)) { ok = false; reasons.push("a result without a component"); }
    if (ok) out.push({ sample: s || null, mg: Math.round(parts.reduce((a, p) => a + p.mg, 0) * 1000) / 1000, parts, calculated: true });
  }
  return { totals: out, withheld: out.length ? null : reasons[0] ?? null };
}

// ---------------------------------------------------------------- assessments
export type ItemResult = { measurementId: string; componentKey: string | null; sample: string | null; printed: string; percent: number | null; outcome: "met" | "not_met" | "review"; detail: string };

// The states Section 14 distinguishes (never collapsed): what the quantity record IS, independently of the criterion.
export type QuantityState =
  | "reported" // reported and extracted (or entered) completely
  | "incomplete" // reported, but a part is missing / unreadable
  | "requires_interpretation" // a qualified or non-figure result
  | "missing_labeled_strength" // single compound: the labeled strength isn't established
  | "missing_component_quantity" // blend: a labeled component quantity isn't established
  | "not_located" // nothing located (NOT "not tested")
  | "not_performed"; // the laboratory explicitly printed that it was not performed

export type QuantityAssessment = {
  state: QuantityState;
  status: TestStatus; // VeriCert minimum-content criterion: passed | failed | requires_review | not_performed
  detail: string;
  items: ItemResult[];
  totals: Total[];
  totalWithheld: string | null;
  legacy: boolean;
};

const pct = (n: number) => `${Math.round(n * 10) / 10}%`;

// Revised owner policy (Section 11): minimum 100% of the labeled strength, NO maximum. A product-specific maximum still
// stored from before the policy is reported for the owner's review — never an automatic failure.
export function assessQuantity(q: QuantityData & { legacy?: boolean }, labeled: { single: number | null; isBlend: boolean }, minPercent: number, legacyMax: number | null = null): QuantityAssessment {
  const base = { totals: [] as Total[], totalWithheld: null as string | null, legacy: Boolean(q.legacy), items: [] as ItemResult[] };
  const t = totals(q);
  base.totals = t.totals; base.totalWithheld = t.withheld;
  if (q.notPerformed && !q.measurements.length) return { ...base, state: "not_performed", status: "not_performed", detail: `The laboratory reports: "${q.notPerformed.printed}".` };
  if (!q.measurements.length) {
    return { ...base, state: "not_located", status: "requires_review", detail: "No measured quantity recorded — not located by extraction. Check the PDF and enter it; if the laboratory states it was not tested, record that statement." };
  }
  const unreadable = q.measurements.filter((m) => readPrinted(m.printed).lo === null && readPrinted(m.printed).hi === null);
  // Components: a blend's measurements need their component; a single compound's are the product's.
  const comps = q.components;
  const blend = labeled.isBlend || comps.length > 1;
  if (q.legacy && blend) {
    return { ...base, state: "incomplete", status: "requires_review", detail: `A single quantity ("${q.measurements[0].printed}") recorded before component quantities existed, on a blend — it is not a complete component measurement. Enter each component's measured quantity from the PDF.` };
  }
  const items: ItemResult[] = [];
  const missingLabel: string[] = [];
  const blendWithoutComponent = blend && q.measurements.some((m) => !m.componentKey);
  for (const m of q.measurements) {
    const r = readPrinted(m.printed);
    const comp = m.componentKey ? comps.find((c) => c.key === m.componentKey) : null;
    const lbl = blend ? comp?.labeledMg ?? null : labeled.single ?? comp?.labeledMg ?? null;
    const who = [comp?.name ?? (blend ? "unassigned component" : null), m.sample].filter(Boolean).join(", ") || "measurement";
    if (lbl === null) {
      missingLabel.push(comp?.name ?? who);
      items.push({ measurementId: m.id, componentKey: m.componentKey, sample: m.sample, printed: m.printed, percent: null, outcome: "review", detail: `${who}: ${m.printed} — labeled quantity not established` });
      continue;
    }
    if (r.unit && r.unit !== "mg") {
      items.push({ measurementId: m.id, componentKey: m.componentKey, sample: m.sample, printed: m.printed, percent: null, outcome: "review", detail: `${who}: ${m.printed} — not in mg` });
      continue;
    }
    // Remediation final corrections (Section 4): a figure printed with no unit is never assumed to be mg (it could be µg,
    // or a percentage); the administrator confirms it from the PDF (e.g. a "Result (mg)" column) and enters it with its unit.
    if (!r.unit && (r.lo !== null || r.hi !== null)) {
      items.push({ measurementId: m.id, componentKey: m.componentKey, sample: m.sample, printed: m.printed, percent: null, outcome: "review", detail: `${who}: ${m.printed} — no unit printed with the figure; confirm the unit from the PDF` });
      continue;
    }
    // Interval as a percentage of the labeled quantity.
    const scale = (x: number | null) => (x === null ? null : (x / lbl) * 100);
    const rp = { ...r, lo: scale(r.lo), hi: scale(r.hi) };
    const outcome = againstMinimum(rp, minPercent);
    const p = r.value !== null ? scale(r.value) : null;
    const over = legacyMax !== null && rp.lo !== null && rp.lo > legacyMax;
    items.push({
      measurementId: m.id, componentKey: m.componentKey, sample: m.sample, printed: m.printed, percent: p,
      outcome: over && outcome === "met" ? "review" : outcome,
      detail: `${who}: ${m.printed}${p !== null ? ` = ${pct(p)}` : ""} of ${lbl} mg — ${outcome === "met" ? `meets the ${minPercent}% minimum` : outcome === "not_met" ? `below the ${minPercent}% minimum` : "the printed bounds don't establish it"}${over ? `; above the product-specific maximum ${legacyMax}% set before the minimum-only policy (owner review — not a failure)` : ""}`,
    });
  }
  base.items = items;
  const comp_missing = blend && comps.length > 0 && comps.some((c) => !q.measurements.some((m) => m.componentKey === c.key));
  const failed = items.filter((i) => i.outcome === "not_met");
  // A failing item is a determination even when other parts still need review: an underfilled component or vial is never
  // concealed by anything else.
  if (failed.length) return { ...base, state: comp_missing ? "incomplete" : "reported", status: "failed", detail: `${failed.length === 1 ? "1 result is" : `${failed.length} results are`} below the minimum — ${failed.map((f) => f.detail).join("; ")}.` };
  if (unreadable.length) return { ...base, state: "requires_interpretation", status: "requires_review", detail: `Not read as a figure: ${unreadable.map((m) => `"${m.printed}"`).join(", ")} — interpret it from the PDF.` };
  if (blendWithoutComponent) return { ...base, state: "incomplete", status: "requires_review", detail: "A blend result has no component — assign each measurement to its component." };
  if (comp_missing) return { ...base, state: "incomplete", status: "requires_review", detail: `No measured quantity for ${comps.filter((c) => !q.measurements.some((m) => m.componentKey === c.key)).map((c) => c.name).join(", ")}.` };
  if (missingLabel.length) {
    const state: QuantityState = blend ? "missing_component_quantity" : "missing_labeled_strength";
    return { ...base, state, status: "requires_review", detail: blend
      ? `Measured: ${q.measurements.map((m) => `${comps.find((c) => c.key === m.componentKey)?.name ?? "?"}${m.sample ? ` (${m.sample})` : ""} ${m.printed}`).join(", ")}. The labeled quantity of ${[...new Set(missingLabel)].join(", ")} isn't established (no catalog composition for this strength, or no strength selected) — no component determination is made, and no ratio is assumed.`
      : `Measured ${q.measurements.map((m) => m.printed).join(", ")}; the labeled strength isn't established — choose the strength.` };
  }
  const review = items.filter((i) => i.outcome === "review");
  if (review.length) return { ...base, state: r_state(items), status: "requires_review", detail: review.map((i) => i.detail).join("; ") + "." };
  return { ...base, state: "reported", status: "passed", detail: `Every ${blend ? "component" : "measurement"}${q.measurements.some((m) => m.sample) ? " in every sample" : ""} meets the ${minPercent}% minimum — ${items.map((i) => i.detail.replace(/ — meets.*$/, "")).join("; ")}.` };
}
const r_state = (items: ItemResult[]): QuantityState => (items.some((i) => i.outcome === "review") ? "requires_interpretation" : "reported");

export type PurityAssessment = { status: TestStatus; detail: string; items: ItemResult[]; combinedBlend: boolean; legacy: boolean };

// Chromatographic purity against the minimum, every reported sample on its own. A blend's single result is the COMBINED
// chromatographic purity — never presented as each component's purity.
export function assessPurity(p: PurityData & { legacy?: boolean }, min: number, isBlend: boolean): PurityAssessment {
  const legacy = Boolean(p.legacy);
  if (p.notPerformed && !p.measurements.length) return { status: "not_performed", detail: `The laboratory reports: "${p.notPerformed.printed}".`, items: [], combinedBlend: false, legacy };
  if (!p.measurements.length) return { status: "requires_review", detail: `No purity result recorded — not located by extraction. Check the PDF (required ≥ ${min}%).`, items: [], combinedBlend: false, legacy };
  const items: ItemResult[] = p.measurements.map((m) => {
    const r = readPrinted(m.printed);
    const who = [m.componentKey, m.sample].filter(Boolean).join(", ");
    const bad = r.unit !== null && r.unit !== "%";
    const outcome = bad ? "review" : againstMinimum(r, min);
    const how = r.qualifier && r.qualifier !== "range" ? ` (qualified result: ${r.qualifier} ${r.lo ?? r.hi}%, not an exact figure)` : r.qualifier === "range" ? " (a printed range)" : "";
    return {
      measurementId: m.id, componentKey: m.componentKey, sample: m.sample, printed: m.printed, percent: r.value, outcome,
      detail: `${who ? `${who}: ` : ""}"${m.printed}"${how} — ${outcome === "met" ? `meets ≥ ${min}%` : outcome === "not_met" ? `below ${min}%` : `the printed bounds don't establish ≥ ${min}%`}`,
    };
  });
  const combinedBlend = isBlend && p.measurements.every((m) => !m.componentKey);
  const failed = items.filter((i) => i.outcome === "not_met");
  const review = items.filter((i) => i.outcome === "review");
  const suffix = combinedBlend ? " Combined chromatographic purity of the blend — not each component's purity." : "";
  if (failed.length) return { status: "failed", detail: failed.map((i) => i.detail).join("; ") + "." + suffix, items, combinedBlend, legacy };
  if (review.length) return { status: "requires_review", detail: review.map((i) => i.detail).join("; ") + "." + suffix, items, combinedBlend, legacy };
  return { status: "passed", detail: items.map((i) => i.detail).join("; ") + "." + suffix, items, combinedBlend, legacy };
}
