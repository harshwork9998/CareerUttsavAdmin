import { NextResponse } from "next/server";

import {
  FOOD_COUPONS_DISABLED_MESSAGE,
  foodCouponsEnabled,
} from "@/lib/coupons/food-coupons-enabled";

export function foodCouponsDisabledResponse(): NextResponse | null {
  if (foodCouponsEnabled()) return null;
  return NextResponse.json(
    {
      error: FOOD_COUPONS_DISABLED_MESSAGE,
      code: "food_coupons_disabled",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}
