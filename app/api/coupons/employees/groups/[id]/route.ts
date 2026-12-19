import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { deleteEmployeeGroup, renameEmployeeGroup } from "@/lib/server/coupons/employee-group-store";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const { id } = await context.params;
  const body = (await request.json()) as { name?: string };
  const result = await renameEmployeeGroup(id, body.name ?? "");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ group: result.group });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const { id } = await context.params;
  const result = await deleteEmployeeGroup(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({
    name: result.name,
    movedEmployees: result.movedEmployees,
  });
}
