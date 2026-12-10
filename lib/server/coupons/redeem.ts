import { randomUUID } from "node:crypto";

import { Prisma, type CouponRedemptionServingSlot as PrismaServingSlot } from "@/lib/generated/prisma/client";
import { isFoodCouponQrPayload, FOOD_COUPON_QR_PREFIX } from "@/lib/coupons/food-coupon";
import {
  COUPON_REDEMPTION_SERVING_SLOT,
  type CouponRedemptionServingSlot,
  legacyRefreshmentSlotsBlockAllNewRedemptions,
  refreshmentEligibilityAt,
  servingSlotForRefreshment,
} from "@/lib/coupons/redemption-serving";
import {
  attendanceDateForStorage,
  istCalendarDate,
} from "@/lib/registration-attendance";
import { prisma } from "@/lib/server/prisma";

type PrismaTransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export type FoodRedemptionMeal = "LUNCH" | "SNACKS";

export type FoodRedemptionServing =
  | "LUNCH"
  | "REFRESHMENT_FIRST"
  | "REFRESHMENT_SECOND";

export type FoodRedemptionResult =
  | {
      outcome: "redeemed" | "already_redeemed";
      meal: FoodRedemptionMeal;
      serving: FoodRedemptionServing;
      recipientName: string;
      designation: string | null;
      institution: string;
      redeemedAt: string;
      redemptionDate: string;
    }
  | { outcome: "invalid" | "registration_qr" | "unknown" | "refreshment_blocked_hours" };

type CouponMatch = {
  id: string;
  mealType: FoodRedemptionMeal;
  recipientName: string;
  designation: string | null;
  institution: string;
};

export type FoodRedemptionStore = {
  findByToken: (token: string) => Promise<CouponMatch | null>;
  insertRedemption: (input: {
    couponId: string;
    redemptionDate: string;
    redeemedAt: Date;
    operatorId: string;
    servingSlot: CouponRedemptionServingSlot;
  }) => Promise<{ ok: true } | { conflict: true }>;
  listRedemptionsForDate: (
    couponId: string,
    redemptionDate: string
  ) => Promise<Array<{ servingSlot: CouponRedemptionServingSlot; redeemedAt: Date }>>;
};

export function parseFoodCouponScan(payload: string): { token: string } | { outcome: "invalid" | "registration_qr" } {
  const trimmed = payload.trim();
  if (!trimmed) return { outcome: "invalid" };
  if (!trimmed.startsWith(FOOD_COUPON_QR_PREFIX)) {
    if (/^reg-/i.test(trimmed) || /^CU-/i.test(trimmed)) {
      return { outcome: "registration_qr" };
    }
    return { outcome: "invalid" };
  }
  if (!isFoodCouponQrPayload(trimmed)) return { outcome: "invalid" };
  const token = trimmed.slice(FOOD_COUPON_QR_PREFIX.length);
  if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) return { outcome: "invalid" };
  return { token };
}

function servingForSlot(slot: CouponRedemptionServingSlot): FoodRedemptionServing {
  switch (slot) {
    case COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING:
      return "REFRESHMENT_FIRST";
    case COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON:
      return "REFRESHMENT_SECOND";
    default:
      return "LUNCH";
  }
}

function slotForMeal(meal: FoodRedemptionMeal, servingSlot: CouponRedemptionServingSlot): FoodRedemptionServing {
  if (meal === "LUNCH") return "LUNCH";
  if (servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING) {
    return "REFRESHMENT_FIRST";
  }
  return "REFRESHMENT_SECOND";
}

type LockedCouponRow = {
  id: string;
  mealType: FoodRedemptionMeal;
  revokedAt: Date | null;
  recipientName: string;
  designation: string | null;
  institution: string;
  sourceKind: string;
  sourceEmployeeId: string | null;
};

/** Serialize redemption vs employee revoke: lock coupon row, then active employee row when applicable. */
export function createPrismaRedemptionStore(tx: PrismaTransactionClient): FoodRedemptionStore {
  return {
    async findByToken(token) {
      const peek = await tx.coupon.findUnique({
        where: { token },
        select: {
          id: true,
          mealType: true,
          revokedAt: true,
          recipient: {
            select: {
              recipientName: true,
              designation: true,
              institution: true,
              sourceKind: true,
              sourceEmployeeId: true,
            },
          },
        },
      });
      if (!peek) return null;
      if (peek.recipient.sourceKind === "employee" && peek.recipient.sourceEmployeeId) {
        const activeEmployee = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM coupon_employees
          WHERE id = ${peek.recipient.sourceEmployeeId} AND "deletedAt" IS NULL
          FOR UPDATE
        `;
        if (!activeEmployee[0]) return null;
      }
      const rows = await tx.$queryRaw<LockedCouponRow[]>`
        SELECT c.id,
               c."mealType"::text AS "mealType",
               c."revokedAt",
               r."recipientName",
               r.designation,
               r.institution,
               r."sourceKind",
               r."sourceEmployeeId"
        FROM coupons c
        INNER JOIN coupon_recipients r ON r.id = c."recipientId"
        WHERE c.token = ${token}
        FOR UPDATE OF c
      `;
      const coupon = rows[0];
      if (!coupon || coupon.revokedAt) return null;
      return {
        id: coupon.id,
        mealType: coupon.mealType,
        recipientName: coupon.recipientName,
        designation: coupon.designation,
        institution: coupon.institution,
      };
    },
    async insertRedemption(input) {
      try {
        await tx.couponRedemption.create({
          data: {
            id: randomUUID(),
            couponId: input.couponId,
            redeemedOn: attendanceDateForStorage(input.redemptionDate),
            redeemedAt: input.redeemedAt,
            operatorId: input.operatorId,
            servingSlot: input.servingSlot as PrismaServingSlot,
          },
        });
        return { ok: true };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return { conflict: true };
        }
        throw error;
      }
    },
    async listRedemptionsForDate(couponId, redemptionDate) {
      const rows = await tx.couponRedemption.findMany({
        where: {
          couponId,
          redeemedOn: attendanceDateForStorage(redemptionDate),
        },
        select: { servingSlot: true, redeemedAt: true },
      });
      return rows.map((row) => ({
        servingSlot: row.servingSlot,
        redeemedAt: row.redeemedAt,
      }));
    },
  };
}

function baseRecipient(coupon: CouponMatch) {
  return {
    meal: coupon.mealType,
    recipientName: coupon.recipientName,
    designation: coupon.designation,
    institution: coupon.institution,
  };
}

async function redeemLunch(
  coupon: CouponMatch,
  input: { operatorId: string; now: Date; redemptionDate: string },
  store: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  const servingSlot = COUPON_REDEMPTION_SERVING_SLOT.LUNCH;
  const inserted = await store.insertRedemption({
    couponId: coupon.id,
    redemptionDate: input.redemptionDate,
    redeemedAt: input.now,
    operatorId: input.operatorId,
    servingSlot,
  });
  if ("conflict" in inserted) {
    const existing = (
      await store.listRedemptionsForDate(coupon.id, input.redemptionDate)
    ).find((row) => row.servingSlot === servingSlot);
    return {
      outcome: "already_redeemed",
      serving: "LUNCH",
      ...baseRecipient(coupon),
      redeemedAt: (existing?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  return {
    outcome: "redeemed",
    serving: "LUNCH",
    ...baseRecipient(coupon),
    redeemedAt: input.now.toISOString(),
    redemptionDate: input.redemptionDate,
  };
}

async function redeemRefreshment(
  coupon: CouponMatch,
  input: { operatorId: string; now: Date; redemptionDate: string },
  store: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  const eligibility = refreshmentEligibilityAt(input.now);
  if (eligibility.kind === "blocked_window") {
    return { outcome: "refreshment_blocked_hours" };
  }
  const targetSlot = servingSlotForRefreshment(eligibility);
  if (!targetSlot) return { outcome: "refreshment_blocked_hours" };

  const existing = await store.listRedemptionsForDate(coupon.id, input.redemptionDate);
  const slots = existing.map((row) => row.servingSlot);
  if (legacyRefreshmentSlotsBlockAllNewRedemptions(slots)) {
    const legacy = existing[0];
    return {
      outcome: "already_redeemed",
      serving: slotForMeal("SNACKS", legacy?.servingSlot ?? targetSlot),
      ...baseRecipient(coupon),
      redeemedAt: (legacy?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }

  const morningTaken = slots.includes(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING);
  const afternoonTaken = slots.includes(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON);

  if (targetSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING && morningTaken) {
    const row = existing.find(
      (item) => item.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING
    );
    return {
      outcome: "already_redeemed",
      serving: "REFRESHMENT_FIRST",
      ...baseRecipient(coupon),
      redeemedAt: (row?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  if (targetSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON && afternoonTaken) {
    const row = existing.find(
      (item) => item.servingSlot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON
    );
    return {
      outcome: "already_redeemed",
      serving: "REFRESHMENT_SECOND",
      ...baseRecipient(coupon),
      redeemedAt: (row?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }

  const inserted = await store.insertRedemption({
    couponId: coupon.id,
    redemptionDate: input.redemptionDate,
    redeemedAt: input.now,
    operatorId: input.operatorId,
    servingSlot: targetSlot,
  });
  if ("conflict" in inserted) {
    const row = existing.find((item) => item.servingSlot === targetSlot);
    return {
      outcome: "already_redeemed",
      serving: servingForSlot(targetSlot),
      ...baseRecipient(coupon),
      redeemedAt: (row?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  return {
    outcome: "redeemed",
    serving: servingForSlot(targetSlot),
    ...baseRecipient(coupon),
    redeemedAt: input.now.toISOString(),
    redemptionDate: input.redemptionDate,
  };
}

async function redeemFoodCouponWithStore(
  input: { qrPayload: string; operatorId: string; now?: Date },
  store: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  const parsed = parseFoodCouponScan(input.qrPayload);
  if ("outcome" in parsed) return parsed;
  const coupon = await store.findByToken(parsed.token);
  if (!coupon) return { outcome: "unknown" };
  const now = input.now ?? new Date();
  const redemptionDate = istCalendarDate(now);
  if (coupon.mealType === "LUNCH") {
    return redeemLunch(coupon, { operatorId: input.operatorId, now, redemptionDate }, store);
  }
  return redeemRefreshment(coupon, { operatorId: input.operatorId, now, redemptionDate }, store);
}

export async function redeemFoodCoupon(
  input: { qrPayload: string; operatorId: string; now?: Date },
  store?: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  if (store) {
    return redeemFoodCouponWithStore(input, store);
  }
  return prisma.$transaction(
    async (tx) => redeemFoodCouponWithStore(input, createPrismaRedemptionStore(tx)),
    { maxWait: 15_000, timeout: 20_000 }
  );
}