import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { bulkImportedWorkbook } from "@/lib/server/bulk-registration-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await context.params;
  const result = await bulkImportedWorkbook(id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return new NextResponse(new Uint8Array(result.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="imported-students.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
