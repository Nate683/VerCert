// Value equality for certificate fields, independent of object key order. Pure; client-safe.
//
// Postgres jsonb reorders object keys, so a laboratory test result read back from the database must still equal the
// same result sent back by the form — otherwise an unchanged Save would look like an edit (re-opening review, or
// creating a pending revision on a published report). An absent optional property and a null one mean the same (a
// test saved before Phase 1 has no "limit" key).
const stable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v;
const normalize = (v: unknown): unknown =>
  JSON.parse(JSON.stringify(v ?? null, (k, val) => (k !== "" && val === null && Number.isNaN(Number(k)) ? undefined : val)));

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(stable(normalize(a))) === JSON.stringify(stable(normalize(b)));
