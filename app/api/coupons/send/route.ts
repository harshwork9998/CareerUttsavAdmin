import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import { assertCouponEmployeeTargetsActive } from "@/lib/server/coupons/employee-coupon-eligibility";
import { prisma } from "@/lib/server/prisma";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { dispatchCouponMessages, type CouponDispatchMode } from "@/lib/server/coupons/dispatch";
import type { CouponIssueTarget } from "@/lib/server/coupons/issue";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  try {
    const body = (await request.json()) as {
      mode?: CouponDispatchMode;
      targets?: CouponIssueTarget[];
      confirmation?: {
        eventId?: string;
        view?: string;
        employeeIds?: string[];
      };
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
    if (body.confirmation) {
      const confirmedIds = body.confirmation.employeeIds ?? [];
      if (
        body.confirmation.eventId !== CURRENT_EVENT_ID ||
        confirmedIds.length !== employeeIds.length ||
        confirmedIds.some((id, index) => id !== employeeIds[index])
      ) {
        return NextResponse.json(
          { error: "The confirmed selection no longer matches. Refresh and confirm again." },
          { status: 409 }
        );
      }
      const view = body.confirmation.view ?? "all";
      const rows = await prisma.couponEmployee.findMany({
        where: { id: { in: employeeIds }, eventId: CURRENT_EVENT_ID, deletedAt: null },
        select: { id: true, groupId: true },
      });
      const byId = new Map(rows.map((row) => [row.id, row.groupId]));
      const stale = employeeIds.some((id) => {
        if (!byId.has(id)) return true;
        const groupId = byId.get(id) ?? null;
        if (view === "all") return false;
        if (view === "ungrouped") return groupId !== null;
        return groupId !== view;
      });
      if (stale) {
        return NextResponse.json(
          { error: "Group membership changed. Refresh the list and confirm the recipients again." },
          { status: 409 }
        );
      }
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
