import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { getBulkImportProgress } from "@/lib/server/bulk-registration-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await context.params;
  const result = await getBulkImportProgress(id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.progress, { headers: { "Cache-Control": "no-store" } });
}
