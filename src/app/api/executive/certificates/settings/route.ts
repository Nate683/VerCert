import { NextResponse } from "next/server";
import { requireCommandSession } from "@/lib/executive/require-auth";
import { withApiErrorHandling } from "@/lib/api-error";
import { getCurrentCustomer } from "@/lib/users/current-user";
import { addTestAlias, audit, deleteCriteria, deleteLab, listCriteria, listLabs, listTestAliases, listTestDefinitions, removeTestAlias, saveCriteria, saveLab, saveTestDefinition } from "@/lib/coa/store";
import { affectedByHostChange, testingLibrary, withdrawLabDomain } from "@/lib/coa/admin";
import { BUILTIN_TESTS, customId, normName } from "@/lib/coa/library";
import { RESULT_FORMATS, TEST_CATEGORIES } from "@/lib/coa/types";

export const dynamic = "force-dynamic";

// Laboratories, acceptance criteria and the testing library for the certificate system. Executives only.
//   POST { kind: "lab", id?, name, verificationHosts: string[], accreditationNote, securityReason?, dateOrder? }
//   POST { kind: "criteria", productSlug, applies, minPurityPercent, quantityMinPercent, quantityMaxPercent, requiredTests }
//   POST { kind: "test_definition", id?, name, category, methods[], resultFormat, units[], limits, analyteMode, active }
//   POST { kind: "test_alias", alias, definitionId }
//   DELETE ?lab=<id>   |   DELETE ?criteria=<slug>   |   DELETE ?alias=<alias>
// Remediation: custom testing definitions and aliases are managed here without code changes (Section 18). A custom
// definition is never deleted (findings recorded against it keep their meaning) — it is deactivated.

const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const numOrNull = (v: unknown, lo: number, hi: number): number | null | undefined => {
  if (v === null || v === "" || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};

export const POST = withApiErrorHandling(async (request: Request) => {
  if (!(await requireCommandSession())) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const actor = (await getCurrentCustomer())!.email;
  if (body?.kind === "lab") {
    const name = String(body.name ?? "").replace(/\s+/g, " ").trim();
    if (!name || name.length > 120) return NextResponse.json({ error: "Laboratory name is required (120 characters or fewer)." }, { status: 400 });
    const hosts = (Array.isArray(body.verificationHosts) ? body.verificationHosts : []).map((h) => String(h).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean);
    const bad = hosts.find((h) => !HOST.test(h));
    if (bad) return NextResponse.json({ error: `"${bad}" isn't a valid host name (e.g. verify.examplelab.com).` }, { status: 400 });
    const note = body.accreditationNote ? String(body.accreditationNote).trim().slice(0, 500) || null : null;
    const labId = typeof body.id === "string" ? body.id : undefined;
    // How the laboratory prints numeric dates (Remediation). Absent = unchanged.
    if (body.dateOrder !== undefined && body.dateOrder !== null && body.dateOrder !== "" && body.dateOrder !== "MDY" && body.dateOrder !== "DMY") {
      return NextResponse.json({ error: "Date order must be month-first (MDY), day-first (DMY) or not set." }, { status: 400 });
    }
    const dateOrder = body.dateOrder === undefined ? undefined : body.dateOrder === "MDY" || body.dateOrder === "DMY" ? body.dateOrder : null;
    const nextHosts = [...new Set(hosts)];
    // Owner decision 12: an ordinary settings change never silently invalidates a published laboratory link. If the new
    // host list would, it is refused and the affected certificates are listed. Only a deliberate SECURITY withdrawal
    // (securityReason) may proceed: those links are then disabled — reason, administrator and time recorded — and the
    // public certificate shows its independent verification as unavailable, while the original PDF stays available.
    let withdrawn: { ids: string[]; reason: string; details: Record<string, unknown> } | null = null;
    if (labId) {
      const before = (await listLabs()).find((l) => l.id === labId);
      const affected = await affectedByHostChange(labId, nextHosts);
      const securityReason = String(body.securityReason ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
      if (affected.published.length && securityReason.length < 3) {
        return NextResponse.json({
          error: `${affected.published.length} published certificate${affected.published.length === 1 ? "" : "s"} link${affected.published.length === 1 ? "s" : ""} to a host this change removes. Ordinary edits can't remove a host that published certificates use. If the domain has become unsafe, withdraw it as a security response (give the reason).`,
          affected,
        }, { status: 409 });
      }
      if (securityReason.length >= 3 && (affected.published.length || affected.unpublished.length)) {
        const removed = (before?.verificationHosts ?? []).filter((h) => !nextHosts.includes(h));
        withdrawn = { ids: [...affected.published, ...affected.unpublished].map((r) => r.id), reason: securityReason, details: { removedHosts: removed, published: affected.published.length, unpublished: affected.unpublished.length } };
      }
    }
    try {
      if (withdrawn) await withdrawLabDomain(labId!, withdrawn.ids, withdrawn.reason, actor, withdrawn.details);
      const lab = await saveLab({ id: labId, name, verificationHosts: nextHosts, accreditationNote: note, dateOrder }, actor);
      await audit(null, "lab_saved", actor, { ...lab, ...(withdrawn ? { securityWithdrawal: withdrawn.reason } : {}) });
      if (withdrawn) return NextResponse.json({ lab, disabled: withdrawn.ids.length });
      return NextResponse.json({ lab });
    } catch (err) {
      if (/unique|duplicate/i.test(String(err))) return NextResponse.json({ error: "A laboratory with that name already exists." }, { status: 409 });
      throw err;
    }
  }
  if (body?.kind === "criteria") {
    const slug = String(body.productSlug ?? "").trim();
    if (!slug) return NextResponse.json({ error: "Choose the product (or * for the default)." }, { status: 400 });
    const minPurity = numOrNull(body.minPurityPercent, 0, 100);
    const qMin = numOrNull(body.quantityMinPercent, 0, 1000);
    const qMax = numOrNull(body.quantityMaxPercent, 0, 1000);
    if (minPurity === undefined || qMin === undefined || qMax === undefined) return NextResponse.json({ error: "Criteria must be numbers in range." }, { status: 400 });
    if (qMin !== null && qMax !== null && qMin > qMax) return NextResponse.json({ error: "The quantity minimum is above the maximum." }, { status: 400 });
    // Owner policy (Remediation, Section 11): measured quantity has a minimum only. A maximum can't be added or changed;
    // a product-specific maximum stored before the policy may be kept as it is (it only flags for review) or removed.
    const stored = (await listCriteria()).find((c) => c.productSlug === slug);
    if (qMax !== null && (stored?.quantityMaxPercent === null || stored?.quantityMaxPercent === undefined || Number(stored.quantityMaxPercent) !== qMax)) {
      return NextResponse.json({ error: "Measured quantity has a minimum only (owner policy): a maximum can't be set. A maximum recorded before the policy can be kept unchanged or removed." }, { status: 400 });
    }
    const required = (Array.isArray(body.requiredTests) ? body.requiredTests : []).map((t) => String(t).trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_")).filter(Boolean).slice(0, 20);
    const criteria = { productSlug: slug, applies: body.applies !== false, minPurityPercent: minPurity, quantityMinPercent: qMin, quantityMaxPercent: qMax, requiredTests: [...new Set(required)] };
    await saveCriteria(criteria, actor);
    await audit(null, "criteria_saved", actor, criteria);
    return NextResponse.json({ criteria });
  }
  if (body?.kind === "test_definition") {
    const text = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const ctl = /[\u0000-\u001F\u007F<>]/;
    const name = text(body.name, 80);
    if (name.length < 2 || ctl.test(name)) return NextResponse.json({ error: "Enter the test's name (2–80 characters, no < or >)." }, { status: 400 });
    const category = String(body.category ?? "");
    if (!TEST_CATEGORIES.some((c) => c.key === category)) return NextResponse.json({ error: "Choose the test's category." }, { status: 400 });
    const resultFormat = String(body.resultFormat ?? "qualitative");
    if (!(RESULT_FORMATS as readonly string[]).includes(resultFormat)) return NextResponse.json({ error: "Choose how results are reported." }, { status: 400 });
    const list = (v: unknown, n: number) => [...new Set((Array.isArray(v) ? v : []).map((x) => text(x, 60)).filter((x) => x && !ctl.test(x)))].slice(0, n);
    const library = await testingLibrary();
    const key = normName(name);
    const existingId = typeof body.id === "string" ? body.id : null;
    if (existingId && !/^custom_[a-z0-9_]{1,48}$/.test(existingId)) return NextResponse.json({ error: "Built-in tests can't be edited; add an alias or a custom test instead." }, { status: 400 });
    // A name already recognised (a built-in, another custom test, or an alias) would be ambiguous.
    const taken = library.aliases.get(key);
    if (taken && taken !== existingId) return NextResponse.json({ error: `"${name}" is already recognised as ${library.definitions.find((d) => d.id === taken)?.name ?? taken}. Use that test (or add an alias to it).` }, { status: 409 });
    const id = existingId ?? customId(name);
    if (!existingId && (BUILTIN_TESTS.some((d) => d.id === id) || (await listTestDefinitions()).some((d) => d.id === id))) return NextResponse.json({ error: "A test with that name already exists." }, { status: 409 });
    const def = {
      id, name, category: category as (typeof TEST_CATEGORIES)[number]["key"], methods: list(body.methods, 12), resultFormat: resultFormat as (typeof RESULT_FORMATS)[number],
      units: list(body.units, 8), limits: text(body.limits, 200) || null, analyteMode: body.analyteMode === true || resultFormat === "analytes", active: body.active !== false,
    };
    try {
      const outcome = await saveTestDefinition(def, key, actor);
      await audit(null, outcome === "created" ? "test_definition_created" : "test_definition_updated", actor, def);
      return NextResponse.json({ definition: def, outcome });
    } catch (err) {
      if (/unique|duplicate/i.test(String(err))) return NextResponse.json({ error: "A test with that name already exists." }, { status: 409 });
      throw err;
    }
  }
  if (body?.kind === "test_alias") {
    // A printed name is laboratory text: refused past 80 characters, never cut (owner Decision 6).
    const alias = String(body.alias ?? "").replace(/\s+/g, " ").trim();
    const definitionId = String(body.definitionId ?? "");
    if (alias.length > 80) return NextResponse.json({ error: `The printed name is ${alias.length} characters; the limit is 80. Nothing was saved — no data was cut.` }, { status: 400 });
    if (alias.length < 2 || /[\u0000-\u001F\u007F<>]/.test(alias)) return NextResponse.json({ error: "Enter the printed name (2–80 characters)." }, { status: 400 });
    const library = await testingLibrary();
    const target = library.definitions.find((d) => d.id === definitionId);
    if (!target && definitionId !== "dedicated:purity" && definitionId !== "dedicated:quantity") return NextResponse.json({ error: "Choose the test this name belongs to." }, { status: 400 });
    const key = normName(alias);
    const taken = library.aliases.get(key);
    if (taken) return NextResponse.json({ error: `"${alias}" is already recognised as ${library.definitions.find((d) => d.id === taken)?.name ?? taken}.` }, { status: 409 });
    await addTestAlias(key, alias, definitionId, actor);
    await audit(null, "test_alias_added", actor, { alias, definitionId });
    return NextResponse.json({ alias: { alias, definitionId } });
  }
  return NextResponse.json({ error: "Invalid request." }, { status: 400 });
});

// The testing library as the settings screen shows it: every definition (built-in and custom) with its aliases.
export const GET = withApiErrorHandling(async () => {
  if (!(await requireCommandSession())) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const [library, custom] = await Promise.all([testingLibrary(), listTestAliases().catch(() => [])]);
  return NextResponse.json({ definitions: library.definitions, customAliases: custom, categories: TEST_CATEGORIES, resultFormats: RESULT_FORMATS });
});

export const DELETE = withApiErrorHandling(async (request: Request) => {
  if (!(await requireCommandSession())) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const url = new URL(request.url);
  const actor = (await getCurrentCustomer())!.email;
  const lab = url.searchParams.get("lab");
  const criteria = url.searchParams.get("criteria");
  const alias = url.searchParams.get("alias");
  if (alias) {
    // Only an administrator-added alias can be removed (built-in names are part of the code).
    if (!(await removeTestAlias(normName(alias)))) return NextResponse.json({ error: "That name isn't an added alias." }, { status: 404 });
    await audit(null, "test_alias_removed", actor, { alias });
    return NextResponse.json({ ok: true });
  }
  if (lab) {
    if (!(await deleteLab(lab))) return NextResponse.json({ error: "That laboratory is used by certificate records and can't be removed." }, { status: 409 });
    await audit(null, "lab_deleted", actor, { id: lab });
    return NextResponse.json({ ok: true });
  }
  if (criteria) {
    if (criteria === "*") return NextResponse.json({ error: "The default criteria can be edited but not removed." }, { status: 409 });
    await deleteCriteria(criteria);
    await audit(null, "criteria_deleted", actor, { productSlug: criteria });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Invalid request." }, { status: 400 });
});
