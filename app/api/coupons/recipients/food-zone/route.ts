import { NextResponse } from "next/server";

import { parseFoodZoneInput } from "@/lib/coupons/food-zone";
import { requireSuperuser } from "@/lib/server/admin-auth";
import { foodCouponsDisabledResponse } from "@/lib/server/coupons/food-coupons-guard";
import {
  assignRecipientFoodZones,
  bulkSetRecipientFoodZone,
  parseRecipientZoneTargets,
} from "@/lib/server/coupons/recipient-food-zone";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;
  const disabled = foodCouponsDisabledResponse();
  if (disabled) return disabled;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const bulkIds = (body as { recipientIds?: unknown }).recipientIds;
  const bulkZone = parseFoodZoneInput((body as { foodZone?: unknown }).foodZone);
  if (Array.isArray(bulkIds) && bulkIds.length > 0) {
    if (!bulkZone) {
      return NextResponse.json({ error: "foodZone is required for bulk update" }, { status: 400 });
    }
    const recipientIds = bulkIds.filter((id): id is string => typeof id === "string" && id.length > 0);
    if (recipientIds.length !== bulkIds.length) {
      return NextResponse.json({ error: "recipientIds must be strings" }, { status: 400 });
    }
    const count = await bulkSetRecipientFoodZone({ recipientIds, foodZone: bulkZone });
    return NextResponse.json({ updated: count, foodZone: bulkZone });
  }

  const parsed = parseRecipientZoneTargets(body);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const result = await assignRecipientFoodZones(parsed);
  return NextResponse.json(result);
}