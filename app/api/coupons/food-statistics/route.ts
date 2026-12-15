import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { parseFoodCouponStatsDate } from "@/lib/coupons/food-coupon-stats";
import { loadFoodCouponStatistics } from "@/lib/server/coupons/food-coupon-statistics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  const date = parseFoodCouponStatsDate(new URL(request.url).searchParams.get("date"));
  if (!date) {
    return NextResponse.json(
      { error: "date must be 2026-12-19 or 2026-12-20" },
      { status: 400 }
    );
  }
  const stats = await loadFoodCouponStatistics({ date });
  return NextResponse.json(stats);
}