import { NextResponse } from "next/server";

import { requireFoodRedemptionUser } from "@/lib/server/admin-auth";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireFoodRedemptionUser();
  if (auth instanceof NextResponse) return auth;
  let qrPayload = "";
  try {
    const body = (await request.json()) as { qrPayload?: string };
    qrPayload = body.qrPayload ?? "";
  } catch {
    return NextResponse.json({ outcome: "invalid" }, { status: 400 });
  }
  const result = await redeemFoodCoupon({
    qrPayload,
    operatorId: auth.user.id,
  });
  const status =
    result.outcome === "redeemed" ||
    result.outcome === "already_redeemed" ||
    result.outcome === "refreshment_blocked_hours"
      ? 200
      : 404;
  return NextResponse.json(result, { status });
}
