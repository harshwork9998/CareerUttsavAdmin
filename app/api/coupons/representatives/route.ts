import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { listUniversityCouponCards } from "@/lib/server/coupons/directory";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  const directory = await listUniversityCouponCards();
  return NextResponse.json(directory);
}
