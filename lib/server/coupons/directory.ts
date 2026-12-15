import type { FoodZone } from "@/lib/coupons/food-zone";
import { foodZoneLabel } from "@/lib/coupons/food-zone";
import { COUPON_REDEMPTION_SERVING_SLOT } from "@/lib/coupons/redemption-serving";
import type {
  CouponIssuanceView,
  CouponRedemptionView,
  RecipientDirectoryMeta,
} from "@/lib/coupons/representatives";
import { universityCardsFromPartners } from "@/lib/coupons/representatives";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { attendanceDateKey, istCalendarDate } from "@/lib/registration-attendance";
import { prisma } from "@/lib/server/prisma";

type CouponRow = {
  mealType: string;
  deliveryStatus: string;
  dispatchKind: string | null;
  lastError: string | null;
  attempts: { status: string; dispatchKind: string | null; lastError: string | null }[];
  redemptions: {
    redeemedOn: Date;
    redeemedAt: Date;
    servingSlot: string;
    redeemedAtOperatorZone: string | null;
    operator: { name: string } | null;
  }[];
};

function servingLabelForHistory(meal: "LUNCH" | "SNACKS", servingSlot: string): string {
  if (meal === "LUNCH") return "Lunch Lounge";
  if (servingSlot === "REFRESHMENT_MORNING") return "Refreshment — first serving";
  if (servingSlot === "REFRESHMENT_AFTERNOON") return "Refreshment — second serving";
  if (servingSlot === "REFRESHMENT_HISTORICAL_AMBIGUOUS") {
    return "Refreshment — historical (1–3 PM IST)";
  }
  if (servingSlot === "REFRESHMENT_DAILY_LEGACY") return "Refreshment — legacy daily";
  return "Refreshment Pass";
}

function issuanceFromCoupons(
  recipientName: string,
  designation: string | null,
  institution: string,
  coupons: CouponRow[],
  today: string
): CouponIssuanceView {
  const lunch = coupons.find((coupon) => coupon.mealType === "LUNCH");
  const snacks = coupons.find((coupon) => coupon.mealType === "SNACKS");
  const status = (value: string | undefined): CouponIssuanceView["lunchStatus"] =>
    value === "SENDING" ||
    value === "ACCEPTED" ||
    value === "DELIVERED" ||
    value === "FAILED" ||
    value === "SENT"
      ? value
      : "NOT_SENT";
  const latestOf = (coupon: CouponRow | undefined) => {
    const latest = coupon?.attempts[0];
    return {
      status: status(latest?.status ?? coupon?.deliveryStatus),
      kind: latest?.dispatchKind ?? coupon?.dispatchKind ?? null,
      error: latest?.lastError ?? coupon?.lastError ?? null,
    };
  };
  const lunchLatest = latestOf(lunch);
  const snacksLatest = latestOf(snacks);
  const redemptions: CouponRedemptionView[] = coupons.flatMap((coupon) =>
    coupon.mealType === "LUNCH" || coupon.mealType === "SNACKS"
      ? coupon.redemptions.map((redemption) => ({
          meal: coupon.mealType as "LUNCH" | "SNACKS",
          servingLabel: servingLabelForHistory(
            coupon.mealType as "LUNCH" | "SNACKS",
            redemption.servingSlot
          ),
          redemptionDate: attendanceDateKey(redemption.redeemedOn),
          redeemedAt: redemption.redeemedAt.toISOString(),
          redemptionZone:
            redemption.redeemedAtOperatorZone === "ZONE_1" ||
            redemption.redeemedAtOperatorZone === "ZONE_2"
              ? (redemption.redeemedAtOperatorZone as FoodZone)
              : null,
          redemptionZoneLabel:
            redemption.redeemedAtOperatorZone === "ZONE_1" ||
            redemption.redeemedAtOperatorZone === "ZONE_2"
              ? foodZoneLabel(redemption.redeemedAtOperatorZone as FoodZone)
              : null,
          operatorName: redemption.operator?.name ?? "Unknown operator",
        }))
      : []
  );
  redemptions.sort((a, b) => (a.redeemedAt < b.redeemedAt ? 1 : -1));
  return {
    recipientName,
    designation,
    institution,
    lunchStatus: status(lunch?.deliveryStatus),
    snacksStatus: status(snacks?.deliveryStatus),
    lunchDispatch: lunch?.dispatchKind ?? null,
    snacksDispatch: snacks?.dispatchKind ?? null,
    lunchLatestStatus: lunch ? lunchLatest.status : null,
    snacksLatestStatus: snacks ? snacksLatest.status : null,
    lunchLatestKind: lunchLatest.kind,
    snacksLatestKind: snacksLatest.kind,
    lunchLatestError: lunchLatest.error,
    snacksLatestError: snacksLatest.error,
    lunchRedeemedToday: redemptions.some(
      (row) => row.meal === "LUNCH" && row.redemptionDate === today
    ),
    snacksRedeemedToday: redemptions.some(
      (row) => row.meal === "SNACKS" && row.redemptionDate === today
    ),
    refreshmentMorningRedeemedToday: coupons.some((coupon) =>
      coupon.mealType === "SNACKS"
        ? coupon.redemptions.some(
            (redemption) =>
              attendanceDateKey(redemption.redeemedOn) === today &&
              redemption.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING
          )
        : false
    ),
    refreshmentAfternoonRedeemedToday: coupons.some((coupon) =>
      coupon.mealType === "SNACKS"
        ? coupon.redemptions.some(
            (redemption) =>
              attendanceDateKey(redemption.redeemedOn) === today &&
              redemption.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON
          )
        : false
    ),
    redemptions,
  };
}

const couponInclude = {
  select: {
    mealType: true,
    deliveryStatus: true,
    dispatchKind: true,
    lastError: true,
    attempts: {
      orderBy: { createdAt: "desc" as const },
      take: 1,
      select: { status: true, dispatchKind: true, lastError: true },
    },
    redemptions: {
      select: {
        redeemedOn: true,
        redeemedAt: true,
        servingSlot: true,
        redeemedAtOperatorZone: true,
        operator: { select: { name: true } },
      },
      orderBy: { redeemedAt: "desc" as const },
    },
  },
};

export async function recipientMetaByMobile(eventId = CURRENT_EVENT_ID) {
  const rows = await prisma.couponRecipient.findMany({
    where: { eventId },
    select: { id: true, mobileLast10: true, foodZone: true },
  });
  const map = new Map<string, RecipientDirectoryMeta>();
  for (const row of rows) {
    map.set(row.mobileLast10, {
      recipientId: row.id,
      foodZone: row.foodZone as FoodZone,
    });
  }
  return map;
}

export async function listUniversityCouponCards(eventId = CURRENT_EVENT_ID) {
  const [partners, recipients, employees, recipientMeta] = await Promise.all([
    prisma.partner.findMany({
      select: { id: true, name: true, portalRepresentatives: true },
      orderBy: { name: "asc" },
    }),
    prisma.couponRecipient.findMany({
      where: { eventId },
      include: { coupons: couponInclude },
    }),
    prisma.couponEmployee.findMany({
      where: { eventId, deletedAt: null },
      select: { mobileLast10: true },
    }),
    recipientMetaByMobile(eventId),
  ]);
  const issuanceByMobile = new Map<string, CouponIssuanceView>();
  for (const recipient of recipients) {
    issuanceByMobile.set(
      recipient.mobileLast10,
      issuanceFromCoupons(
        recipient.recipientName,
        recipient.designation,
        recipient.institution,
        recipient.coupons,
        istCalendarDate(new Date())
      )
    );
  }
  return universityCardsFromPartners(
    partners,
    issuanceByMobile,
    eventId,
    employees,
    recipientMeta
  );
}

export async function employeeIssuanceByMobile(eventId = CURRENT_EVENT_ID) {
  const recipients = await prisma.couponRecipient.findMany({
    where: { eventId },
    include: { coupons: couponInclude },
  });
  const issuanceByMobile = new Map<string, CouponIssuanceView>();
  for (const recipient of recipients) {
    issuanceByMobile.set(
      recipient.mobileLast10,
      issuanceFromCoupons(
        recipient.recipientName,
        recipient.designation,
        recipient.institution,
        recipient.coupons,
        istCalendarDate(new Date())
      )
    );
  }
  return issuanceByMobile;
}
