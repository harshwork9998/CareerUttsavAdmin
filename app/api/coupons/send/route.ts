import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { assertCouponEmployeeTargetsActive } from "@/lib/server/coupons/employee-coupon-eligibility";
import { dispatchCouponMessages, type CouponDispatchMode } from "@/lib/server/coupons/dispatch";
import type { CouponIssueTarget } from "@/lib/server/coupons/issue";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;
  try {
    const body = (await request.json()) as {
      mode?: CouponDispatchMode;
      targets?: CouponIssueTarget[];
    };
    const mode = body.mode === "resend" ? "resend" : "send";
    const targets = Array.isArray(body.targets) ? body.targets : [];
    if (targets.length === 0) {
      return NextResponse.json({ error: "Select at least one person" }, { status: 400 });
    }
    const employeeIds = targets
      .filter((target) => target.sourceKind === "employee" && target.sourceEmployeeId)
      .map((target) => target.sourceEmployeeId as string);
    const activeEmployees = await assertCouponEmployeeTargetsActive(employeeIds);
    if (!activeEmployees.ok) {
      return NextResponse.json({ error: activeEmployees.error }, { status: 409 });
    }
    const result = await dispatchCouponMessages(targets, mode);
    return NextResponse.json({
      confirmedDelivery: false,
      results: result.results,
      failed: result.failed,
    });
  } catch (error) {
    console.error(
      "[food-coupon] send failed",
      error instanceof Error ? error.name : "unknown"
    );
    return NextResponse.json({ error: "Could not send coupons" }, { status: 500 });
  }
}
