import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import { importCouponEmployees } from "@/lib/server/coupons/employee-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose an Excel or CSV file" }, { status: 400 });
  }
  const name = file.name.toLowerCase();
  if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) {
    return NextResponse.json(
      { error: "Upload an Excel (.xlsx) or CSV file" },
      { status: 400 }
    );
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const groupId = form.get("groupId");
  const result = await importCouponEmployees(
    buffer,
    undefined,
    typeof groupId === "string" && groupId.trim() ? groupId.trim() : null
  );
  return NextResponse.json({
    savedCount: result.saved.length,
    saved: result.saved,
    rejected: result.rejected,
  });
}
