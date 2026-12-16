import { NextResponse } from "next/server";

import { employeeExportBuffer } from "@/lib/coupons/employees";
import { requireAdminUser } from "@/lib/server/admin-auth";
import { listCouponEmployees } from "@/lib/server/coupons/employee-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  const group = new URL(request.url).searchParams.get("group") ?? "all";
  const employees = await listCouponEmployees("", undefined, group);
  const bytes = employeeExportBuffer(employees);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=\"employees.xlsx\"",
    },
  });
}
