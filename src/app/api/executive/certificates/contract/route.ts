import { NextResponse } from "next/server";
import { requireCommandSession } from "@/lib/executive/require-auth";
import { withApiErrorHandling } from "@/lib/api-error";
import { currentReportRevision, exactLot, strengthCertificateView } from "@/lib/coa/contract";

export const dynamic = "force-dynamic";

// The shared certificate data contract as the future product page and public verification will receive it —
// EXECUTIVES ONLY, for the protected structured preview and for verification. Published records only (the same
// selection the public uses); never drafts or synthetic records. Not a public endpoint.
//   ?strengthId=<id>[&projection=pdp|public][&includeOlder=1][&now=<ISO>]   one strength's current + historical lots
//   ?lot=<printed lot number>                                              exact lot lookup (any age)
//   ?report=<record id>                                                    the current revision of a published report
export const GET = withApiErrorHandling(async (request: Request) => {
  if (!(await requireCommandSession())) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const url = new URL(request.url);
  const headers = { "Cache-Control": "private, no-store" };
  const lot = url.searchParams.get("lot");
  if (lot) return NextResponse.json({ groups: await exactLot(lot.trim().slice(0, 80)) }, { headers });
  const report = url.searchParams.get("report");
  if (report) return NextResponse.json({ report: await currentReportRevision(report) }, { headers });
  const strengthId = url.searchParams.get("strengthId");
  if (!strengthId) return NextResponse.json({ error: "strengthId, lot or report is required." }, { status: 400 });
  const nowParam = url.searchParams.get("now");
  const now = nowParam && !Number.isNaN(Date.parse(nowParam)) ? new Date(nowParam) : undefined;
  const view = await strengthCertificateView(strengthId, {
    projection: url.searchParams.get("projection") === "public" ? "public" : "pdp",
    includeOlder: url.searchParams.get("includeOlder") === "1",
    now,
  });
  return NextResponse.json(view, { headers });
});
