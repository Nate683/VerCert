// Reconstructs the visual lines and columns of a PDF page (Phase 1 Remediation, Checkpoint 4). Pure; server/client-safe.
//
// Why: PDF.js's plain text (unpdf extractText) joins the items of a line with nothing — at most one space for a column
// gap — so "Test   Method   Result" arrives as "Test Method Result" and a table can't be read (the root cause of the
// unpopulated findings). PDF.js also reports where every text item sits (x, y, width); these functions group items into
// lines by their baseline and split a line into cells wherever the horizontal gap is wider than a word space.
// The same Line shape is produced from plain text ("[Page N]" markers; "|", TAB or 3+ spaces between cells), so
// stored text layers and text fixtures are read by exactly the same table logic.

export type Cell = { x: number; end: number; text: string };
export type Line = { page: number; y: number | null; cells: Cell[]; text: string; positional: boolean };
export type PdfItem = { str: string; x: number; y: number; width: number; height?: number; fontSize?: number };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
export const lineText = (cells: Cell[]) => cells.map((c) => c.text).join(" | ");

// Positional lines from PDF.js text items (one array per page, page 1 first).
export function linesFromItems(pages: PdfItem[][]): Line[] {
  const out: Line[] = [];
  pages.forEach((items, pi) => {
    const usable = items.filter((it) => it.str && it.str.trim() && Number.isFinite(it.x) && Number.isFinite(it.y));
    // Top of the page first (PDF y grows upwards), then left to right.
    usable.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: { y: number; size: number; items: PdfItem[] }[] = [];
    for (const it of usable) {
      const size = it.fontSize || it.height || 9;
      const row = rows.find((r) => Math.abs(r.y - it.y) <= Math.max(2, 0.4 * Math.min(size, r.size)));
      if (row) row.items.push(it);
      else rows.push({ y: it.y, size, items: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      const cells: Cell[] = [];
      for (const it of row.items) {
        const size = it.fontSize || it.height || 9;
        const prev = cells[cells.length - 1];
        // A gap wider than ~0.9 em (a word space is ~0.28 em) starts a new cell.
        if (prev && it.x - prev.end <= Math.max(6, 0.9 * size)) {
          const joiner = it.x - prev.end > 0.15 * size && !prev.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "";
          prev.text = clean(prev.text + joiner + it.str);
          prev.end = Math.max(prev.end, it.x + (it.width || 0));
        } else {
          cells.push({ x: it.x, end: it.x + (it.width || 0), text: clean(it.str) });
        }
      }
      const kept = cells.filter((c) => c.text);
      // Remediation final corrections: a row printed as ONE text run with literal "|" separators ("Sterility | USP <71>
      // | Pass") has no column gaps to split on — read it exactly as the text layer is (column index as x), so its table
      // isn't lost (found by the Phase 1 API suite on the final build: every such finding was dropped silently).
      if (kept.length === 1 && kept[0].text.includes("|")) {
        const asText = linesFromText(kept[0].text)[0];
        if (asText && asText.cells.length > 1) { out.push({ ...asText, page: pi + 1, y: row.y }); continue; }
      }
      if (kept.length) out.push({ page: pi + 1, y: row.y, cells: kept, text: lineText(kept), positional: true });
    }
  });
  return out;
}

// Lines from a text layer. Cells: "|" separated (empty cells kept, so column positions survive), else TAB or 3+ spaces;
// the cell's x is its column index.
export function linesFromText(text: string): Line[] {
  const out: Line[] = [];
  let page = 1;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.trim().match(/^\[Page (\d+)\]$/);
    if (m) { page = Number(m[1]); continue; }
    if (!raw.trim()) continue;
    let parts: string[];
    if (raw.includes("|")) parts = raw.split("|").map(clean);
    else parts = raw.split(/\t+|\s{3,}/).map(clean);
    // Drop empty edge cells ("| a | b |"), keep empty middle cells (a missing column value).
    while (parts.length && !parts[0]) parts.shift();
    const lead = raw.includes("|") ? raw.split("|").findIndex((p) => clean(p)) : 0;
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    if (!parts.length) continue;
    const cells = parts.map((t, i) => ({ x: i + Math.max(0, lead), end: i + Math.max(0, lead), text: t }));
    out.push({ page, y: null, cells, text: raw.trim(), positional: false });
  }
  return out;
}

// The page-marked text rendering of positional lines (cells joined with " | "): a deterministic copy of what the
// table reader saw, used as grounding text and as provenance.
export function layoutText(lines: Line[]): string {
  const out: string[] = [];
  let page = 0;
  for (const l of lines) {
    if (l.page !== page) { if (page) out.push(""); out.push(`[Page ${l.page}]`); page = l.page; }
    out.push(l.text);
  }
  return out.join("\n");
}
