import {
  COUPON_REDEMPTION_SERVING_SLOT,
  type CouponRedemptionServingSlot,
  istClockParts,
} from "@/lib/coupons/redemption-serving";

/** Classify a historical redemption row (matches runtime IST clock rules). */
export function historicalServingSlotForRedemption(
  mealType: "LUNCH" | "SNACKS",
  redeemedAt: Date
): CouponRedemptionServingSlot {
  if (mealType === "LUNCH") {
    return COUPON_REDEMPTION_SERVING_SLOT.LUNCH;
  }
  const { hour } = istClockParts(redeemedAt);
  if (hour < 13) return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING;
  if (hour >= 15) return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON;
  if (hour >= 13 && hour < 15) {
    return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS;
  }
  return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_DAILY_LEGACY;
}

/** PostgreSQL expression for IST local hour when redeemedAt is UTC in TIMESTAMP WITHOUT TIME ZONE. */
export const REDEMPTION_IST_LOCAL_HOUR_SQL =
  `EXTRACT(HOUR FROM (("redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'))`;