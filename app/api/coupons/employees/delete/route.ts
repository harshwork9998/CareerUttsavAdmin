import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { softDeleteCouponEmployees } from "@/lib/server/coupons/employee-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  let ids: string[] = [];
  try {
    const body = (await request.json()) as { ids?: string[] };
    ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.trim()) : [];
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "Select at least one employee" }, { status: 400 });
  }
  const result = await softDeleteCouponEmployees(ids);
  return NextResponse.json({
    deletedIds: result.deletedIds,
    notFoundIds: result.notFoundIds,
    deletedCount: result.deletedIds.length,
  });
}