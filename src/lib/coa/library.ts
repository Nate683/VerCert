import type { ResultFormat, TestCategory, TestDefinition } from "./types";

// The laboratory testing library (Phase 1 Remediation, assignment Sections 16–18). Pure; client-safe.
//
// What a definition IS: a kind of laboratory finding the system can record, recognise by its printed name and group in
// the Executive Office. Being in the library never implies a test was performed — only documented findings populate a
// certificate. The list is the owner's specification (Section 16), intentionally broader than any one laboratory.
//
// Rules kept here (Section 16, "Testing Definitions and Method Associations"):
// - one scientific test = one definition; alternative printed names are ALIASES, and where a listed item is an analytical
//   method (HPLC-based identity, LC-MS identity, ATR-FTIR…) it is a METHOD associated with the definition, so several
//   identity findings by different methods are kept side by side;
// - scientifically distinct tests are never merged: bioburden ≠ sterility; conformity ≠ USP <905> content uniformity;
//   TFA ≠ a complete counterion profile; spectral identity ≠ sequence confirmation; cap inspection ≠ container closure
//   integrity; chromatographic purity ≠ net peptide content;
// - purity, measured quantity (with blend components and sample vials) and appearance stay in their dedicated
//   certificate fields (Section 16 H) — a row with those names fills the dedicated field, never a duplicate finding.
// Built-in ids are permanent. The seven Phase 1 keys (identity, sterility, endotoxins, heavy_metals, fentanyl, tfa,
// residual_solvents) are kept exactly, so every finding recorded before the remediation still resolves.
// Administrators add definitions and aliases without a code change (coa_test_definitions / coa_test_aliases).

type Def = Omit<TestDefinition, "builtin" | "active" | "resultFormat" | "methods" | "units" | "limits" | "analyteMode"> &
  Partial<Pick<TestDefinition, "resultFormat" | "methods" | "units" | "limits" | "analyteMode">>;

const d = (category: TestCategory, def: Omit<Def, "category">): TestDefinition => ({
  category,
  methods: [],
  units: [],
  limits: null,
  analyteMode: false,
  resultFormat: "qualitative" as ResultFormat,
  builtin: true,
  active: true,
  ...def,
});

const ELEMENTS = ["Arsenic", "Cadmium", "Chromium", "Lead", "Mercury", "Nickel", "Copper", "Cobalt", "Vanadium", "Antimony", "Barium", "Molybdenum", "Selenium", "Silver", "Thallium", "Tin", "Lithium", "Palladium", "Platinum"];
const SOLVENTS = ["Acetone", "Acetonitrile", "Benzene", "Butanes", "Chloroform", "Cyclohexane", "Dichloromethane", "Diethyl ether", "DMF", "DMSO", "Ethanol", "Ethyl Acetate", "Heptane", "Hexanes", "Isopropanol", "Methanol", "Pentanes", "Propane", "Tetrahydrofuran", "Toluene", "Total Xylenes", "Xylenes", "MTBE", "TFA"];
const COUNTERIONS = ["Trifluoroacetate", "Acetate", "Chloride", "Formate", "Sulfate", "Phosphate"];

export const BUILTIN_TESTS: TestDefinition[] = [
  // A. Identity and Characterization
  d("identity", {
    id: "identity", name: "Identity",
    aliases: ["Identity", "Identification", "Identity Test", "Spectral Identity", "HPLC Identity", "HPLC-based Identity", "Mass Spectrometry Identity", "MS Identity", "Mass Spec", "LC-MS Identity", "LC-MS Identity Confirmation", "LC-MS/MS Identity", "LC-MS/MS Identity Confirmation", "Identity Confirmation", "ATR-FTIR", "ATR-FTIR Spectroscopy", "FTIR", "FTIR Identity"],
    methods: ["HPLC-UV/VIS", "HPLC", "Spectral", "Mass spectrometry (MS)", "LC-MS", "LC-MS/MS", "ATR-FTIR"],
    note: "Spectral or chromatographic identity is not sequence confirmation; several identity findings by different methods are kept separately.",
  }),
  d("identity", { id: "peptide_mapping", name: "Peptide mapping", aliases: ["Peptide Mapping", "Peptide Map"], methods: ["LC-MS/MS"] }),
  d("identity", { id: "sequence_confirmation", name: "Peptide sequence confirmation", aliases: ["Peptide Sequence Confirmation", "Sequence Confirmation", "Sequence Verification", "Amino Acid Sequence"], methods: ["LC-MS/MS", "Edman degradation"], note: "Not equivalent to spectral identity." }),
  d("identity", { id: "amino_acid_analysis", name: "Amino acid analysis", aliases: ["Amino Acid Analysis", "AAA", "Amino Acid Composition"], resultFormat: "analytes", analyteMode: true }),
  d("identity", { id: "chiral_analysis", name: "Chiral analysis", aliases: ["Chiral Analysis", "Chiral Purity", "Enantiomeric Purity", "D-Amino Acid Content"], resultFormat: "numeric", units: ["%"] }),
  d("identity", { id: "disulfide_linkage", name: "Disulfide linkage analysis", aliases: ["Disulfide Linkage", "Disulfide Linkage Analysis", "Disulfide Bond Analysis", "Disulfide Mapping"], methods: ["LC-MS/MS"] }),
  // B. Physical and Chemical Properties
  d("physical", { id: "appearance", name: "Appearance", aliases: ["Appearance", "Description", "Physical Appearance", "Visual Appearance", "Physical Description"], resultFormat: "text", dedicated: "appearance" }),
  d("physical", { id: "solubility", name: "Solubility", aliases: ["Solubility", "Reconstitution", "Solubility Test"] }),
  d("physical", { id: "ph", name: "pH", aliases: ["pH", "pH Value"], resultFormat: "numeric", units: [""], methods: ["USP <791>"] }),
  d("physical", { id: "water_content", name: "Water content (Karl Fischer)", aliases: ["Karl Fischer", "Karl Fischer Water", "Water Content", "Water Content (KF)", "Moisture Content", "Moisture", "KF Water", "Water (KF)"], methods: ["Karl Fischer"], resultFormat: "numeric", units: ["%"] }),
  d("physical", { id: "net_peptide_content", name: "Net peptide content", aliases: ["Net Peptide Content", "NPC", "Peptide Content (Net)"], resultFormat: "numeric", units: ["%"], note: "Not equivalent to chromatographic purity." }),
  d("physical", { id: "benzyl_alcohol", name: "Benzyl alcohol content", aliases: ["Benzyl Alcohol", "Benzyl Alcohol Content"], resultFormat: "numeric", units: ["%", "mg/mL"] }),
  // C. Microbiological Testing
  d("microbiological", { id: "sterility", name: "Sterility (USP <71>)", aliases: ["Sterility", "Sterility Test", "Sterility (USP 71)", "Sterility USP 71", "USP 71 Sterility", "USP <71>"], methods: ["USP <71>", "USP 71"], note: "Bioburden is not sterility." }),
  d("microbiological", { id: "endotoxins", name: "Bacterial endotoxins", aliases: ["Bacterial Endotoxins", "Bacterial Endotoxin", "Endotoxins", "Endotoxin", "Endotoxin (LAL)", "LAL", "BET"], methods: ["LAL", "USP <85>", "Recombinant Factor C"], resultFormat: "numeric", units: ["EU/mg", "EU/mL", "EU/vial"] }),
  d("microbiological", { id: "bioburden", name: "Bioburden (USP <61>)", aliases: ["Bioburden", "Bioburden USP 61", "Bioburden (USP 61)", "Microbial Enumeration", "USP 61"], methods: ["USP <61>", "USP 61"], note: "Bioburden is not sterility." }),
  d("microbiological", { id: "tamc", name: "Total aerobic microbial count", aliases: ["Total Aerobic Microbial Count", "TAMC", "Total Aerobic Count", "Aerobic Plate Count"], resultFormat: "numeric", units: ["CFU/g", "CFU/mL"] }),
  d("microbiological", { id: "tymc", name: "Total yeast and mold count", aliases: ["Total Yeast and Mold Count", "TYMC", "Total Combined Yeasts and Molds", "Yeast and Mold"], resultFormat: "numeric", units: ["CFU/g", "CFU/mL"] }),
  d("microbiological", { id: "specified_microorganisms", name: "Specified microorganisms", aliases: ["Specified Microorganisms", "Specified Microorganism Testing", "USP 62", "USP <62>", "Pathogens"], methods: ["USP <62>"], resultFormat: "analytes", analyteMode: true, knownAnalytes: ["Escherichia coli", "Salmonella", "Staphylococcus aureus", "Pseudomonas aeruginosa", "Candida albicans"] }),
  d("microbiological", { id: "microbiology_other", name: "Other microbiological finding", aliases: ["Other Microbiological"], resultFormat: "text" }),
  // D. Contaminants and Impurities
  d("contaminants", { id: "heavy_metals", name: "Heavy metals", aliases: ["Heavy Metals", "Heavy Metal", "Heavy Metals Panel", "Metals"], methods: ["ICP-MS", "ICP-OES"], resultFormat: "analytes", analyteMode: true, units: ["ppm", "ppb", "µg/g"], knownAnalytes: ELEMENTS }),
  d("contaminants", { id: "elemental_impurities", name: "Elemental impurities", aliases: ["Elemental Impurities", "Elemental Analysis", "USP 232", "USP <232>", "USP 233", "USP <233>"], methods: ["ICP-MS", "USP <233>"], resultFormat: "analytes", analyteMode: true, units: ["ppm", "µg/g"], knownAnalytes: ELEMENTS }),
  d("contaminants", { id: "fentanyl", name: "Fentanyl", aliases: ["Fentanyl", "Fentanyl Screen", "Fentanyl Screening", "Fentanyl Test"], methods: ["LC-MS/MS", "Immunoassay"] }),
  d("contaminants", { id: "tfa", name: "TFA (trifluoroacetic acid)", aliases: ["TFA", "Trifluoroacetic Acid", "TFA Content", "Residual TFA", "Trifluoroacetate"], methods: ["Ion Chromatography", "19F-NMR", "HPLC"], resultFormat: "numeric", units: ["%", "ppm"], note: "TFA-specific testing is not a complete counterion profile." }),
  d("contaminants", { id: "residual_solvents", name: "Residual solvents", aliases: ["Residual Solvents", "Residual Solvents Analysis", "Residual Solvent", "Solvents", "OVI", "USP 467", "USP <467>"], methods: ["GC-MS", "HS-GC", "GC-FID"], resultFormat: "analytes", analyteMode: true, units: ["ppm"], knownAnalytes: SOLVENTS }),
  d("contaminants", { id: "counterion_analysis", name: "Counterion analysis", aliases: ["Counterion Analysis", "Counterion Profile", "Counter-ion Analysis", "Counterions", "Counterion Content"], methods: ["Ion Chromatography"], resultFormat: "analytes", analyteMode: true, units: ["%"], knownAnalytes: COUNTERIONS }),
  d("contaminants", { id: "acetate_content", name: "Acetate content", aliases: ["Acetate", "Acetate Content", "Acetic Acid Content"], methods: ["Ion Chromatography", "HPLC"], resultFormat: "numeric", units: ["%"] }),
  d("contaminants", { id: "chloride_content", name: "Chloride content", aliases: ["Chloride", "Chloride Content"], methods: ["Ion Chromatography"], resultFormat: "numeric", units: ["%"] }),
  d("contaminants", { id: "impurity_identification", name: "Impurity identification", aliases: ["Impurity Identification", "Impurity Profile", "Impurity ID"], methods: ["LC-MS"], resultFormat: "analytes", analyteMode: true }),
  d("contaminants", { id: "related_substances", name: "Related substances", aliases: ["Related Substances", "Related Impurities", "Total Impurities", "Single Largest Impurity"], methods: ["HPLC", "UPLC"], resultFormat: "analytes", analyteMode: true, units: ["%"] }),
  // E. Consistency and Uniformity
  d("consistency", { id: "conformity", name: "Conformity", aliases: ["Conformity", "Conformance"], note: "Not automatically USP <905> content uniformity." }),
  d("consistency", { id: "vial_consistency", name: "Vial-to-vial consistency", aliases: ["Vial-to-Vial Consistency", "Vial to Vial Consistency", "Vial Consistency", "Inter-vial Consistency"] }),
  d("consistency", { id: "batch_consistency", name: "Batch consistency", aliases: ["Batch Consistency", "Lot Consistency", "Batch-to-Batch Consistency"] }),
  d("consistency", { id: "content_uniformity", name: "Content uniformity (USP <905>)", aliases: ["Content Uniformity", "USP 905", "USP <905>", "Uniformity of Dosage Units", "Content Uniformity (USP 905)"], methods: ["USP <905>"], resultFormat: "numeric", units: ["AV", "%"], note: "Conformity is not automatically USP <905> content uniformity." }),
  d("consistency", { id: "sample_variability", name: "Sample-to-sample variability", aliases: ["Sample-to-Sample Variability", "Sample Variability", "Variability", "RSD", "%RSD", "Relative Standard Deviation"], resultFormat: "numeric", units: ["%"] }),
  // F. Packaging and Container Integrity
  d("packaging", { id: "container_closure_integrity", name: "Container closure integrity (CCI)", aliases: ["Container Closure Integrity", "CCI", "CCIT", "Container Closure Integrity Test"], methods: ["Vacuum decay", "Dye ingress", "Helium leak"], note: "A cap inspection is not a validated container closure integrity test." }),
  d("packaging", { id: "cap_integrity", name: "Cap integrity", aliases: ["Cap Integrity", "Cap Inspection"] }),
  d("packaging", { id: "seal_integrity", name: "Seal integrity", aliases: ["Seal Integrity", "Crimp Integrity", "Seal Inspection"] }),
  d("packaging", { id: "extractables", name: "Extractables", aliases: ["Extractables"], resultFormat: "analytes", analyteMode: true }),
  d("packaging", { id: "leachables", name: "Leachables", aliases: ["Leachables"], resultFormat: "analytes", analyteMode: true }),
  // G. Advanced Analytical Testing
  d("advanced", { id: "stability", name: "Stability testing", aliases: ["Stability", "Stability Testing", "Stability Study", "Accelerated Stability"], resultFormat: "text" }),
  d("advanced", { id: "degradation", name: "Degradation analysis", aliases: ["Degradation", "Degradation Analysis", "Forced Degradation", "Degradation Products"], resultFormat: "analytes", analyteMode: true }),
  d("advanced", { id: "additional_purity", name: "Additional chromatographic purity", aliases: ["Additional Chromatographic Purity", "Orthogonal Purity", "Secondary Purity"], methods: ["UPLC", "HPLC (orthogonal)"], resultFormat: "numeric", units: ["%"] }),
  d("advanced", { id: "iex", name: "Ion-exchange chromatography (IEX)", aliases: ["IEX", "Ion-Exchange Chromatography", "Ion Exchange Chromatography", "IEX-HPLC"], methods: ["IEX"], resultFormat: "numeric", units: ["%"] }),
  d("advanced", { id: "hilic", name: "Hydrophilic interaction chromatography (HILIC)", aliases: ["HILIC", "Hydrophilic Interaction Liquid Chromatography", "Hydrophilic Interaction Chromatography"], methods: ["HILIC"], resultFormat: "numeric", units: ["%"] }),
  d("advanced", { id: "sec", name: "Size-exclusion chromatography (SEC)", aliases: ["SEC", "Size-Exclusion Chromatography", "Size Exclusion Chromatography", "SEC-HPLC", "Aggregates"], methods: ["SEC"], resultFormat: "numeric", units: ["%"] }),
  d("advanced", { id: "advanced_other", name: "Other advanced analytical finding", aliases: ["Other Analytical"], resultFormat: "text" }),
];

// Section 16 H: purity and measured quantity are dedicated certificate structures. These aliases route a printed row to
// them; they are not findings (no duplicate entries).
export const DEDICATED_ALIASES: { field: "purity" | "quantity"; aliases: string[] }[] = [
  { field: "purity", aliases: ["Purity", "Chromatographic Purity", "HPLC Purity", "UPLC Purity", "Purity (HPLC)", "Purity (UPLC)", "Peptide Purity", "Purity by HPLC"] },
  { field: "quantity", aliases: ["Quantity", "Measured Quantity", "Peptide Quantity", "Peptide Content", "Content", "Assay", "Assay (mg)", "Amount Found", "Measured Content", "Measured Amount", "Quantity per Vial", "Mass per Vial"] },
];

// A printed name, normalized for matching: lower case, NFKC, punctuation as spaces, "<71>" → "71".
export function normName(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐-―−]/g, "-")
    .replace(/[<>()[\]{}:;,*†‡§"'’]/g, " ")
    .replace(/[^a-z0-9%/+\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Library = {
  definitions: TestDefinition[];
  // normalized alias → definition id (or "dedicated:purity" / "dedicated:quantity")
  aliases: Map<string, string>;
};

// The library in force: the built-ins, the active custom definitions and every administrator-added alias.
// An extra alias pointing at an unknown definition is ignored (never guessed).
export function buildLibrary(custom: TestDefinition[] = [], extraAliases: { alias: string; definitionId: string }[] = []): Library {
  const definitions = [...BUILTIN_TESTS, ...custom.filter((c) => !c.builtin)];
  const aliases = new Map<string, string>();
  for (const x of DEDICATED_ALIASES) for (const a of x.aliases) aliases.set(normName(a), `dedicated:${x.field}`);
  for (const def of definitions) {
    if (!def.active) continue;
    for (const a of [def.name, ...def.aliases]) {
      const k = normName(a);
      if (k && !aliases.has(k)) aliases.set(k, def.id);
    }
  }
  const ids = new Set(definitions.map((x) => x.id));
  for (const e of extraAliases) {
    const k = normName(e.alias);
    if (k && !aliases.has(k) && (ids.has(e.definitionId) || e.definitionId.startsWith("dedicated:"))) aliases.set(k, e.definitionId);
  }
  // Administrator aliases are attached to their definitions for display.
  const withExtra = definitions.map((def) => {
    const extra = extraAliases.filter((e) => e.definitionId === def.id).map((e) => e.alias);
    return extra.length ? { ...def, aliases: [...def.aliases, ...extra.filter((a) => !def.aliases.includes(a))] } : def;
  });
  return { definitions: withExtra, aliases };
}

export const DEFAULT_LIBRARY = buildLibrary();

export function definitionById(lib: Library, id: string | null | undefined): TestDefinition | null {
  return id ? lib.definitions.find((x) => x.id === id) ?? null : null;
}

// The definition a printed test name refers to. Exact alias first; then the longest alias the name STARTS with, followed
// by a word break ("Bioburden, USP 61" → bioburden; "Endotoxins (LAL)" → endotoxins). Never a substring in the middle
// ("HPLC Run ID" matches nothing). Returns null for an unknown name.
export function matchTestName(lib: Library, printed: string): { id: string; dedicated: "purity" | "quantity" | null; alias: string } | null {
  const n = normName(printed);
  if (!n) return null;
  const hit = (id: string, alias: string) => ({ id, dedicated: id.startsWith("dedicated:") ? (id.slice(10) as "purity" | "quantity") : null, alias });
  const exact = lib.aliases.get(n);
  if (exact) return hit(exact, n);
  let best: { id: string; alias: string } | null = null;
  for (const [alias, id] of lib.aliases) {
    if (alias.length < 2 || !n.startsWith(alias)) continue;
    const next = n[alias.length];
    if (next !== " " && next !== "-" && next !== "/") continue;
    if (!best || alias.length > best.alias.length) best = { id, alias };
  }
  return best ? hit(best.id, best.alias) : null;
}

// Stable ids for administrator-defined tests.
export function customId(name: string): string {
  return `custom_${normName(name).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48)}`;
}

// The reconciliation of Section 16: every listed capability → how it is supported. Used by the report and a unit test.
export const SECTION_16: { item: string; group: string; support: string; definition: string; via: "definition" | "alias" | "method" | "analyte" | "dedicated" }[] = [
  { group: "A", item: "Identity", definition: "identity", via: "definition", support: "definition" },
  { group: "A", item: "Spectral identity", definition: "identity", via: "method", support: "method Spectral (alias \"Spectral Identity\")" },
  { group: "A", item: "HPLC-based identity", definition: "identity", via: "method", support: "method HPLC-UV/VIS / HPLC (alias \"HPLC Identity\")" },
  { group: "A", item: "Mass spectrometry identity", definition: "identity", via: "method", support: "method Mass spectrometry (MS) (alias \"Mass Spectrometry Identity\")" },
  { group: "A", item: "LC-MS identity confirmation", definition: "identity", via: "method", support: "method LC-MS (alias \"LC-MS Identity Confirmation\")" },
  { group: "A", item: "LC-MS/MS identity confirmation", definition: "identity", via: "method", support: "method LC-MS/MS (alias \"LC-MS/MS Identity Confirmation\")" },
  { group: "A", item: "ATR-FTIR spectroscopy", definition: "identity", via: "method", support: "method ATR-FTIR (alias \"ATR-FTIR Spectroscopy\")" },
  { group: "A", item: "Peptide mapping", definition: "peptide_mapping", via: "definition", support: "definition" },
  { group: "A", item: "Peptide sequence confirmation", definition: "sequence_confirmation", via: "definition", support: "definition" },
  { group: "A", item: "Amino acid analysis", definition: "amino_acid_analysis", via: "definition", support: "definition (analytes)" },
  { group: "A", item: "Chiral analysis", definition: "chiral_analysis", via: "definition", support: "definition" },
  { group: "A", item: "Disulfide linkage analysis", definition: "disulfide_linkage", via: "definition", support: "definition" },
  { group: "B", item: "Appearance", definition: "appearance", via: "dedicated", support: "dedicated Appearance field (definition routes to it)" },
  { group: "B", item: "Solubility", definition: "solubility", via: "definition", support: "definition" },
  { group: "B", item: "pH", definition: "ph", via: "definition", support: "definition" },
  { group: "B", item: "Karl Fischer water or moisture content", definition: "water_content", via: "definition", support: "definition (method Karl Fischer)" },
  { group: "B", item: "Net peptide content", definition: "net_peptide_content", via: "definition", support: "definition (distinct from purity)" },
  { group: "B", item: "Benzyl alcohol content", definition: "benzyl_alcohol", via: "definition", support: "definition" },
  { group: "C", item: "Sterility, USP 71", definition: "sterility", via: "definition", support: "definition (method USP <71>)" },
  { group: "C", item: "Bacterial endotoxins", definition: "endotoxins", via: "definition", support: "definition" },
  { group: "C", item: "Bioburden, USP 61", definition: "bioburden", via: "definition", support: "definition (distinct from sterility)" },
  { group: "C", item: "Total aerobic microbial count", definition: "tamc", via: "definition", support: "definition" },
  { group: "C", item: "Total yeast and mold count", definition: "tymc", via: "definition", support: "definition" },
  { group: "C", item: "Specified microorganism testing", definition: "specified_microorganisms", via: "definition", support: "definition (analytes per organism)" },
  { group: "C", item: "Other microbiological findings", definition: "microbiology_other", via: "definition", support: "definition" },
  { group: "D", item: "Heavy metals", definition: "heavy_metals", via: "definition", support: "definition (analytes per element)" },
  { group: "D", item: "Elemental impurities", definition: "elemental_impurities", via: "definition", support: "definition (analytes per element)" },
  { group: "D", item: "Fentanyl screening", definition: "fentanyl", via: "definition", support: "definition" },
  { group: "D", item: "Trifluoroacetic acid (TFA)", definition: "tfa", via: "definition", support: "definition (distinct from counterion profile)" },
  { group: "D", item: "Residual solvents analysis", definition: "residual_solvents", via: "definition", support: "definition (analytes per solvent)" },
  { group: "D", item: "Counterion analysis", definition: "counterion_analysis", via: "definition", support: "definition (analytes per counterion)" },
  { group: "D", item: "Counterion profile", definition: "counterion_analysis", via: "alias", support: "alias \"Counterion Profile\" of counterion analysis" },
  { group: "D", item: "Acetate content", definition: "acetate_content", via: "definition", support: "definition (also an analyte of counterion analysis)" },
  { group: "D", item: "Chloride content", definition: "chloride_content", via: "definition", support: "definition (also an analyte of counterion analysis)" },
  { group: "D", item: "Impurity identification", definition: "impurity_identification", via: "definition", support: "definition (analytes)" },
  { group: "D", item: "Related substances", definition: "related_substances", via: "definition", support: "definition (analytes)" },
  { group: "E", item: "Conformity", definition: "conformity", via: "definition", support: "definition (distinct from USP <905>)" },
  { group: "E", item: "Vial-to-vial consistency", definition: "vial_consistency", via: "definition", support: "definition" },
  { group: "E", item: "Batch consistency", definition: "batch_consistency", via: "definition", support: "definition" },
  { group: "E", item: "USP 905 content uniformity", definition: "content_uniformity", via: "definition", support: "definition (method USP <905>)" },
  { group: "E", item: "Sample-to-sample variability", definition: "sample_variability", via: "definition", support: "definition" },
  { group: "F", item: "Container closure integrity (CCI)", definition: "container_closure_integrity", via: "definition", support: "definition (distinct from cap inspection)" },
  { group: "F", item: "Cap integrity", definition: "cap_integrity", via: "definition", support: "definition" },
  { group: "F", item: "Seal integrity", definition: "seal_integrity", via: "definition", support: "definition" },
  { group: "F", item: "Extractables", definition: "extractables", via: "definition", support: "definition (analytes)" },
  { group: "F", item: "Leachables", definition: "leachables", via: "definition", support: "definition (analytes)" },
  { group: "G", item: "Stability testing", definition: "stability", via: "definition", support: "definition" },
  { group: "G", item: "Degradation analysis", definition: "degradation", via: "definition", support: "definition (analytes)" },
  { group: "G", item: "Additional chromatographic purity testing", definition: "additional_purity", via: "definition", support: "definition (separate from the dedicated purity field)" },
  { group: "G", item: "Ion-exchange chromatography (IEX)", definition: "iex", via: "definition", support: "definition" },
  { group: "G", item: "Hydrophilic interaction liquid chromatography (HILIC)", definition: "hilic", via: "definition", support: "definition" },
  { group: "G", item: "Size-exclusion chromatography (SEC)", definition: "sec", via: "definition", support: "definition" },
  { group: "G", item: "Other advanced analytical findings", definition: "advanced_other", via: "definition", support: "definition" },
  { group: "H", item: "Chromatographic purity", definition: "dedicated:purity", via: "dedicated", support: "dedicated purity structure (every sample; qualified results)" },
  { group: "H", item: "Measured peptide quantity", definition: "dedicated:quantity", via: "dedicated", support: "dedicated quantity structure" },
  { group: "H", item: "Individual blend component quantities", definition: "dedicated:quantity", via: "dedicated", support: "quantity components" },
  { group: "H", item: "Individual sample vial measurements", definition: "dedicated:quantity", via: "dedicated", support: "measurements per sample (purity and quantity)" },
  { group: "H", item: "Appearance (dedicated field)", definition: "appearance", via: "dedicated", support: "dedicated Appearance field" },
];
