import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import {
  employeeIssuanceByMobile,
  listUniversityCouponCards,
  recipientMetaByMobile,
} from "@/lib/server/coupons/directory";
import { listEmployeeGroups } from "@/lib/server/coupons/employee-group-store";
import { foodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { createCouponEmployee, listCouponEmployees } from "@/lib/server/coupons/employee-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const url = new URL(request.url);
  const search = url.searchParams.get("q") ?? "";
  const group = url.searchParams.get("group") ?? "all";
  const [employees, everyone, issuanceByMobile, directory, recipientMeta, groups] = await Promise.all([
    listCouponEmployees(search, undefined, group),
    listCouponEmployees(""),
    employeeIssuanceByMobile(),
    listUniversityCouponCards(),
    recipientMetaByMobile(),
    listEmployeeGroups(),
  ]);
  const employeeCounts = new Map<string, number>();
  for (const employee of everyone) {
    employeeCounts.set(employee.mobileLast10, (employeeCounts.get(employee.mobileLast10) ?? 0) + 1);
  }
  const representativeCounts = new Map<string, number>();
  for (const card of directory.cards) {
    for (const row of card.representatives) {
      if (!row.mobileLast10) continue;
      representativeCounts.set(
        row.mobileLast10,
        (representativeCounts.get(row.mobileLast10) ?? 0) + 1
      );
    }
  }
  return NextResponse.json({
    employees: employees.map((employee) => ({
      ...employee,
      recipientId: recipientMeta.get(employee.mobileLast10)?.recipientId ?? null,
      foodZone: recipientMeta.get(employee.mobileLast10)?.foodZone ?? null,
      issuance: issuanceByMobile.get(employee.mobileLast10) ?? null,
      sharedMobile:
        (employeeCounts.get(employee.mobileLast10) ?? 0) +
          (representativeCounts.get(employee.mobileLast10) ?? 0) >
        1,
    })),
    groups,
    foodCouponsEnabled: foodCouponsEnabled(),
  });
}

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const body = (await request.json()) as {
    name?: string;
    designation?: string;
    institution?: string;
    mobileNumber?: string;
    groupId?: string | null;
  };
  const result = await createCouponEmployee(body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ employee: result.employee }, { status: 201 });
}
