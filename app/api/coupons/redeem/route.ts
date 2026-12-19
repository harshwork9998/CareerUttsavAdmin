import { NextResponse } from "next/server";

import { requireFoodRedemptionUser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireFoodRedemptionUser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  let qrPayload = "";
  let idempotencyKey = "";
  try {
    const body = (await request.json()) as { qrPayload?: string; idempotencyKey?: string };
    qrPayload = body.qrPayload ?? "";
    idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  } catch {
    return NextResponse.json({ outcome: "invalid" }, { status: 400 });
  }
  const result = await redeemFoodCoupon({
    qrPayload,
    operatorId: auth.user.id,
    idempotencyKey: idempotencyKey || null,
  });
  const status =
    result.outcome === "redeemed" ||
    result.outcome === "already_redeemed" ||
    result.outcome === "refreshment_blocked_hours" ||
    result.outcome === "organizer_cooldown" ||
    result.outcome === "wrong_zone" ||
    result.outcome === "operator_unassigned"
      ? 200
      : result.outcome === "invalid" || result.outcome === "registration_qr"
        ? 400
        : 404;
  return NextResponse.json(result, { status });
}
