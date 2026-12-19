import { NextResponse } from "next/server";

import { foodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
import { foodZoneLabel } from "@/lib/coupons/food-zone";
import { requireFoodRedemptionUser } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFoodRedemptionUser();
  if (auth instanceof NextResponse) return auth;
  const zone = auth.user.foodOperatorZone ?? null;
  return NextResponse.json({
    operatorName: auth.user.name,
    foodOperatorZone: zone,
    foodOperatorZoneLabel: zone ? foodZoneLabel(zone) : null,
    foodCouponsEnabled: foodCouponsEnabled(),
  });
}