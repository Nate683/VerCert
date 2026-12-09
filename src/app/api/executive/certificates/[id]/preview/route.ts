import { NextResponse } from "next/server";
import { requireCommandSession } from "@/lib/executive/require-auth";
import { withApiErrorHandling } from "@/lib/api-error";
import { previewForRecord } from "@/lib/coa/contract";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// PREVIEW — executives only. How this record would read once published, placed in the real published chronology of its
// strength: the public verification layout (Verify Before You Buy / Every Lot Certified), the provisional product-page
// data (findings, history, colors) and its placement. Drafts, pending corrections, retests, historical entries and
// synthetic records included. Read-only: it changes no status and never feeds a public endpoint. Anyone else gets 401.
export const GET = withApiErrorHandling(async (_request: Request, { params }: Params) => {
  if (!(await requireCommandSession())) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const { id } = await params;
  const preview = await previewForRecord(id);
  if (!preview) return NextResponse.json({ error: "Record not found." }, { status: 404 });
  return NextResponse.json(preview, { headers: { "Cache-Control": "private, no-store" } });
});
