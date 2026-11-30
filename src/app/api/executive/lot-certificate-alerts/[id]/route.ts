import { NextResponse } from "next/server";
import { requireExecutiveActor } from "@/lib/executive/require-auth";
import { withApiErrorHandling } from "@/lib/api-error";
import { logActivity } from "@/lib/activity-log";
import { acknowledgeLotCertificateAlert } from "@/lib/lot-certificate-alerts";
import { inventoryErrorResponse, noStore, unauthorized } from "@/lib/executive/route-helpers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// An administrator's explicit acknowledgment of a lot certificate alert, with a note saying what was decided about the
// stock (at least 3 characters). Recorded on the alert, in the lot's inventory history and in the activity log. It
// changes nothing else: the lot stays as it is until someone changes it in Lots.
export const POST = withApiErrorHandling(async (request: Request, { params }: Params) => {
  const actor = await requireExecutiveActor();
  if (!actor) return unauthorized();
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { note?: unknown } | null;
  const note = typeof body?.note === "string" ? body.note.replace(/\s+/g, " ").trim().slice(0, 500) : "";
  if (note.length < 3) {
    return NextResponse.json({ error: "Say what was decided about this stock (e.g. quarantined, certificate being republished)." }, { status: 400 });
  }
  try {
    const alert = await acknowledgeLotCertificateAlert(id, note, actor.email);
    if (!alert) return NextResponse.json({ error: "There's no open alert with that id." }, { status: 409 });
    await logActivity(actor.email, "inventory.lot_certificate_alert_acknowledged", `${alert.lotCode} (${alert.sku}): ${note}`);
    return NextResponse.json({ alert }, noStore);
  } catch (err) {
    return inventoryErrorResponse(err);
  }
});
