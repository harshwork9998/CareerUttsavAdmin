import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { buildBulkTemplateDownload } from "@/lib/server/bulk-registration-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const eventId = new URL(request.url).searchParams.get("eventId") ?? "";
  const result = await buildBulkTemplateDownload(eventId);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return new NextResponse(new Uint8Array(result.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
