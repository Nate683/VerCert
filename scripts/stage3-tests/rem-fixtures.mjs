// LOCAL TEST HELPER — Phase 1 Remediation. REPRESENTATIVE FIXTURES, NOT LABORATORY DOCUMENTS.
//
// The two audit PDFs (KPV report V260211-4 016; CJC-1295 no DAC/Ipamorelin report V260902-51 002) are NOT present in any
// local fixture location, so these fixtures are CONSTRUCTED from the audit-derived values in the assignment (Sections
// 3, 20, 21). Their layout (labels, column positions, header wording, footnote wording, run identifiers, address,
// accreditation line) is an assumption of what a multi-page laboratory COA looks like — it is NOT the real Vanguard layout.
// Results obtained with them are "representative-fixture extraction", never "exact-PDF verification".
//
// positionedPdf(): a valid multi-page PDF whose text items sit at real x/y positions (one text object per table cell),
// so PDF.js (unpdf) sees genuine columns and line breaks the way it does for a typeset report. Helvetica, WinAnsi.

const WIN = { "–": 0x96, "—": 0x97, "’": 0x92, "µ": 0xb5, "°": 0xb0 };
const enc = (s) => {
  let out = "";
  for (const ch of s) {
    const code = WIN[ch] ?? ch.charCodeAt(0);
    if (code < 0x20 || code > 0xff) { out += "?"; continue; }
    const c = String.fromCharCode(code);
    out += c === "\\" ? "\\\\" : c === "(" ? "\\(" : c === ")" ? "\\)" : code > 0x7e ? `\\${code.toString(8).padStart(3, "0")}` : c;
  }
  return out;
};

// pages: array of pages; a page is an array of rows; a row is an array of [x, text] cells, or { gap: n } (extra space).
export function positionedPdf(pages, marker = "") {
  const contents = pages.map((rows, pi) => {
    let y = 760;
    const parts = [];
    for (const row of rows) {
      if (row && !Array.isArray(row) && row.gap) { y -= row.gap; continue; }
      for (const [x, text, size = 9] of row) parts.push(`BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${enc(text)}) Tj ET`);
      y -= 14;
    }
    parts.push(`BT /F1 7 Tf 1 0 0 1 40 40 Tm (${enc(`Page ${pi + 1} of ${pages.length}`)}) Tj ET`);
    parts.push(`BT /F1 7 Tf 1 0 0 1 300 40 Tm (${enc(`REPRESENTATIVE TEST FIXTURE - not a laboratory document${marker ? ` - ${marker}` : ""}`)}) Tj ET`);
    return parts.join("\n");
  });
  const n = pages.length;
  // 1 catalog, 2 pages, 3 font, then per page: page object, content object.
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${n} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  contents.forEach((c, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(c, "latin1")} >>\nstream\n${c}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((o, i) => { offsets.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// The repeated page header (every page), with deliberate traps: an address with numbers, an accreditation number.
// Report number and release date on their own rows (the owner's audit: the report number WAS extracted). The variant
// with both on one row (sameRowHeader) is a separate robustness fixture.
let sameRowHeader = false;
export const setSameRowHeader = (on) => { sameRowHeader = on; };
const header = (reportNo, released) => [
  [[40, "Vanguard Laboratory", 12], [400, "CERTIFICATE OF ANALYSIS", 10]],
  [[40, "4100 Example Research Pkwy, Suite 210, Example City, ST 00000"]],
  [[40, "ISO/IEC 17025:2017 Accredited - A2LA Certificate #6377.01"]],
  { gap: 6 },
  ...(sameRowHeader
    ? [[[40, "Report #:"], [120, reportNo], [330, "Date Released:"], [420, released]]]
    : [[[40, "Report #:"], [120, reportNo]], [[40, "Date Released:"], [120, released]]]),
];

// ---------------------------------------------------------------- Test Certificate B — CJC-1295 no DAC / Ipamorelin
export const certBPages = () => [
  [
    ...header("V260902-51 002", "9/25/2026"),
    [[40, "Issued For:"], [120, "Licensed Peptides"]],
    [[40, "Sample:"], [120, "CJC-1295 no DAC/Ipamorelin"]],
    [[40, "Lot #:"], [120, "Blue Cap"]],
    [[40, "Amount:"], [120, "20 mg"]],
    { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]],
    [[40, "Identity"], [200, "HPLC-UV/VIS"], [330, "Pass – Matches Ref. Standard"]],
    [[40, "Purity"], [200, "HPLC-UV/VIS"], [330, ">99.50%"]],
    [[40, "Quantity"], [200, "HPLC-UV/VIS"], [330, "CJC-1295 no DAC: 11.98 mg"]],
    [[330, "Ipamorelin: 18.79 mg"]],
    { gap: 16 },
    [[40, "HPLC Run ID: 250923-0457    Instrument: LC-07"]],
  ],
  [
    ...header("V260902-51 002", "9/25/2026"),
    { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]],
    [[40, "Heavy Metals"], [200, "ICP-MS"]],
    [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]],
    [[60, "Arsenic"], [200, "0.01"], [330, "ND"]],
    [[60, "Cadmium"], [200, "0.01"], [330, "ND"]],
    [[60, "Lead"], [200, "0.01"], [330, "ND"]],
    [[60, "Mercury"], [200, "0.005"], [330, "ND"]],
    { gap: 8 },
    [[40, "Bacterial Endotoxins"], [200, "LAL"], [330, "<5.00 EU/mg"]],
    [[40, "Sterility"], [200, "USP 71"], [330, "No Growth Detected"]],
  ],
  [
    ...header("V260902-51 002", "9/25/2026"),
    { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]],
    [[40, "Residual Solvents Analysis"], [200, "GC-MS"]],
    [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]],
    ...[
      ["Acetone", "3.7"], ["Benzene", "0.02"], ["Butanes", "3.7"], ["Chloroform", "0.02"], ["Cyclohexane", "2.9"], ["Dichloromethane", "0.45"],
      ["Ethanol", "3.7"], ["Ethyl Acetate", "3.7"], ["Heptane", "3.7"], ["Hexanes", "0.21"], ["Isopropanol", "3.7"], ["Methanol", "2.2"],
      ["Pentanes", "3.7"], ["Propane", "3.7"], ["Toluene", "0.66"], ["Total Xylenes", "1.6"],
    ].map(([a, loq]) => [[60, a], [200, loq], [330, "ND"]]),
    { gap: 8 },
    [[40, "Trifluoroacetic Acid"], [200, "Ion Chromatography"], [330, "ND – <0.10%"]],
  ],
];

// ---------------------------------------------------------------- Test Certificate A — KPV (stored 2-page PDF)
// Three vials as columns. The heavy-metal LOQs and the endotoxin footnote wording are NOT given in the assignment for
// Certificate A; the values used here are representative assumptions (LOQs copied from Certificate B).
export const certAPages = () => [
  [
    ...header("V260211-4 016", "4/11/2026"),
    [[40, "Sample:"], [120, "KPV"]],
    [[40, "Lot #:"], [120, "LS-KPV102.V.2026"]],
    [[40, "Amount:"], [120, "10 mg"]],
    { gap: 10 },
    [[40, "Test"], [150, "Method"], [260, "Vial 1"], [360, "Vial 2"], [460, "Vial 3"]],
    [[40, "Purity"], [150, "HPLC-UV/VIS"], [260, ">99.80%"], [360, ">99.80%"], [460, ">99.80%"]],
    [[40, "Quantity"], [150, "HPLC-UV/VIS"], [260, "11.05 mg"], [360, "11.32 mg"], [460, "11.17 mg"]],
  ],
  [
    ...header("V260211-4 016", "4/11/2026"),
    { gap: 10 },
    [[40, "Test"], [200, "Method"], [330, "Result"]],
    [[40, "Heavy Metals"], [200, "ICP-MS"]],
    [[60, "Analyte"], [200, "LOQ (ppm)"], [330, "Result"]],
    [[60, "Arsenic"], [200, "0.01"], [330, "ND"]],
    [[60, "Cadmium"], [200, "0.01"], [330, "ND"]],
    [[60, "Lead"], [200, "0.01"], [330, "ND"]],
    [[60, "Mercury"], [200, "0.005"], [330, "ND"]],
    { gap: 8 },
    [[40, "Bacterial Endotoxins"], [200, "LAL"], [330, "Pass – <5.00 EU/mg*"]],
    [[40, "Bioburden, USP 61"], [200, "USP 61"], [330, "Pass – No Growth Detected"]],
    { gap: 20 },
    [[40, "* Endotoxin result reported below the lowest standard of the assay.", 7]],
  ],
];

// ---------------------------------------------------------------- Expected values (audit-derived; Sections 20 and 21)
export const EXPECT_B = {
  issuedOn: "2026-09-25", testedOn: null, labReportId: "V260902-51 002", lotNumber: "Blue Cap", compound: "CJC-1295 no DAC/Ipamorelin",
  nominal: "20 mg", purity: ">99.50%", appearance: null,
  components: [{ name: "CJC-1295 no DAC", printed: "11.98 mg", mg: 11.98, page: 1 }, { name: "Ipamorelin", printed: "18.79 mg", mg: 18.79, page: 1 }],
  combinedMg: 30.77,
  findings: {
    identity: { method: "HPLC-UV/VIS", result: "Pass – Matches Ref. Standard", page: 1 },
    heavy_metals: { method: "ICP-MS", page: 2, analytes: [["Arsenic", "0.01"], ["Cadmium", "0.01"], ["Lead", "0.01"], ["Mercury", "0.005"]] },
    endotoxins: { method: "LAL", result: "<5.00 EU/mg", page: 2 },
    sterility: { method: "USP 71", result: "No Growth Detected", page: 2 },
    residual_solvents: { method: "GC-MS", page: 3, count: 16 },
    tfa: { method: "Ion Chromatography", result: "ND – <0.10%", page: 3 },
  },
  absent: ["fentanyl", "bioburden", "chromium"],
};
export const EXPECT_A = {
  issuedOn: "2026-04-11", labReportId: "V260211-4 016", lotNumber: "LS-KPV102.V.2026", compound: "KPV", nominal: "10 mg",
  purities: [">99.80%", ">99.80%", ">99.80%"], quantities: [11.05, 11.32, 11.17],
  findings: { heavy_metals: 4, endotoxins: "Pass – <5.00 EU/mg*", bioburden: "Pass – No Growth Detected" },
  absent: ["sterility", "fentanyl"],
};
export const CERT_B_PAGES = certBPages();
export const CERT_A_PAGES = certAPages();
