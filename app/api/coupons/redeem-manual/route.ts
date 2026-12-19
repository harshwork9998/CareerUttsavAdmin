import { NextResponse } from "next/server";

import { requireFoodRedemptionUser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { redeemFoodCouponManually } from "@/lib/server/coupons/food-manual";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireFoodRedemptionUser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  let mobileLast10 = "";
  let meal: "LUNCH" | "SNACKS" | "" = "";
  let idempotencyKey = "";
  try {
    const body = (await request.json()) as {
      mobileLast10?: string;
      meal?: string;
      idempotencyKey?: string;
    };
    mobileLast10 = body.mobileLast10 ?? "";
    meal = body.meal === "LUNCH" || body.meal === "SNACKS" ? body.meal : "";
    idempotencyKey = body.idempotencyKey?.trim() ?? "";
  } catch {
    return NextResponse.json({ outcome: "invalid" }, { status: 400 });
  }
  if (!meal || !idempotencyKey) {
    return NextResponse.json({ outcome: "invalid" }, { status: 400 });
  }
  const result = await redeemFoodCouponManually({
    operatorId: auth.user.id,
    operatorZone: auth.user.foodOperatorZone ?? null,
    mobileLast10,
    meal,
    idempotencyKey,
  });
  const status =
    result.outcome === "invalid" ? 400 : result.outcome === "unknown" ? 404 : 200;
  return NextResponse.json(result, { status });
}
