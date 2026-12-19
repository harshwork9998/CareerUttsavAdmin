import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { moveEmployeesToGroup } from "@/lib/server/coupons/employee-group-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const body = (await request.json()) as { employeeIds?: string[]; groupId?: string | null };
  const result = await moveEmployeesToGroup({
    employeeIds: Array.isArray(body.employeeIds) ? body.employeeIds : [],
    groupId: body.groupId ?? null,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ moved: result.moved });
}
