import { NextResponse } from "next/server";

import { requireFoodRedemptionUser } from "@/lib/server/admin-auth";
import { searchFoodRecipients } from "@/lib/server/coupons/food-manual";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFoodRedemptionUser();
  if (auth instanceof NextResponse) return auth;
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const result = await searchFoodRecipients({
    query,
    operatorZone: auth.user.foodOperatorZone ?? null,
  });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
