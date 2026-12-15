import type { FoodZone } from "@/lib/coupons/food-zone";
import { defaultFoodZoneForSourceKind } from "@/lib/coupons/food-zone";

export async function saveRecipientFoodZone(input: {
  phone: string;
  foodZone: FoodZone;
  name: string;
  institution: string;
  designation?: string;
  sourceKind: "representative" | "employee";
  sourcePartnerId?: string | null;
  sourceEmployeeId?: string | null;
}): Promise<void> {
  const response = await fetch("/api/coupons/recipients/food-zone", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipients: [input] }),
  });
  const body = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Could not save food zone");
}

export async function bulkSetFoodZoneByRecipientIds(
  recipientIds: string[],
  foodZone: FoodZone
): Promise<number> {
  const response = await fetch("/api/coupons/recipients/food-zone", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipientIds, foodZone }),
  });
  const body = (await response.json()) as { error?: string; updated?: number };
  if (!response.ok) throw new Error(body.error ?? "Could not update zones");
  return body.updated ?? 0;
}

export function defaultZoneForRow(sourceKind: "representative" | "employee"): FoodZone {
  return defaultFoodZoneForSourceKind(sourceKind) ?? "ZONE_1";
}