import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import type { FoodZone } from "@/lib/coupons/food-zone";
import { wrongZoneMessage } from "@/lib/coupons/food-zone";
import {
  COUPON_NOT_ISSUED_MESSAGE,
  buildFoodSearchResults,
  foodSearchQueryAccepted,
  type FoodSearchCandidate,
  type FoodSearchCoupon,
} from "@/lib/coupons/food-manual-search";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { attendanceDateKey } from "@/lib/registration-attendance";
import { redeemFoodCoupon, type FoodRedemptionResult } from "@/lib/server/coupons/redeem";
import { assertFoodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
import { prisma } from "@/lib/server/prisma";

const SEARCH_POOL = 80;

export async function searchFoodRecipients(input: {
  query: string;
  operatorZone: FoodZone | null;
  eventId?: string;
  now?: Date;
}) {
  if (!input.operatorZone) {
    return { outcome: "operator_unassigned" as const, results: [] };
  }
  assertFoodCouponsEnabled();
  const query = input.query.trim();
  if (!foodSearchQueryAccepted(query)) {
    return { outcome: "query" as const, results: [] };
  }
  const eventId = input.eventId ?? CURRENT_EVENT_ID;
  const digits = query.replace(/\D/g, "");
  const employees = await prisma.couponEmployee.findMany({
    where: {
      eventId,
      deletedAt: null,
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        ...(digits.length >= 4
          ? [{ mobileLast10: { contains: digits } }, { mobileNumber: { contains: digits } }]
          : []),
      ],
    },
    include: { group: { select: { name: true } } },
    take: SEARCH_POOL,
    orderBy: [{ name: "asc" }],
  });
  const partners = await prisma.partner.findMany({
    select: { id: true, name: true, portalRepresentatives: true },
  });
  const candidates: FoodSearchCandidate[] = employees.map((employee) => ({
    mobileLast10: employee.mobileLast10,
    name: employee.name,
    designation: employee.designation,
    institution: employee.institution,
    source: "employee",
    groupName: employee.group?.name ?? null,
    mobileNumber: employee.mobileNumber,
  }));
  const needle = query.toLowerCase();
  for (const partner of partners) {
    const submissions = Array.isArray(partner.portalRepresentatives)
      ? partner.portalRepresentatives
      : [];
    for (const submission of submissions) {
      if (!submission || typeof submission !== "object") continue;
      const record = submission as { eventId?: unknown; representatives?: unknown };
      if (record.eventId !== eventId || !Array.isArray(record.representatives)) continue;
      for (const representative of record.representatives) {
        if (!representative || typeof representative !== "object") continue;
        const row = representative as { name?: unknown; designation?: unknown; phone?: unknown };
        const phone = typeof row.phone === "string" ? row.phone : "";
        const mobile = normalizeIndianMobileInput(phone);
        if (!mobile) continue;
        const name = typeof row.name === "string" ? row.name.trim() : "";
        const matchesName = name.toLowerCase().includes(needle) && needle.length >= 2;
        const matchesMobile = digits.length >= 4 && (mobile.includes(digits) || phone.includes(digits));
        if (!matchesName && !matchesMobile) continue;
    candidates.push({
      mobileLast10: mobile,
      name: name || "Representative",
      designation: typeof row.designation === "string" ? row.designation.trim() : "",
      institution: partner.name,
      source: "representative",
      groupName: null,
      mobileNumber: mobile,
    });
      }
    }
  }
  const mobiles = [...new Set(candidates.map((candidate) => candidate.mobileLast10))];
  const recipients = mobiles.length
    ? await prisma.couponRecipient.findMany({
        where: { eventId, mobileLast10: { in: mobiles } },
        include: {
          coupons: {
            select: {
              mealType: true,
              revokedAt: true,
              redemptions: {
                select: { servingSlot: true, redeemedAt: true, redeemedOn: true },
              },
            },
          },
        },
      })
    : [];
  const recipientZoneByMobile = new Map<string, FoodZone>();
  const couponsByMobile = new Map<string, FoodSearchCoupon[]>();
  for (const recipient of recipients) {
    recipientZoneByMobile.set(recipient.mobileLast10, recipient.foodZone);
    couponsByMobile.set(
      recipient.mobileLast10,
      recipient.coupons.map((coupon) => ({
        mealType: coupon.mealType,
        revoked: Boolean(coupon.revokedAt),
        redemptions: coupon.redemptions.map((redemption) => ({
          servingSlot: redemption.servingSlot,
          redeemedAt: redemption.redeemedAt.toISOString(),
          redeemedOn: attendanceDateKey(redemption.redeemedOn),
        })),
      }))
    );
  }
  return {
    outcome: "ok" as const,
    results: buildFoodSearchResults({
      query,
      operatorZone: input.operatorZone,
      candidates,
      recipientZoneByMobile,
      couponsByMobile,
      now: input.now ?? new Date(),
    }),
  };
}

export async function redeemFoodCouponManually(input: {
  operatorId: string;
  operatorZone: FoodZone | null;
  mobileLast10: string;
  meal: "LUNCH" | "SNACKS";
  idempotencyKey: string;
  eventId?: string;
  now?: Date;
}): Promise<FoodRedemptionResult | { outcome: "not_issued" | "revoked"; message: string }> {
  assertFoodCouponsEnabled();
  if (!input.operatorZone) {
    return {
      outcome: "operator_unassigned",
      message: "This account is not assigned to a Food Zone. Contact a Superuser.",
    };
  }
  const mobile = normalizeIndianMobileInput(input.mobileLast10) ?? "";
  if (!mobile) return { outcome: "invalid" };
  const eventId = input.eventId ?? CURRENT_EVENT_ID;
  const recipient = await prisma.couponRecipient.findUnique({
    where: { eventId_mobileLast10: { eventId, mobileLast10: mobile } },
    include: { coupons: true },
  });
  if (!recipient) {
    return { outcome: "not_issued", message: COUPON_NOT_ISSUED_MESSAGE };
  }
  if (recipient.foodZone !== input.operatorZone) {
    return {
      outcome: "wrong_zone",
      recipientZone: recipient.foodZone,
      message: wrongZoneMessage(recipient.foodZone),
    };
  }
  const coupon = recipient.coupons.find((row) => row.mealType === input.meal);
  if (!coupon) {
    return { outcome: "not_issued", message: COUPON_NOT_ISSUED_MESSAGE };
  }
  if (coupon.revokedAt) {
    return { outcome: "revoked", message: "This coupon is no longer valid." };
  }
  return redeemFoodCoupon({
    qrPayload: foodCouponQrPayload(coupon.token),
    operatorId: input.operatorId,
    idempotencyKey: input.idempotencyKey,
    now: input.now,
  });
}
