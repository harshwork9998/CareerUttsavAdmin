import type { FoodZone } from "@/lib/coupons/food-zone";
import { COUPON_REDEMPTION_SERVING_SLOT } from "@/lib/coupons/redemption-serving";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { prisma } from "@/lib/server/prisma";

import type { FoodCouponStatsDate } from "@/lib/coupons/food-coupon-stats";

export type FoodCouponZoneMetrics = {
  allocatedRecipients: number;
  lunchRedemptions: number;
  morningRefreshmentRedemptions: number;
  afternoonRefreshmentRedemptions: number;
};

export type FoodCouponStatisticsResult = {
  eventId: string;
  date: FoodCouponStatsDate;
  zones: Record<FoodZone, FoodCouponZoneMetrics>;
  unknownPreZone: {
    lunchRedemptions: number;
    morningRefreshmentRedemptions: number;
    afternoonRefreshmentRedemptions: number;
  };
  combined: FoodCouponZoneMetrics & {
    unknownLunchRedemptions: number;
    unknownMorningRefreshmentRedemptions: number;
    unknownAfternoonRefreshmentRedemptions: number;
  };
};

function emptyMetrics(): FoodCouponZoneMetrics {
  return {
    allocatedRecipients: 0,
    lunchRedemptions: 0,
    morningRefreshmentRedemptions: 0,
    afternoonRefreshmentRedemptions: 0,
  };
}

export async function loadFoodCouponStatistics(input: {
  date: FoodCouponStatsDate;
  eventId?: string;
}): Promise<FoodCouponStatisticsResult> {
  const eventId = input.eventId ?? CURRENT_EVENT_ID;
  const date = input.date;

  const allocated = await prisma.$queryRaw<
    Array<{ foodZone: FoodZone; count: bigint }>
  >`
    SELECT r."foodZone"::text AS "foodZone", COUNT(*)::bigint AS count
    FROM coupon_recipients r
    WHERE r."eventId" = ${eventId}
      AND (
        r."sourceKind" = 'representative'
        OR (
          r."sourceKind" = 'employee'
          AND EXISTS (
            SELECT 1 FROM coupon_employees e
            WHERE e.id = r."sourceEmployeeId" AND e."deletedAt" IS NULL
          )
        )
      )
    GROUP BY r."foodZone"
  `;

  const zones: Record<FoodZone, FoodCouponZoneMetrics> = {
    ZONE_1: emptyMetrics(),
    ZONE_2: emptyMetrics(),
  };
  for (const row of allocated) {
    if (row.foodZone === "ZONE_1" || row.foodZone === "ZONE_2") {
      zones[row.foodZone].allocatedRecipients = Number(row.count);
    }
  }

  const redemptionRows = await prisma.$queryRaw<
    Array<{
      redeemedAtOperatorZone: string | null;
      servingSlot: string;
      count: bigint;
    }>
  >`
    SELECT
      cr."redeemedAtOperatorZone"::text AS "redeemedAtOperatorZone",
      cr."servingSlot"::text AS "servingSlot",
      COUNT(*)::bigint AS count
    FROM coupon_redemptions cr
    INNER JOIN coupons c ON c.id = cr."couponId"
    INNER JOIN coupon_recipients r ON r.id = c."recipientId"
    WHERE r."eventId" = ${eventId}
      AND cr."redeemedOn" = ${date}::date
    GROUP BY cr."redeemedAtOperatorZone", cr."servingSlot"
  `;

  const unknownPreZone = {
    lunchRedemptions: 0,
    morningRefreshmentRedemptions: 0,
    afternoonRefreshmentRedemptions: 0,
  };

  for (const row of redemptionRows) {
    const count = Number(row.count);
    const zone = row.redeemedAtOperatorZone;
    const target =
      zone === "ZONE_1"
        ? zones.ZONE_1
        : zone === "ZONE_2"
          ? zones.ZONE_2
          : null;
    if (row.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.LUNCH) {
      if (target) target.lunchRedemptions += count;
      else unknownPreZone.lunchRedemptions += count;
      continue;
    }
    if (row.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING) {
      if (target) target.morningRefreshmentRedemptions += count;
      else unknownPreZone.morningRefreshmentRedemptions += count;
      continue;
    }
    if (row.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON) {
      if (target) target.afternoonRefreshmentRedemptions += count;
      else unknownPreZone.afternoonRefreshmentRedemptions += count;
    }
  }

  const combined: FoodCouponStatisticsResult["combined"] = {
    allocatedRecipients:
      zones.ZONE_1.allocatedRecipients + zones.ZONE_2.allocatedRecipients,
    lunchRedemptions:
      zones.ZONE_1.lunchRedemptions +
      zones.ZONE_2.lunchRedemptions +
      unknownPreZone.lunchRedemptions,
    morningRefreshmentRedemptions:
      zones.ZONE_1.morningRefreshmentRedemptions +
      zones.ZONE_2.morningRefreshmentRedemptions +
      unknownPreZone.morningRefreshmentRedemptions,
    afternoonRefreshmentRedemptions:
      zones.ZONE_1.afternoonRefreshmentRedemptions +
      zones.ZONE_2.afternoonRefreshmentRedemptions +
      unknownPreZone.afternoonRefreshmentRedemptions,
    unknownLunchRedemptions: unknownPreZone.lunchRedemptions,
    unknownMorningRefreshmentRedemptions: unknownPreZone.morningRefreshmentRedemptions,
    unknownAfternoonRefreshmentRedemptions: unknownPreZone.afternoonRefreshmentRedemptions,
  };

  return { eventId, date, zones, unknownPreZone, combined };
}