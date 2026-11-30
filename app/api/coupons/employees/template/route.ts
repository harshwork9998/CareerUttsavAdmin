import { NextResponse } from "next/server";

import { employeeImportTemplateBuffer } from "@/lib/coupons/employees";
import { requireAdminUser } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  const body = employeeImportTemplateBuffer();
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=\"employee-coupon-import.xlsx\"",
    },
  });
}
