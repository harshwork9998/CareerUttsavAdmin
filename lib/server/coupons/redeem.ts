import { randomUUID } from "node:crypto";

import { Prisma, type CouponRedemptionServingSlot as PrismaServingSlot } from "@/lib/generated/prisma/client";
import type { FoodZone } from "@/lib/coupons/food-zone";
import { wrongZoneMessage } from "@/lib/coupons/food-zone";
import { isFoodCouponQrPayload, FOOD_COUPON_QR_PREFIX } from "@/lib/coupons/food-coupon";
import { isOrganizerDesignation, planSlotRedemption } from "@/lib/coupons/organizer-redemption";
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
import { assertFoodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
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
      unlimited?: boolean;
    }
  | {
      outcome: "organizer_cooldown";
      meal: FoodRedemptionMeal;
      serving: FoodRedemptionServing;
      recipientName: string;
      designation: string | null;
      institution: string;
      redeemedAt: string;
      redemptionDate: string;
      unlimited: true;
      message: string;
    }
  | { outcome: "invalid" | "registration_qr" | "unknown" | "refreshment_blocked_hours" }
  | { outcome: "wrong_zone"; recipientZone: FoodZone; message: string }
  | { outcome: "operator_unassigned"; message: string };

type CouponMatch = {
  id: string;
  mealType: FoodRedemptionMeal;
  recipientName: string;
  designation: string | null;
  institution: string;
  recipientZone: FoodZone;
  sourceKind?: string;
  liveEmployeeDesignation?: string | null;
};

export type FoodRedemptionStore = {
  findByToken: (token: string) => Promise<CouponMatch | null>;
  insertRedemption: (input: {
    couponId: string;
    redemptionDate: string;
    redeemedAt: Date;
    operatorId: string;
    servingSlot: CouponRedemptionServingSlot;
    operatorZone: FoodZone;
    unlimitedRepeat?: boolean;
    idempotencyKey?: string | null;
  }) => Promise<{ ok: true } | { conflict: true }>;
  listRedemptionsForDate: (
    couponId: string,
    redemptionDate: string
  ) => Promise<
    Array<{
      servingSlot: CouponRedemptionServingSlot;
      redeemedAt: Date;
      idempotencyKey?: string | null;
      unlimitedRepeat?: boolean;
    }>
  >;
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
  foodZone: FoodZone;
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
              foodZone: true,
            },
          },
        },
      });
      if (!peek) return null;
      let liveDesignation: string | null = null;
      if (peek.recipient.sourceKind === "employee" && peek.recipient.sourceEmployeeId) {
        const activeEmployee = await tx.$queryRaw<Array<{ id: string; designation: string }>>`
          SELECT id, designation FROM coupon_employees
          WHERE id = ${peek.recipient.sourceEmployeeId} AND "deletedAt" IS NULL
          FOR UPDATE
        `;
        if (!activeEmployee[0]) return null;
        liveDesignation = activeEmployee[0].designation;
      }
      const rows = await tx.$queryRaw<LockedCouponRow[]>`
        SELECT c.id,
               c."mealType"::text AS "mealType",
               c."revokedAt",
               r."recipientName",
               r.designation,
               r.institution,
               r."sourceKind",
               r."sourceEmployeeId",
               r."foodZone"::text AS "foodZone"
        FROM coupons c
        INNER JOIN coupon_recipients r ON r.id = c."recipientId"
        WHERE c.token = ${token}
        FOR UPDATE OF c, r
      `;
      const coupon = rows[0];
      if (!coupon || coupon.revokedAt) return null;
      return {
        id: coupon.id,
        mealType: coupon.mealType,
        recipientName: coupon.recipientName,
        designation: coupon.designation,
        institution: coupon.institution,
        recipientZone: coupon.foodZone as FoodZone,
        sourceKind: coupon.sourceKind,
        liveEmployeeDesignation: liveDesignation,
      };
    },
    async insertRedemption(input) {
      await tx.$executeRaw`SAVEPOINT coupon_redeem_insert`;
      try {
        await tx.couponRedemption.create({
          data: {
            id: randomUUID(),
            couponId: input.couponId,
            redeemedOn: attendanceDateForStorage(input.redemptionDate),
            redeemedAt: input.redeemedAt,
            operatorId: input.operatorId,
            servingSlot: input.servingSlot as PrismaServingSlot,
            redeemedAtOperatorZone: input.operatorZone,
            unlimitedRepeat: input.unlimitedRepeat ?? false,
            idempotencyKey: input.idempotencyKey ?? null,
          },
        });
        await tx.$executeRaw`RELEASE SAVEPOINT coupon_redeem_insert`;
        return { ok: true };
      } catch (error) {
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT coupon_redeem_insert`;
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
        select: {
          servingSlot: true,
          redeemedAt: true,
          idempotencyKey: true,
          unlimitedRepeat: true,
        },
      });
      return rows.map((row) => ({
        servingSlot: row.servingSlot,
        redeemedAt: row.redeemedAt,
        idempotencyKey: row.idempotencyKey,
        unlimitedRepeat: row.unlimitedRepeat,
      }));
    },
  };
}

function baseRecipient(coupon: CouponMatch) {
  return {
    recipientName: coupon.recipientName,
    designation: coupon.designation,
    institution: coupon.institution,
  };
}

const COOLDOWN_MESSAGE =
  "This coupon was just redeemed. Start a new scan before serving again.";

function displayedDesignation(coupon: CouponMatch): string | null {
  if (coupon.sourceKind === "employee") return coupon.liveEmployeeDesignation ?? null;
  return coupon.designation;
}

function isLiveOrganizer(coupon: CouponMatch): boolean {
  return coupon.sourceKind === "employee" && isOrganizerDesignation(coupon.liveEmployeeDesignation);
}

async function applySlotPlan(
  coupon: CouponMatch,
  input: {
    operatorId: string;
    now: Date;
    redemptionDate: string;
    operatorZone: FoodZone;
    idempotencyKey?: string | null;
  },
  store: FoodRedemptionStore,
  slot: CouponRedemptionServingSlot,
  meal: FoodRedemptionMeal
): Promise<FoodRedemptionResult> {
  const serving = slotForMeal(meal, slot);
  const loadRows = () => store.listRedemptionsForDate(coupon.id, input.redemptionDate);
  const existing = await loadRows();
  const plan = planSlotRedemption({
    organizer: isLiveOrganizer(coupon),
    slot,
    now: input.now,
    idempotencyKey: input.idempotencyKey ?? null,
    rows: existing.map((row) => ({
      servingSlot: row.servingSlot,
      redeemedAt: row.redeemedAt,
      idempotencyKey: row.idempotencyKey ?? null,
      unlimitedRepeat: row.unlimitedRepeat ?? false,
    })),
    legacyBlocksNewRefreshment: legacyRefreshmentSlotsBlockAllNewRedemptions(
      existing.map((row) => row.servingSlot)
    ),
  });
  const recipient = { ...baseRecipient(coupon), designation: displayedDesignation(coupon) };
  if (plan.kind === "replay") {
    return {
      outcome: "redeemed",
      meal,
      serving,
      ...recipient,
      unlimited: isLiveOrganizer(coupon),
      redeemedAt: plan.redeemedAt.toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  if (plan.kind === "already") {
    return {
      outcome: "already_redeemed",
      meal,
      serving,
      ...recipient,
      unlimited: isLiveOrganizer(coupon),
      redeemedAt: plan.redeemedAt.toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  if (plan.kind === "cooldown") {
    return {
      outcome: "organizer_cooldown",
      meal,
      serving,
      ...recipient,
      unlimited: true,
      message: COOLDOWN_MESSAGE,
      redeemedAt: plan.redeemedAt.toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  const inserted = await store.insertRedemption({
    couponId: coupon.id,
    redemptionDate: input.redemptionDate,
    redeemedAt: input.now,
    operatorId: input.operatorId,
    servingSlot: slot,
    operatorZone: input.operatorZone,
    unlimitedRepeat: plan.unlimitedRepeat,
    idempotencyKey: input.idempotencyKey ?? null,
  });
  if ("conflict" in inserted) {
    const again = await loadRows();
    const replay = input.idempotencyKey
      ? again.find((row) => row.idempotencyKey === input.idempotencyKey)
      : undefined;
    return {
      outcome: replay ? "redeemed" : "already_redeemed",
      meal,
      serving,
      ...recipient,
      unlimited: isLiveOrganizer(coupon),
      redeemedAt: (replay?.redeemedAt ?? again.find((row) => row.servingSlot === slot)?.redeemedAt ?? input.now).toISOString(),
      redemptionDate: input.redemptionDate,
    };
  }
  return {
    outcome: "redeemed",
    meal,
    serving,
    ...recipient,
    unlimited: plan.unlimitedRepeat,
    redeemedAt: input.now.toISOString(),
    redemptionDate: input.redemptionDate,
  };
}

async function redeemLunch(
  coupon: CouponMatch,
  input: {
    operatorId: string;
    now: Date;
    redemptionDate: string;
    operatorZone: FoodZone;
    idempotencyKey?: string | null;
  },
  store: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  return applySlotPlan(coupon, input, store, COUPON_REDEMPTION_SERVING_SLOT.LUNCH, "LUNCH");
}

async function redeemRefreshment(
  coupon: CouponMatch,
  input: {
    operatorId: string;
    now: Date;
    redemptionDate: string;
    operatorZone: FoodZone;
    idempotencyKey?: string | null;
  },
  store: FoodRedemptionStore
): Promise<FoodRedemptionResult> {
  const eligibility = refreshmentEligibilityAt(input.now);
  if (eligibility.kind === "blocked_window") {
    return { outcome: "refreshment_blocked_hours" };
  }
  const targetSlot = servingSlotForRefreshment(eligibility);
  if (!targetSlot) return { outcome: "refreshment_blocked_hours" };
  return applySlotPlan(coupon, input, store, targetSlot, "SNACKS");
}

async function redeemFoodCouponWithStore(
  input: { qrPayload: string; operatorId: string; now?: Date; idempotencyKey?: string | null },
  store: FoodRedemptionStore,
  operatorZone: FoodZone
): Promise<FoodRedemptionResult> {
  const parsed = parseFoodCouponScan(input.qrPayload);
  if ("outcome" in parsed) return parsed;
  const coupon = await store.findByToken(parsed.token);
  if (!coupon) return { outcome: "unknown" };
  if (coupon.recipientZone !== operatorZone) {
    return {
      outcome: "wrong_zone",
      recipientZone: coupon.recipientZone,
      message: wrongZoneMessage(coupon.recipientZone),
    };
  }
  const now = input.now ?? new Date();
  const redemptionDate = istCalendarDate(now);
  const base = {
    operatorId: input.operatorId,
    now,
    redemptionDate,
    operatorZone,
    idempotencyKey: input.idempotencyKey ?? null,
  };
  if (coupon.mealType === "LUNCH") {
    return redeemLunch(coupon, base, store);
  }
  return redeemRefreshment(coupon, base, store);
}

export async function redeemFoodCoupon(
  input: { qrPayload: string; operatorId: string; now?: Date; idempotencyKey?: string | null },
  store?: FoodRedemptionStore,
  operatorZoneForTest?: FoodZone
): Promise<FoodRedemptionResult> {
  assertFoodCouponsEnabled();
  if (store) {
    if (!operatorZoneForTest) {
      throw new Error("operatorZoneForTest is required with an injected store");
    }
    return redeemFoodCouponWithStore(input, store, operatorZoneForTest);
  }
  return prisma.$transaction(
    async (tx) => {
      const operatorRows = await tx.$queryRaw<Array<{ foodOperatorZone: string | null }>>`
        SELECT "foodOperatorZone"::text AS "foodOperatorZone"
        FROM admin_users
        WHERE id = ${input.operatorId}
        FOR UPDATE
      `;
      const zoneRaw = operatorRows[0]?.foodOperatorZone;
      if (!zoneRaw) {
        return {
          outcome: "operator_unassigned",
          message: "This account is not assigned to a Food Zone. Contact a Superuser.",
        } satisfies FoodRedemptionResult;
      }
      const operatorZone = zoneRaw as FoodZone;
      return redeemFoodCouponWithStore(input, createPrismaRedemptionStore(tx), operatorZone);
    },
    { maxWait: 15_000, timeout: 20_000 }
  );
}