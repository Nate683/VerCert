import type { LotColor } from "./types";

// Cap and crimp colors (Phase 1, owner decision 16). Pure; client-safe.
//
// A lot's colors are optional facts about ITS physical vials, entered by an administrator — never inferred from
// another lot, the product, its artwork, the manufacturer or inventory. Whenever a color is recorded it carries both a
// name and a swatch: predefined names have one fixed swatch; a custom name needs an explicitly chosen swatch, validated
// as #rrggbb (no CSS, HTML or script can pass through). Colors are supplementary identification, not proof of
// authenticity — the printed lot number stays authoritative.

export const PRESET_COLORS: readonly LotColor[] = [
  { name: "White", swatch: "#f4f4f1" },
  { name: "Clear", swatch: "#e6ecef" },
  { name: "Silver", swatch: "#b8bcc0" },
  { name: "Gray", swatch: "#808486" },
  { name: "Black", swatch: "#1b1b1b" },
  { name: "Gold", swatch: "#c5a253" },
  { name: "Yellow", swatch: "#f2c94c" },
  { name: "Orange", swatch: "#ec7a24" },
  { name: "Red", swatch: "#c62828" },
  { name: "Maroon", swatch: "#7a1f2b" },
  { name: "Pink", swatch: "#e58fb0" },
  { name: "Purple", swatch: "#6a3fa0" },
  { name: "Light Blue", swatch: "#7fb2e5" },
  { name: "Blue", swatch: "#1e5aa8" },
  { name: "Navy", swatch: "#1f2a44" },
  { name: "Green", swatch: "#2e7d32" },
  { name: "Teal", swatch: "#1d8a8a" },
];

const SWATCH = /^#[0-9a-f]{6}$/;
const NAME = /^[A-Za-z][A-Za-z \-]{0,38}[A-Za-z]$/;

export const presetColor = (name: string): LotColor | undefined =>
  PRESET_COLORS.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());

// Validates one color from the administrator. null/empty = not recorded (cleared). A preset name always takes its own
// swatch (a client can't attach a different one); a custom name must come with a valid swatch.
export function normalizeColor(input: unknown): { ok: true; color: LotColor | null } | { ok: false; error: string } {
  if (input === null || input === undefined || input === "") return { ok: true, color: null };
  if (typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "A color needs a name and a swatch." };
  const { name, swatch } = input as { name?: unknown; swatch?: unknown };
  if (typeof name !== "string" || !name.trim()) return { ok: true, color: null };
  const clean = name.replace(/\s+/g, " ").trim();
  const preset = presetColor(clean);
  if (preset) return { ok: true, color: { ...preset } };
  if (!NAME.test(clean)) return { ok: false, error: "A custom color name may use letters, spaces and hyphens only (2–40 characters)." };
  const hex = typeof swatch === "string" ? swatch.trim().toLowerCase() : "";
  if (!SWATCH.test(hex)) return { ok: false, error: `Choose the swatch for "${clean}" (a #rrggbb color).` };
  return { ok: true, color: { name: clean, swatch: hex } };
}

// A stored pair → the color, or null when nothing (or something unusable) is stored.
export function storedColor(name: string | null, swatch: string | null): LotColor | null {
  if (!name) return null;
  const preset = presetColor(name);
  if (preset) return { ...preset };
  return swatch && SWATCH.test(swatch) ? { name, swatch } : null;
}
