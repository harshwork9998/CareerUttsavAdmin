/** Bengaluru event IST dates for dashboard food coupon statistics. */
export const FOOD_COUPON_STATS_EVENT_DATES = ["2026-12-19", "2026-12-20"] as const;

export type FoodCouponStatsDate = (typeof FOOD_COUPON_STATS_EVENT_DATES)[number];

export function parseFoodCouponStatsDate(value: string | null): FoodCouponStatsDate | null {
  if (!value) return null;
  return (FOOD_COUPON_STATS_EVENT_DATES as readonly string[]).includes(value)
    ? (value as FoodCouponStatsDate)
    : null;
}