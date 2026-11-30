import { randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";
import { isFoodCouponQrPayload, FOOD_COUPON_QR_PREFIX } from "@/lib/coupons/food-coupon";
import {
  attendanceDateForStorage,
  istCalendarDate,
} from "@/lib/registration-attendance";
import { prisma } from "@/lib/server/prisma";

export type FoodRedemptionResult =
  | {
      outcome: "redeemed" | "already_redeemed";
      meal: "LUNCH" | "SNACKS";
      recipientName: string;
      designation: string | null;
      institution: string;
      redeemedAt: string;
      redemptionDate: string;
    }
  | { outcome: "invalid" | "registration_qr" | "unknown" };

type CouponMatch = {
  id: string;
  mealType: "LUNCH" | "SNACKS";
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
  }) => Promise<{ ok: true } | { conflict: true }>;
  findRedemption: (
    couponId: string,
    redemptionDate: string
  ) => Promise<{ redeemedAt: Date } | null>;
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

const prismaStore: FoodRedemptionStore = {
  async findByToken(token) {
    const coupon = await prisma.coupon.findUnique({
      where: { token },
      select: {
        id: true,
        mealType: true,
        recipient: {
          select: { recipientName: true, designation: true, institution: true },
        },
      },
    });
    if (!coupon) return null;
    return {
      id: coupon.id,
      mealType: coupon.mealType,
      recipientName: coupon.recipient.recipientName,
      designation: coupon.recipient.designation,
      institution: coupon.recipient.institution,
    };
  },
  async insertRedemption(input) {
    try {
      await prisma.couponRedemption.create({
        data: {
          id: randomUUID(),
          couponId: input.couponId,
          redeemedOn: attendanceDateForStorage(input.redemptionDate),
          redeemedAt: input.redeemedAt,
          operatorId: input.operatorId,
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
  async findRedemption(couponId, redemptionDate) {
    return prisma.couponRedemption.findUnique({
      where: {
        couponId_redeemedOn: {
          couponId,
          redeemedOn: attendanceDateForStorage(redemptionDate),
        },
      },
      select: { redeemedAt: true },
    });
  },
};

export async function redeemFoodCoupon(
  input: { qrPayload: string; operatorId: string; now?: Date },
  store: FoodRedemptionStore = prismaStore
): Promise<FoodRedemptionResult> {
  const parsed = parseFoodCouponScan(input.qrPayload);
  if ("outcome" in parsed) return parsed;
  const coupon = await store.findByToken(parsed.token);
  if (!coupon) return { outcome: "unknown" };
  const now = input.now ?? new Date();
  const redemptionDate = istCalendarDate(now);
  const inserted = await store.insertRedemption({
    couponId: coupon.id,
    redemptionDate,
    redeemedAt: now,
    operatorId: input.operatorId,
  });
  if ("conflict" in inserted) {
    const existing = await store.findRedemption(coupon.id, redemptionDate);
    return {
      outcome: "already_redeemed",
      meal: coupon.mealType,
      recipientName: coupon.recipientName,
      designation: coupon.designation,
      institution: coupon.institution,
      redeemedAt: (existing?.redeemedAt ?? now).toISOString(),
      redemptionDate,
    };
  }
  return {
    outcome: "redeemed",
    meal: coupon.mealType,
    recipientName: coupon.recipientName,
    designation: coupon.designation,
    institution: coupon.institution,
    redeemedAt: now.toISOString(),
    redemptionDate,
  };
}
