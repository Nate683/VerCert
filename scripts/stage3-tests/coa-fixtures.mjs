// LOCAL TEST FIXTURES — SYNTHETIC laboratory-report text layers for extraction tests (Phase 1, §14.7).
// No genuine laboratory PDF is available in the repository or the test environment, and the third-party certificate
// that exists only in production is never used. These documents imitate the STRUCTURE of real reports (accreditation
// banners, label claims next to measured content, specification columns beside results, supplier lot numbers, tables
// and "Label: value" lines) with fictional laboratories, identifiers and values. Nothing here is a real finding.

// A full report: accreditation banner, label claim AND measured content, specification beside the result, a
// manufacturer lot before the client lot, and a test table with a header row.
export const FULL = {
  name: "FULL (table layout, accreditation banner, supplier lot, label claim)",
  text: `[Page 1]
Northbrook Analytical Services
ISO/IEC 17025 Accredited — A2LA Certificate #4021.07.02
CERTIFICATE OF ANALYSIS
Report Number: NAS-2026-1104-17
Sample Name: KPV
Label Claim: 10 mg
Manufacturer Lot: MFG-88120
Client Lot #: VC-KPV-2611.A.2026
Date Received: 2026-10-01
Date of Analysis: 2026-10-03
Date Reported: 2026-10-06
Purity Specification: ≥ 98.0%
Purity (HPLC): 99.62%
Peptide Content: 10.84 mg
Appearance: White lyophilized powder
Test | Method | Specification | Result | Status
Bacterial Endotoxins | USP <85> | ≤ 5 EU/mg | < 0.5 EU/mg | Pass
Sterility | USP <71> | Sterile | No growth | Pass
Fentanyl Screening | LC-MS/MS | Not detected | Not detected | Pass
Heavy Metals | ICP-MS | ≤ 10 ppm | 2.1 ppm | Pass
Verify at: https://verify.northbrook-lab.test/verify/8f14e45f-ceea-467a-9c3c-1a2b3c4d5e6f`,
  expected: {
    labReportId: "NAS-2026-1104-17",
    lotNumber: "VC-KPV-2611.A.2026",
    compoundName: "KPV",
    strength: "10 mg",
    testedOn: "2026-10-03",
    issuedOn: "2026-10-06",
    purityResult: "99.62%",
    quantityResult: "10.84 mg",
    appearance: "White lyophilized powder",
    verificationUrl: "https://verify.northbrook-lab.test/verify/8f14e45f-ceea-467a-9c3c-1a2b3c4d5e6f",
  },
  expectedTests: {
    endotoxins: { result: "< 0.5 EU/mg", limit: "≤ 5 EU/mg", status: "passed", numeric: 0.5, unit: "EU/mg", qualifier: "<" },
    sterility: { result: "No growth", limit: "Sterile", status: "passed" },
    fentanyl: { result: "Not detected", status: "passed", numeric: null, qualifier: "ND" },
    heavy_metals: { result: "2.1 ppm", status: "passed", numeric: 2.1, unit: "ppm" },
  },
};

// "Label: value" layout where the only report number is a "Laboratory ID" with an internal space, the only quantity is
// the client-stated amount, a date is ambiguous, and findings carry no status column.
export const LINES = {
  name: "LINES (lab ID with space, stated quantity only, ambiguous date, no status column)",
  text: `[Page 1]
Westfield Peptide Testing
A2LA Accredited Laboratory, Certificate No. 7702.01
Laboratory ID: WPT261101-4 016
Sample: BPC-157
LabSourced Quantity: 10 mg
Batch No.: VC-BPC-2610-B
Date Tested: 03/04/2026
Issue Date: 12 March 2026
Purity: > 99%
Fentanyl: Not Detected
Endotoxins (LAL): 0.8 EU/mg
Identity (LC-MS): Conforms`,
  expected: {
    labReportId: "WPT261101-4 016",
    lotNumber: "VC-BPC-2610-B",
    compoundName: "BPC-157",
    strength: "10 mg",
    testedOn: null, // 03/04/2026 is ambiguous (March 4 or April 3): left empty, flagged
    issuedOn: "2026-03-12",
    purityResult: "> 99%",
    quantityResult: null, // only the client-stated amount is printed: never the measured quantity
    appearance: null,
    verificationUrl: null,
  },
  expectedTests: {
    fentanyl: { result: "Not Detected", status: "requires_review", qualifier: "ND" }, // never a pass without a printed status
    endotoxins: { result: "0.8 EU/mg", status: "requires_review", numeric: 0.8, unit: "EU/mg" },
    identity: { result: "Conforms", status: "passed", method: "LC-MS" },
  },
};

// A report with a failed finding and missing information.
export const FAILED = {
  name: "FAILED (failed endotoxin, missing dates and purity)",
  text: `[Page 1]
Harbor Point Laboratories
Report No.: HPL-55102
Product Name: TB-500
Lot Number: VC-TB5-2609
Endotoxins: 12 EU/mg; Limit: ≤ 5 EU/mg
Sterility: Fail`,
  expected: {
    labReportId: "HPL-55102", lotNumber: "VC-TB5-2609", compoundName: "TB-500", strength: null, testedOn: null, issuedOn: null,
    purityResult: null, quantityResult: null, appearance: null, verificationUrl: null,
  },
  expectedTests: {
    endotoxins: { result: "12 EU/mg", limit: "≤ 5 EU/mg", status: "requires_review", numeric: 12, unit: "EU/mg" },
    sterility: { result: "Fail", status: "failed" },
  },
};

// AI candidates that look plausible but are wrong (what a model could propose): every one must be refused by the
// grounding gate or the context check, and the correct ones accepted.
export const AI_TRAPS = {
  text: FULL.text,
  proposal: {
    fields: {
      labReportId: { value: "4021.07.02", source: "ISO/IEC 17025 Accredited — A2LA Certificate #4021.07.02" },
      lotNumber: { value: "VC-KPV-2611", source: "Client Lot #: VC-KPV-2611.A.2026" },
      quantityResult: { value: "10 mg", source: "Label Claim: 10 mg" },
      purityResult: { value: "98.0%", source: "Purity Specification: ≥ 98.0%" },
      testedOn: { value: "2026-10-04", source: "Date of Analysis: 2026-10-04" }, // not in the document
      compoundName: { value: "KPV", source: "Sample Name: KPV" },
      issuedOn: { value: "2026-10-06", source: "Date Reported: 2026-10-06" },
    },
    tests: [
      { name: "Sterility", method: "USP <71>", result: "No growth", source: "Sterility | USP <71> | Sterile | No growth | Pass", limit: "Sterile", status: "Pass" },
      { name: "Heavy Metals", method: null, result: "0 ppm", source: "Heavy Metals | ICP-MS | ≤ 10 ppm | 2.1 ppm | Pass", limit: null, status: null }, // invented
    ],
  },
  expectRejected: ["labReportId", "lotNumber", "quantityResult", "purityResult", "testedOn"],
  expectAccepted: { compoundName: "KPV", issuedOn: "2026-10-06" },
};
