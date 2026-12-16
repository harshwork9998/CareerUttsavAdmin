import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { createEmployeeGroup, listEmployeeGroups } from "@/lib/server/coupons/employee-group-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await listEmployeeGroups());
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  const body = (await request.json()) as { name?: string };
  const result = await createEmployeeGroup(body.name ?? "");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ group: result.group }, { status: 201 });
}
