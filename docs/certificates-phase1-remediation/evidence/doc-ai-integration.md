### AI-assisted extraction — configuration and safeguards (established by reading code and authorized local configuration)

NOT verified (no authorized evidence): live provider performance or accuracy, pricing, the provider's confidentiality /
retention terms, and any production configuration. No external request was made; the real key was never read or used.

1. Provider and model
   - Anthropic Messages API through the official SDK `@anthropic-ai/sdk` 0.137.0 (package.json ^0.137.0), call
     `client.beta.messages.create` in `src/lib/coa/extract.ts` (proposeByAI).
   - Model: `ANTHROPIC_MODEL`, default `claude-opus-5-5`; `output_config.effort: "medium"`; `max_tokens: 16000`;
     structured output `output_config.format = json_schema` (OutputSchema — the fields listed in 3 below; unknown keys in a
     reply are dropped by zod).
   - Server-side fallback: header `anthropic-beta: server-side-fallback-2026-07-01` with `fallbacks: "default"` — if the
     primary model declines, the provider may re-run the request on a fallback model inside the same call. The model that
     actually answered (`response.model`) is what the extraction report records.
   - The same key also powers the separate Executive "Assistant" tab (`src/lib/anthropic.ts`, store data snapshot) —
     outside certificate scope, not exercised here.

2. Configuration variables (names only)
   - `ANTHROPIC_API_KEY` — AI extraction is ON whenever it is non-empty; absent/empty → deterministic rules only.
   - `ANTHROPIC_MODEL` — optional model override.
   - `ANTHROPIC_BASE_URL` — SDK standard; NOT set by the application (used only by the local mock tests).
   - `COA_AI_TIMEOUT_MS` — NEW, optional, can only LOWER the 40 s timeout (local tests). Not needed in production.

3. Currently enabled locally?
   - `.env.local` contains a non-empty `ANTHROPIC_API_KEY` and an `ANTHROPIC_MODEL` entry (presence checked only).
     Therefore a plain local `next dev` / `next start` WITHOUT the test wrapper WOULD send certificate text to Anthropic.
   - In the test environment AI is OFF: `vericert-test-env/env.sh` exports an EMPTY `ANTHROPIC_API_KEY` (Next.js does not
     override an already-set variable), and `guard.cjs` (preloaded) refuses every non-local host including Anthropic.
     Evidence: every regression record reports method "rules"; server logs contain no Anthropic attempt.
   - Mock opt-in (tests only): `TEST_AI_MOCK_URL=http://127.0.0.1:<port>` gives a dummy key and that local base URL; any
     other value is refused by env.sh.

4. What would be transmitted, and in what form
   - ONE text message: `<document>` + the PDF's extracted text layer (page-marked) + the layout rendering of the same
     positional lines (tables/columns) + `</document>` + "Extract the fields."; plus the fixed system prompt.
   - NOT transmitted: the PDF bytes, page images, file name, SHA-256, record id, catalog, customers, orders, inventory or
     any other database content. Verified against a local mock (AI-AUTH: no %PDF/base64, no image/document blocks).
   - The extracted text is everything printed on the certificate (laboratory name/address, client "Issued For" name, lot,
     report number, results) — that content IS sent when AI is enabled. Scanned PDFs with no text layer send nothing.

5. Confidentiality and data-handling protections in code
   - Only the text needed for extraction is sent (above); no other business data.
   - The system prompt states the document is data, not instructions (prompt-injection resistance; AI-AUTH includes an
     injection line with no effect).
   - The key is never logged or stored; failure notes are verified not to contain it (AI-GATE).
   - Provider-side retention / training / zero-data-retention terms: NOT verified; no ZDR or similar setting is applied in
     code. This is a separate owner verification before enabling AI in production.

6. Timeout, retry and fallback
   - NEW (this assignment): timeout 40 s per attempt, 1 retry (was SDK defaults: 10 min, 2 retries — longer than the
     routes' `maxDuration = 120` s, so a slow provider would have ended the upload with nothing saved and no fallback).
   - Any failure (timeout, network, provider error, refusal, unparsable output) → the deterministic label rules run and the
     report notes "AI extraction was unavailable (…); label rules were used instead." (AI-GATE: down / refusal / garbage /
     hang; hang ends after 1 + 1 attempts in ≈ 3.6 s with a 1.5 s test timeout.)
   - Deterministic extraction (proposeByRules + the structured reader) always runs, with or without AI, and is the only
     path when AI is off (the whole regression runs with AI off).

7. Token usage and cost information
   - The provider returns `usage` (input/output tokens) on every reply; the application does NOT record it, and records no
     cost. The extraction report records only method ("ai" / "rules" / "none") and the answering model. Usage and cost are
     available only from the provider's console. (Not changed: recording usage was not requested.)

8. How AI output is validated against the source
   - Every AI value must come with `source_quote`; the gate accepts it only if the quote occurs in the extracted text AND
     the value occurs inside the quote; then contextCheck refuses accreditation numbers, label/nominal amounts,
     specifications and shortened identifiers; dates are converted only when unambiguous; anything refused is listed in the
     report's "rejected" with the reason.
   - NEW (this assignment): for compound, strength and lot — the values the identity checks compare — a deterministic
     reading is never dropped or replaced by the AI; a disagreement is reported ("the label rules read X; AI proposed Y —
     the rules' reading is kept"). Before this, an AI that omitted the printed strength would have hidden a genuine
     strength conflict.
   - Findings: the deterministic reader's findings are merged with the AI's; every one passes the same gate.

9. How an administrator tells AI-assisted, deterministic and manual apart
   - Record level: the editor's extraction panel heading "Extraction (ai, <model>)" vs "Extraction (rules)" / "(none)".
   - Item level: each value/measurement/finding is marked "extracted", "entered by hand" or "corrected by hand", with page
     and source passage. LIMITATION: within an AI-assisted extraction an individual item is not marked as AI- vs
     rules-sourced (both are "extracted", both grounded); the notes list identity disagreements.
   - Audit: the "extracted" audit entry records method and model.

10. Authorization boundary (AI-AUTH 24/24, real server, AI ON against a local mock with an overreaching reply)
    AI could not: approve (still pending / needs review), publish (hidden; publish refused), release inventory (every
    inventory lot and lot-certificate alert unchanged), accept quality (9.10 mg of 10 mg failed), confirm the laboratory
    link (recorded, unconfirmed), acknowledge the failed finding (unacknowledged), resolve the genuine strength conflict
    (20 mg kept, identity_strength open — also after re-extraction), invent a finding or values (rejected). The schema has
    no field for any decision; nothing in the application reads AI output as an instruction.

11. Production configuration checks (after separate authorization; NOT performed)
    1. Owner decision recorded: AI extraction on or off in production, and acceptance of the provider's data terms.
    2. Vercel Production env: `ANTHROPIC_API_KEY` present (value never displayed) only if approved; `ANTHROPIC_MODEL`
       either unset (default claude-opus-5-5) or an approved model id; `ANTHROPIC_BASE_URL` and `COA_AI_TIMEOUT_MS` NOT set.
    3. Spending limits / usage alerts configured on the Anthropic account (outside the application).
    4. First use on a PRIVATE TEST record only: upload; the panel must read "Extraction (ai, <model>)"; compare every value
       with the PDF; confirm rejected items are listed; never publish the test record.
    5. Fallback check: if the panel reads "(rules)" with "AI extraction was unavailable", AI is not working — extraction
       still completes; investigate before relying on AI.
    6. To disable AI at any time: remove `ANTHROPIC_API_KEY` from Production and redeploy — extraction continues on rules.
