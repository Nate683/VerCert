### Vanguard date order — production configuration procedure (NOT executed; requires separate authorization)

Prerequisite: the remediation migration (`scripts/coa-remediation.mjs --apply`) has run in production, so
`coa_laboratories.date_order` exists (the dry run reports "coa_laboratories.date_order present: true" afterwards), and
the remediation code is deployed (the Laboratories settings show a "Laboratory date order" selector).

1. Sign in to the Executive Office (command or office portal, with 2FA) → Certificates → Settings → Laboratories.
2. Find the laboratory record named for Vanguard. Record, before changing anything: its exact name, its verification
   hosts, its accreditation note, and the "dates:" text (expected "order not set" right after the migration).
   - If there is no Vanguard laboratory record: STOP. Creating one is a separate owner decision (its verification hosts
     decide which links can be confirmed); do not create it as part of this step.
   - If there is more than one plausible Vanguard record: STOP and ask the owner which one the certificates use.
3. Click Edit on that record. Change ONLY "Laboratory date order" to "Month first (MDY)". Leave the name, the
   verification hosts and the accreditation note exactly as recorded in step 2. Save.
   - If the save is refused with a message about published certificates and hosts, a host was changed by mistake:
     do NOT supply a security reason. Cancel, re-open the record and repeat step 3 with the hosts unchanged.
4. Verify: the list now reads "dates: month first" for Vanguard and "order not set" (or their previous value) for every
   other laboratory — no other laboratory inherits the convention. The audit trail has a `lab_saved` entry with
   dateOrder "MDY" by the signed-in administrator.
5. Effect is prospective only: the setting is read at extraction. Existing records keep their stored dates. To apply it
   to an existing Vanguard record (e.g. Certificate A), use Re-extract PDF on that record: re-extraction never
   overwrites a field an administrator set by hand — any difference is listed as a discrepancy for an explicit choice.
6. Check (read-only, in the editor of a private test record only): a Vanguard PDF printing "Date Released 4/11/2026"
   gives Date Issued 2026-04-11 and the extraction panel says "day/month order from the laboratory's setting (MDY)".
   Never publish the test record.

Rollback: Edit the Vanguard record and set "Laboratory date order" back to "not set" (hosts unchanged). Dates already
extracted under MDY are not changed by the rollback; they remain as stored and audited.

Locally verified (DATES 19/19, rem3/dates-run1.txt): D1 9/25/2026 → 2026-09-25; D2 4/11/2026 → 2026-04-11 with the
setting named; D3 Date Tested independent of Date Issued (never copied); Date Released read as the issue date (D1/D2);
D4 conflicting issue dates → left empty and listed for review; D5/D6/D7 unconfigured, unregistered and two-laboratory
documents never inherit Vanguard's order; D8 no date / unreadable date → empty and reported, never fabricated.
Disclosed: an UNCONFIGURED laboratory's document may still establish its own order from unambiguous evidence on the same
document (e.g. "9/25/2026" proves month-first for that document only) — that is not inheritance of Vanguard's setting.
