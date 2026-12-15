import path from "node:path";

import type { FoodZone } from "@/lib/coupons/food-zone";

/** Approved static artwork bases (1254×1254, zone-labelled). */
const COUPONS_DIR = path.join(process.cwd(), "public", "coupons");

export const ZONE_LUNCH_ARTWORK_PATHS: Record<FoodZone, string> = {
  ZONE_1: path.join(COUPONS_DIR, "zone1-lunch-base.png"),
  ZONE_2: path.join(COUPONS_DIR, "zone2-lunch-base.png"),
};

export const ZONE_REFRESHMENT_ARTWORK_PATHS: Record<FoodZone, string> = {
  ZONE_1: path.join(COUPONS_DIR, "zone1-refreshment-base.png"),
  ZONE_2: path.join(COUPONS_DIR, "zone2-refreshment-base.png"),
};

export function artworkPathForMealZone(meal: "LUNCH" | "SNACKS", zone: FoodZone): string {
  return meal === "LUNCH" ? ZONE_LUNCH_ARTWORK_PATHS[zone] : ZONE_REFRESHMENT_ARTWORK_PATHS[zone];
}

/** @deprecated Legacy 1600×1600 bases superseded by zone artwork. */
export const LUNCH_LOUNGE_ARTWORK_PATH = path.join(COUPONS_DIR, "lunch-lounge-base.png");

/** @deprecated Legacy 1600×1600 bases superseded by zone artwork. */
export const REFRESHMENT_PASS_ARTWORK_PATH = path.join(COUPONS_DIR, "refreshment-pass-base.png");