import { definitionById, matchTestName, normName, type Library } from "./library";
import type { Line } from "./layout";

// Structured reading of a laboratory report (Phase 1 Remediation, Checkpoint 4). Pure; client-safe.
//
// Reads, from reconstructed lines (lib/coa/layout.ts), on EVERY page:
// - results tables ("Test | Method | [Specification] | Result | [Status]", or one result column per sample: "Vial 1 |
//   Vial 2 | …"), including continuation lines (a second blend component printed under the first);
// - analyte sub-tables ("Analyte | LOQ (ppm) | Result") under a finding (heavy metals, solvents, counterions…);
// - "Name (method): result" finding lines;
// - dates under the issue / release / report vocabulary and the testing vocabulary, every candidate kept;
// - footnotes ("* …") attached to the result that carries the marker.
// It proposes; it decides nothing. Every item carries the exact line it was read from and its page, and still passes
// the grounding gate (lib/coa/extract.ts applyGate). It never computes, averages or completes a value, never turns a
// column position into a sample identifier unless the column header prints one, and never reads a header block,
// address, accreditation line, run identifier or page footer as a result (they are outside a results table, or match
// no testing definition).

export type Provenance = { page: number; source: string };
export type SDate = Provenance & { field: "issuedOn" | "testedOn"; label: string; printed: string };
export type SMeasure = Provenance & { component: string | null; sample: string | null; position: number; printed: string; method: string | null; review?: boolean; note?: string };
export type SAnalyte = Provenance & { name: string; result: string | null; unit: string | null; loq: string | null; lod: string | null; limit: string | null; status: string | null; sample: string | null; method: string | null };
export type SFinding = Provenance & {
  definitionId: string | null; name: string; method: string | null; result: string | null; limit: string | null; status: string | null;
  sample: string | null; footnote: string | null; analytes: SAnalyte[];
};
export type SStatement = Provenance & { printed: string };
export type Structured = {
  dates: SDate[];
  purity: SMeasure[];
  purityNotPerformed: SStatement | null;
  quantity: SMeasure[];
  quantityTotal: SStatement | null;
  quantityNotPerformed: SStatement | null;
  appearance: SStatement | null;
  findings: SFinding[];
  unrecognized: { name: string; result: string | null; page: number; source: string }[];
};

const NOT_PERFORMED = /^(not tested|not performed|n\/?a|not applicable|not requested|not analy[sz]ed)\b/i;
const FOOTNOTE_MARK = /([*†‡§]+)\s*$/;
const PAGE_FURNITURE = /^(page\s+\d+(\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i;

// ---------------------------------------------------------------- header recognition
type Role = "name" | "method" | "limit" | "result" | "sample" | "status" | "unit";
const ROLE: [Role, RegExp][] = [
  ["name", /^(tests?|analys[ie]s|parameters?|assays?|test\s*name|tests?\s*performed|test\s*description)$/i],
  ["method", /^(methods?|methodology|technique|test\s*method)$/i],
  ["limit", /^(spec(ification)?s?|limits?|acceptance(\s*criteria)?|criteria|requirements?)$/i],
  ["result", /^(results?|reported\s*results?|values?|findings?|observed)$/i],
  ["sample", /^((vial|sample|replicate|rep|lot)\s*#?\s*\d+|vial\s*[a-z])$/i],
  ["status", /^(status|conclusion|outcome|pass\s*\/\s*fail|verdict)$/i],
  ["unit", /^units?$/i],
];
type ACol = "name" | "loq" | "lod" | "limit" | "result" | "unit" | "status" | "sample" | "method";
const AROLE: [ACol, RegExp][] = [
  ["name", /^(analytes?|elements?|metals?|solvents?|counter-?ions?|organisms?|impurit(y|ies)|compounds?|components?|substances?|residual\s*solvents?)$/i],
  ["loq", /^(loq|limit\s*of\s*quantitation|limit\s*of\s*quantification|lloq|rl|reporting\s*limit)\b/i],
  ["lod", /^(lod|limit\s*of\s*detection|mdl)\b/i],
  ["limit", /^(spec(ification)?s?|limits?|acceptance(\s*criteria)?|criteria|action\s*limit|usp\s*limit)\b/i],
  ["result", /^(results?|value|amount|concentration|found)\b/i],
  ["unit", /^units?$/i],
  ["status", /^(status|conclusion|pass\s*\/\s*fail)$/i],
  ["sample", /^((vial|sample|replicate)\s*#?\s*\d+)$/i],
  ["method", /^(methods?|technique)$/i],
];
const unitOf = (header: string) => header.match(/\(([^)]+)\)/)?.[1]?.trim() ?? null;
const bare = (header: string) => header.replace(/\([^)]*\)/g, "").replace(/[:#]/g, "").trim();

type Col = { role: string; x: number; header: string; unit: string | null };
type Table = { cols: Col[]; positional: boolean };

function headerOf(line: Line, roles: [string, RegExp][], need: string[], needAny: string[]): Table | null {
  const cols: Col[] = [];
  for (const c of line.cells) {
    const role = roles.find(([, re]) => re.test(bare(c.text)))?.[0];
    if (!role) return null; // a header line consists of headers only
    cols.push({ role, x: c.x, header: c.text, unit: unitOf(c.text) });
  }
  if (!need.every((r) => cols.some((c) => c.role === r))) return null;
  if (!needAny.some((r) => cols.some((c) => c.role === r))) return null;
  return { cols, positional: line.positional };
}
const testHeader = (l: Line) => headerOf(l, ROLE, ["name"], ["result", "sample"]);
const analyteHeader = (l: Line) => headerOf(l, AROLE, ["name"], ["result", "sample"]);

// Assigns a line's cells to the table's columns: by position (the column whose header starts nearest at or before the
// cell, with a small tolerance) or, for text lines, by column index.
function assign(line: Line, t: Table): Map<number, string> {
  const out = new Map<number, string>();
  for (const cell of line.cells) {
    let idx = -1;
    if (t.positional && line.positional) {
      for (let i = 0; i < t.cols.length; i++) if (cell.x >= t.cols[i].x - 12) idx = i;
      if (idx < 0) idx = 0;
    } else {
      idx = Math.round(cell.x);
      if (idx >= t.cols.length) idx = t.cols.length - 1;
    }
    out.set(idx, out.has(idx) ? `${out.get(idx)} ${cell.text}` : cell.text);
  }
  return out;
}

// "CJC-1295 no DAC: 11.98 mg Ipamorelin: 18.79 mg" → named parts; "11.05 mg" → one unnamed part.
const NAMED = /([A-Za-z][A-Za-z0-9 .,'()/\-+]*?)\s*:\s*((?:[<>≤≥]=?|<=|>=)?\s*\d+(?:\.\d+)?\s*(?:mg|mcg|µg|μg|g|%|iu)?|nd|not\s+detected)(?=\s|$)/gi;
function splitParts(cell: string): { component: string | null; printed: string }[] {
  const named = [...cell.matchAll(NAMED)].map((m) => ({ component: m[1].trim(), printed: m[2].trim() }));
  if (named.length) return named;
  return [{ component: null, printed: cell.trim() }];
}

// ---------------------------------------------------------------- dates
const ISSUE_LABEL = /^(date\s*(?:of\s*)?(?:issue|issued|release|released|report|reported)|(?:issue|issued|release|released|report|reported)\s*(?:date|on)|date\s*(?:issued|released|reported))$/i;
const TEST_LABEL = /^(date\s*(?:of\s*)?(?:test|tested|testing|analysis|analy[sz]ed)|(?:test|tested|testing|analysis)\s*(?:date|on)|date\s*(?:tested|analy[sz]ed))$/i;
export const DATE_TOKEN = /(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?,?\s+\d{4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})/;

function dates(lines: Line[]): SDate[] {
  const out: SDate[] = [];
  const consider = (labelText: string, valueText: string | null, line: Line, i: number) => {
    const label = labelText.replace(/[:#\s]+$/, "").trim();
    const field = ISSUE_LABEL.test(label) ? "issuedOn" : TEST_LABEL.test(label) ? "testedOn" : null;
    if (!field) return;
    let tok = valueText?.match(DATE_TOKEN)?.[1] ?? null;
    let source = line.text;
    let page = line.page;
    // "Date Reported:" with its date on one of the next lines.
    if (!tok && !(valueText ?? "").trim()) {
      for (const next of lines.slice(i + 1, i + 13)) {
        const d = next.text.match(DATE_TOKEN);
        if (d) { tok = d[1]; source = next.text; page = next.page; break; }
      }
    }
    if (tok) out.push({ field, label, printed: tok.trim(), page, source });
  };
  lines.forEach((line, i) => {
    line.cells.forEach((cell, ci) => {
      const inline = cell.text.match(/^(.{4,40}?)\s*[:#]\s*(.*)$/);
      if (inline) consider(inline[1], inline[2] || line.cells[ci + 1]?.text || "", line, i);
      else if (ISSUE_LABEL.test(cell.text.trim()) || TEST_LABEL.test(cell.text.trim())) consider(cell.text, line.cells[ci + 1]?.text ?? "", line, i);
    });
  });
  return out;
}

// ---------------------------------------------------------------- the reader
export function readStructured(lines: Line[], lib: Library): Structured {
  const s: Structured = { dates: dates(lines), purity: [], purityNotPerformed: null, quantity: [], quantityTotal: null, quantityNotPerformed: null, appearance: null, findings: [], unrecognized: [] };
  // Footnotes per page: marker → text.
  const notes = new Map<string, string>();
  for (const l of lines) {
    const m = l.text.match(/^([*†‡§]+)\s*(.+)$/);
    if (m) notes.set(`${l.page}:${m[1]}`, m[2].trim());
  }
  const footnoteFor = (page: number, printed: string | null) => {
    const m = printed?.match(FOOTNOTE_MARK);
    return m ? notes.get(`${page}:${m[1]}`) ?? null : null;
  };

  let table: Table | null = null;
  let carry: Table | null = null; // the last table's columns, for a table continued on the next page without a header
  let atable: Table | null = null; // analyte sub-table
  let section: SFinding | null = null; // the finding analyte rows belong to
  // Remediation final corrections (Section 8): an analyte panel that runs onto the next page. When a page ends inside a
  // finding's analyte table and the next page repeats the analyte header before any other table or finding, the rows
  // continue that finding (labs repeat the column header, not the test name). Before this, those rows were lost silently.
  let carrySection: SFinding | null = null;
  let panelAtFooter: SFinding | null = null; // the panel open when this page's footer ("Page 1 of 3") was reached
  let carryAtable: Table | null = null; // …and its analyte columns
  let atableAtFooter: Table | null = null;
  // An analyte header that belongs to no recognised test: its rows are reported as unrecognised (visible for review),
  // never dropped.
  let orphanAnalytes = false;
  let last: { kind: "purity" | "quantity" | "finding"; method: string | null; samples: (string | null)[]; finding?: SFinding } | null = null;
  let page = 0;

  const addMeasures = (kind: "purity" | "quantity", values: { col: number; text: string }[], t: Table, method: string | null, line: Line) => {
    const list = kind === "purity" ? s.purity : s.quantity;
    for (const { col, text } of values) {
      const header = t.cols[col];
      const sample = header?.role === "sample" ? header.header.trim() : null;
      if (NOT_PERFORMED.test(text)) {
        const st = { printed: text, page: line.page, source: line.text };
        if (kind === "purity") s.purityNotPerformed = st; else s.quantityNotPerformed = st;
        continue;
      }
      for (const part of splitParts(text)) {
        if (part.component && /^total\b/i.test(part.component)) { if (kind === "quantity") s.quantityTotal = { printed: part.printed, page: line.page, source: line.text }; continue; }
        const readable = /\d/.test(part.printed);
        list.push({
          component: part.component, sample, position: list.length + 1, printed: part.printed, method, page: line.page, source: line.text,
          ...(readable ? {} : { review: true, note: "Not read as a figure — check the PDF." }),
        });
      }
    }
  };

  const findingFrom = (name: string, defId: string | null, method: string | null, result: string | null, limit: string | null, status: string | null, sample: string | null, line: Line): SFinding => ({
    definitionId: defId, name, method, result, limit, status, sample, footnote: footnoteFor(line.page, result), analytes: [], page: line.page, source: line.text,
  });

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.page !== page) {
      page = line.page;
      if (table) carry = table;
      const open: boolean = atable !== null && section !== null;
      carrySection = open ? section : panelAtFooter;
      carryAtable = open ? atable : atableAtFooter;
      panelAtFooter = null; atableAtFooter = null;
      table = null; atable = null; section = null; last = null; orphanAnalytes = false;
    }
    if (/^[*†‡§]/.test(line.text)) continue; // a footnote
    if (PAGE_FURNITURE.test(line.cells[0]?.text ?? "")) { if (atable && section) { panelAtFooter = section; atableAtFooter = atable; } table = null; atable = null; continue; }

    const th = testHeader(line);
    if (th) { table = th; atable = null; section = null; last = null; carrySection = null; carryAtable = null; orphanAnalytes = false; continue; }
    const ah = analyteHeader(line);
    if (ah) {
      atable = ah;
      orphanAnalytes = false;
      // The analytes belong to the finding row just above (a section row: name + method, no result), or to a title line
      // a few lines up naming an analyte-type test ("Heavy Metals (ICP-MS)"). Otherwise: an unrecognised group.
      if (!section) {
        for (const prev of lines.slice(Math.max(0, i - 3), i).reverse()) {
          const mm = matchTestName(lib, prev.cells[0]?.text ?? "");
          const def = mm && !mm.dedicated ? definitionById(lib, mm.id) : null;
          if (def && prev.page === line.page) {
            section = findingFrom(prev.cells[0].text, def.id, prev.cells[1]?.text ?? null, null, null, null, null, prev);
            s.findings.push(section);
            break;
          }
        }
        if (!section && carrySection) section = carrySection; // the previous page's panel, continued
        if (!section) orphanAnalytes = true;
      }
      carrySection = null; carryAtable = null;
      continue;
    }

    // Analyte rows under a header that belongs to no recognised test: shown for review, never dropped.
    if (atable && !section && orphanAnalytes) {
      const row = assign(line, atable);
      const k = (role: ACol) => atable!.cols.findIndex((c) => c.role === role);
      const name = k("name") >= 0 ? row.get(k("name")) ?? null : null;
      const result = k("result") >= 0 ? row.get(k("result")) ?? null : null;
      if (name && result && !PAGE_FURNITURE.test(name) && !testHeader(line) && !matchTestName(lib, name)) {
        s.unrecognized.push({ name, result, page: line.page, source: line.text }); // the printed name (must stay grounded)
        continue;
      }
      atable = null; orphanAnalytes = false;
    }

    // A panel continued on the next page WITHOUT its analyte header: the rows can't safely be attached (page headers sit
    // in the same columns), so rows that fit the carried columns — with a numeric LOQ when the panel has one — are shown
    // as unrecognised for review on their page, never dropped.
    if (!atable && carrySection && carryAtable) {
      const row = assign(line, carryAtable);
      const k = (role: ACol) => carryAtable!.cols.findIndex((c) => c.role === role);
      const name = k("name") >= 0 ? row.get(k("name")) ?? null : null;
      const result = k("result") >= 0 ? row.get(k("result")) ?? null : null;
      const loq = k("loq") >= 0 ? row.get(k("loq")) ?? null : null;
      if (name && result && (k("loq") < 0 || (loq && /^[<>≤≥]?\s*\d/.test(loq))) && !PAGE_FURNITURE.test(name) && !matchTestName(lib, name)) {
        s.unrecognized.push({ name, result, page: line.page, source: line.text });
        continue;
      }
    }

    // Analyte rows.
    if (atable && section) {
      const row = assign(line, atable);
      const get = (role: ACol) => { const k = atable!.cols.findIndex((c) => c.role === role); return k >= 0 ? row.get(k) ?? null : null; };
      const name = get("name");
      const result = get("result") ?? (atable.cols.some((c) => c.role === "sample") ? [...row.entries()].filter(([k]) => atable!.cols[k]?.role === "sample").map(([, v]) => v).join(" ") || null : null);
      const loq = get("loq"), lod = get("lod");
      const numericish = (v: string | null) => v === null || /^[<>≤≥]?\s*\d/.test(v);
      const asTest = name ? matchTestName(lib, name) : null;
      const sectionDef = definitionById(lib, section.definitionId);
      const knownAnalyte = name && sectionDef?.knownAnalytes?.some((a) => normName(a) === normName(name));
      if (name && result && numericish(loq) && numericish(lod) && (!asTest || knownAnalyte) && !PAGE_FURNITURE.test(name)) {
        const resultCol = atable.cols.find((c) => c.role === "result");
        section.analytes.push({
          name, result, loq, lod, limit: get("limit"), status: get("status"), sample: null, method: get("method") ?? section.method,
          unit: get("unit") ?? resultCol?.unit ?? atable.cols.find((c) => c.role === "loq")?.unit ?? null, page: line.page, source: line.text,
        });
        continue;
      }
      atable = null; section = null; // not an analyte row: back to the results table (if any)
    }

    // A table continued on a new page without its header: re-activate the previous columns for a recognised row.
    if (!table && carry && line.cells.length > 1 && matchTestName(lib, line.cells[0].text)) table = carry;

    if (!table) {
      // "Name (method): result" lines outside a table.
      const m = line.cells.length <= 2 ? line.text.replace(/\s*\|\s*/, " ").match(/^([A-Za-z][^:|]{1,60}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/) : null;
      if (m) {
        const mm = matchTestName(lib, m[1]);
        if (mm && !mm.dedicated) {
          const def = definitionById(lib, mm.id);
          if (def?.dedicated === "appearance") { s.appearance ??= { printed: m[3].trim(), page: line.page, source: line.text }; continue; }
          if (def && !s.findings.some((f) => f.definitionId === def.id && f.method === (m[2]?.trim() || null))) {
            // A trailing "Limit/Specification: …" part on the same line is the limit, not the result.
            const [res, lim] = m[3].split(/\s*[;,]?\s*(?:limit|specification|spec|acceptance criteria)\s*:\s*/i);
            s.findings.push(findingFrom(m[1].trim(), def.id, m[2]?.trim() || null, res.trim(), lim?.trim() || null, null, null, line));
          }
        }
      }
      continue;
    }

    const row = assign(line, table);
    const colOf = (role: Role) => table!.cols.findIndex((c) => c.role === role);
    const at = (role: Role) => { const k = colOf(role); return k >= 0 ? row.get(k) ?? null : null; };
    const name = at("name");
    const resultCols = table.cols.map((c, k) => ({ c, k })).filter(({ c }) => c.role === "result" || c.role === "sample");
    const values = resultCols.map(({ k }) => ({ col: k, text: row.get(k) ?? "" })).filter((v) => v.text.trim());

    if (!name) {
      // A continuation line: values under the result column(s) only — they belong to the row above.
      if (!values.length || !last) continue;
      if (last.kind === "finding" && last.finding) {
        last.finding.result = [last.finding.result, ...values.map((v) => v.text)].filter(Boolean).join(" ");
        last.finding.source = `${last.finding.source}\n${line.text}`;
      } else if (last.kind !== "finding") addMeasures(last.kind, values, table, last.method, line);
      continue;
    }
    const mm = matchTestName(lib, name);
    if (!mm) {
      if (values.length && !PAGE_FURNITURE.test(name)) s.unrecognized.push({ name, result: values.map((v) => v.text).join(" · "), page: line.page, source: line.text });
      else { table = null; } // a line that isn't part of the table (a run identifier, a heading…) ends it
      last = null;
      continue;
    }
    const method = at("method");
    if (mm.dedicated) {
      addMeasures(mm.dedicated, values, table, method, line);
      last = { kind: mm.dedicated, method, samples: values.map((v) => table!.cols[v.col]?.role === "sample" ? table!.cols[v.col].header : null) };
      continue;
    }
    const def = definitionById(lib, mm.id);
    if (def?.dedicated === "appearance") {
      if (values.length) s.appearance ??= { printed: values.map((v) => v.text).join(" "), page: line.page, source: line.text };
      last = null;
      continue;
    }
    if (!values.length) {
      // A section row ("Heavy Metals | ICP-MS"): its analytes follow under an analyte header.
      section = findingFrom(name, mm.id, method, null, at("limit"), at("status"), null, line);
      s.findings.push(section);
      last = { kind: "finding", method, samples: [], finding: section };
      continue;
    }
    section = null;
    for (const v of values) {
      const header = table.cols[v.col];
      const f = findingFrom(name, mm.id, method, v.text, at("limit"), at("status"), header.role === "sample" ? header.header : null, line);
      s.findings.push(f);
      last = { kind: "finding", method, samples: [], finding: f };
    }
  }
  return s;
}
