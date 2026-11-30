import { NextResponse } from "next/server";
import { requireExecutiveActor } from "@/lib/executive/require-auth";
import { withApiErrorHandling } from "@/lib/api-error";
import { logActivity } from "@/lib/activity-log";
import { listLotCertificateAlerts, syncLotCertificateAlerts } from "@/lib/lot-certificate-alerts";
import { noStore, unauthorized } from "@/lib/executive/route-helpers";

export const dynamic = "force-dynamic";

// Certificate connectivity, Phase 5: the "released lot without a published certificate" alerts (lib/lot-certificate-
// alerts.ts). Raises any that are due first, so the list is current whenever staff look. Staff only; read-only apart
// from raising alerts (which changes no lot, stock, order or certificate).
export const GET = withApiErrorHandling(async () => {
  const actor = await requireExecutiveActor();
  if (!actor) return unauthorized();
  const raised = await syncLotCertificateAlerts("system");
  if (raised.length) await logActivity("system", "inventory.lot_certificate_alert_raised", raised.join(", "));
  return NextResponse.json({ alerts: await listLotCertificateAlerts() }, noStore);
});
