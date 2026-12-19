import { NextResponse } from "next/server";

import { COUPON_DELIVERY_UNAVAILABLE_MESSAGE } from "@/lib/coupons/food-coupon";
import { requireSuperuser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { issueCouponPairs, type CouponIssueTarget } from "@/lib/server/coupons/issue";
import { CURRENT_EVENT_ID } from "@/lib/current-events";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;

  try {
    const body = (await request.json()) as { targets?: CouponIssueTarget[] };
    const targets = Array.isArray(body.targets) ? body.targets : [];
    if (targets.length === 0) {
      return NextResponse.json({ error: "Select at least one person" }, { status: 400 });
    }

    const result = await issueCouponPairs(CURRENT_EVENT_ID, targets);
    return NextResponse.json({
      delivered: false,
      whatsapp: "unavailable",
      message: COUPON_DELIVERY_UNAVAILABLE_MESSAGE,
      failed: result.failed,
      recipients: result.issued.map((pair) => ({
        mobileLast10: pair.mobileLast10,
        created: pair.created,
        reused: pair.reused,
        recipientName: pair.recipientName,
        designation: pair.designation,
        institution: pair.institution,
        deliveryStatus: "NOT_SENT" as const,
      })),
    });
  } catch (error) {
    console.error(
      "[food-coupon] issue failed",
      error instanceof Error ? error.name : "unknown"
    );
    return NextResponse.json({ error: "Could not issue coupons" }, { status: 500 });
  }
}
