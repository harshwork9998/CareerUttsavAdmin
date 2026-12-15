/** Shared Food Zone model (database enum FoodZone). */
export const FOOD_ZONES = ["ZONE_1", "ZONE_2"] as const;

export type FoodZone = (typeof FOOD_ZONES)[number];

export type FoodZoneFilter = FoodZone | "ALL";

export function isFoodZone(value: string): value is FoodZone {
  return (FOOD_ZONES as readonly string[]).includes(value);
}

export function foodZoneLabel(zone: FoodZone): string {
  return zone === "ZONE_1" ? "Zone 1" : "Zone 2";
}

export function parseFoodZoneInput(value: unknown): FoodZone | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toUpperCase().replace(/\s+/g, "_");
  if (trimmed === "ZONE1" || trimmed === "1") return "ZONE_1";
  if (trimmed === "ZONE2" || trimmed === "2") return "ZONE_2";
  return isFoodZone(trimmed) ? trimmed : null;
}

/** Initial default only — never overwrite an existing recipient zone after assignment. */
export function defaultFoodZoneForSourceKind(sourceKind: string): FoodZone | null {
  const kind = sourceKind.trim().toLowerCase();
  if (kind === "representative") return "ZONE_1";
  if (kind === "employee") return "ZONE_2";
  return null;
}

export function wrongZoneMessage(recipientZone: FoodZone): string {
  return `This coupon is assigned to ${foodZoneLabel(recipientZone)}. Please proceed to ${foodZoneLabel(recipientZone)}.`;
}