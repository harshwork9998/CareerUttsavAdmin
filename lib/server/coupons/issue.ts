import { randomBytes, randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";
import { defaultFoodZoneForSourceKind } from "@/lib/coupons/food-zone";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import {
  rebindEmployeeRecipientForIssuance,
  recipientRequiresEmployeeRebind,
} from "@/lib/server/coupons/employee-coupon-eligibility";
import { assertFoodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
import { prisma } from "@/lib/server/prisma";

export type CouponIssueTarget = {
  name: string;
  designation?: string | null;
  institution: string;
  phone: string;
  sourceKind: "representative" | "employee";
  sourcePartnerId?: string | null;
  sourceEmployeeId?: string | null;
};

export type IssuedCouponPair = {
  mobileLast10: string;
  created: boolean;
  reused: boolean;
  recipientId: string;
  recipientName: string;
  designation: string | null;
  institution: string;
  lunchToken: string;
  snacksToken: string;
  deliveryStatus: "NOT_SENT" | "SENDING" | "ACCEPTED" | "DELIVERED" | "FAILED" | "SENT" | "READ";
};

export type CouponIssueFailure = {
  phone: string;
  reason: string;
};

type StoredCoupon = {
  mealType: "LUNCH" | "SNACKS";
  token: string;
  deliveryStatus: "NOT_SENT" | "SENDING" | "ACCEPTED" | "DELIVERED" | "FAILED" | "SENT" | "READ";
  revokedAt: Date | null;
};

type StoredRecipient = {
  id: string;
  eventId: string;
  mobileLast10: string;
  recipientName: string;
  designation: string | null;
  institution: string;
  sourceKind: string;
  sourceEmployeeId: string | null;
  coupons: StoredCoupon[];
};

export interface CouponIssueStore {
  findByMobile(eventId: string, mobileLast10: string): Promise<StoredRecipient | null>;
  insertRecipient(input: {
    id: string;
    eventId: string;
    mobileLast10: string;
    recipientName: string;
    designation: string | null;
    institution: string;
    sourceKind: string;
    sourcePartnerId: string | null;
    sourceEmployeeId: string | null;
    foodZone: string;
    lunchId: string;
    lunchToken: string;
    snacksId: string;
    snacksToken: string;
  }): Promise<StoredRecipient | { conflict: true }>;
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

async function supplementMissingMealCoupons(recipientId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM coupon_recipients WHERE id = ${recipientId} FOR UPDATE
    `;
    if (locked.length === 0) return;
    const existing = await tx.coupon.findMany({
      where: { recipientId },
      select: { mealType: true },
    });
    const present = new Set(existing.map((row) => row.mealType));
    for (const mealType of ["LUNCH", "SNACKS"] as const) {
      if (present.has(mealType)) continue;
      await tx.$executeRaw`
        INSERT INTO coupons (
          id, "recipientId", "mealType", token, "deliveryStatus", "issuedAt"
        ) VALUES (
          ${randomUUID()},
          ${recipientId},
          ${mealType}::"CouponMealType",
          ${newToken()},
          'NOT_SENT'::"CouponDeliveryStatus",
          NOW()
        )
        ON CONFLICT ("recipientId", "mealType") DO NOTHING
      `;
    }
  });
}

function pairFrom(recipient: StoredRecipient, created: boolean): IssuedCouponPair {
  const lunch = recipient.coupons.find((coupon) => coupon.mealType === "LUNCH");
  const snacks = recipient.coupons.find((coupon) => coupon.mealType === "SNACKS");
  if (!lunch || !snacks) {
    throw new Error("Coupon pair is incomplete");
  }
  return {
    mobileLast10: recipient.mobileLast10,
    created,
    reused: !created,
    recipientId: recipient.id,
    recipientName: recipient.recipientName,
    designation: recipient.designation,
    institution: recipient.institution,
    lunchToken: lunch.token,
    snacksToken: snacks.token,
    deliveryStatus: lunch.deliveryStatus,
  };
}

const prismaCouponStore: CouponIssueStore = {
  async findByMobile(eventId, mobileLast10) {
    const row = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId, mobileLast10 } },
      include: { coupons: true },
    });
    if (!row) return null;
    return {
      id: row.id,
      eventId: row.eventId,
      mobileLast10: row.mobileLast10,
      recipientName: row.recipientName,
      designation: row.designation,
      institution: row.institution,
      sourceKind: row.sourceKind,
      sourceEmployeeId: row.sourceEmployeeId,
      coupons: row.coupons.map((coupon) => ({
        mealType: coupon.mealType,
        token: coupon.token,
        deliveryStatus: coupon.deliveryStatus,
        revokedAt: coupon.revokedAt,
      })),
    };
  },
  async insertRecipient(input) {
    try {
      const row = await prisma.couponRecipient.create({
        data: {
          id: input.id,
          eventId: input.eventId,
          mobileLast10: input.mobileLast10,
          recipientName: input.recipientName,
          designation: input.designation,
          institution: input.institution,
          sourceKind: input.sourceKind,
          sourcePartnerId: input.sourcePartnerId,
          sourceEmployeeId: input.sourceEmployeeId,
          foodZone: input.foodZone as "ZONE_1" | "ZONE_2",
          coupons: {
            create: [
              {
                id: input.lunchId,
                mealType: "LUNCH",
                token: input.lunchToken,
                deliveryStatus: "NOT_SENT",
              },
              {
                id: input.snacksId,
                mealType: "SNACKS",
                token: input.snacksToken,
                deliveryStatus: "NOT_SENT",
              },
            ],
          },
        },
        include: { coupons: true },
      });
      return {
        id: row.id,
        eventId: row.eventId,
        mobileLast10: row.mobileLast10,
        recipientName: row.recipientName,
        designation: row.designation,
        institution: row.institution,
        sourceKind: row.sourceKind,
        sourceEmployeeId: row.sourceEmployeeId,
        coupons: row.coupons.map((coupon) => ({
          mealType: coupon.mealType,
          token: coupon.token,
          deliveryStatus: coupon.deliveryStatus,
          revokedAt: coupon.revokedAt,
        })),
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return { conflict: true };
      }
      throw error;
    }
  },
};

export async function issueCouponPairs(
  eventId: string,
  targets: readonly CouponIssueTarget[],
  store: CouponIssueStore = prismaCouponStore
): Promise<{ issued: IssuedCouponPair[]; failed: CouponIssueFailure[] }> {
  assertFoodCouponsEnabled();
  const failed: CouponIssueFailure[] = [];
  const grouped = new Map<string, CouponIssueTarget>();
  for (const target of targets) {
    const mobileLast10 = normalizeIndianMobileInput(target.phone);
    if (!mobileLast10) {
      failed.push({ phone: target.phone, reason: "Mobile number is not a valid Indian mobile" });
      continue;
    }
    if (!target.name.trim() || !target.institution.trim()) {
      failed.push({ phone: target.phone, reason: "Name and institution are required" });
      continue;
    }
    if (!grouped.has(mobileLast10)) grouped.set(mobileLast10, target);
  }

  const issued: IssuedCouponPair[] = [];
  for (const [mobileLast10, target] of grouped) {
    let existing = await store.findByMobile(eventId, mobileLast10);
    if (existing) {
      if (existing.coupons.filter((row) => !row.revokedAt).length < 2) {
        await supplementMissingMealCoupons(existing.id);
        const reloaded = await store.findByMobile(eventId, mobileLast10);
        if (!reloaded) throw new Error("Recipient could not be reloaded after supplementing coupons");
        existing = reloaded;
      }
      if (
        target.sourceKind === "employee" &&
        target.sourceEmployeeId &&
        (await recipientRequiresEmployeeRebind(existing, target.sourceEmployeeId))
      ) {
        await rebindEmployeeRecipientForIssuance({
          recipientId: existing.id,
          employeeId: target.sourceEmployeeId,
          recipientName: target.name.trim(),
          designation: target.designation?.trim() || null,
          institution: target.institution.trim(),
        });
        const rebound = await store.findByMobile(eventId, mobileLast10);
        if (!rebound) throw new Error("Rebound employee recipient could not be reloaded");
        issued.push(pairFrom(rebound, true));
        continue;
      }
      issued.push(pairFrom(existing, false));
      continue;
    }
    const defaultZone = defaultFoodZoneForSourceKind(target.sourceKind);
    if (!defaultZone) {
      failed.push({ phone: target.phone, reason: "Unsupported recipient type for food zone default" });
      continue;
    }
    const created = await store.insertRecipient({
      id: randomUUID(),
      eventId,
      mobileLast10,
      recipientName: target.name.trim(),
      designation: target.designation?.trim() || null,
      institution: target.institution.trim(),
      sourceKind: target.sourceKind,
      sourcePartnerId: target.sourcePartnerId ?? null,
      sourceEmployeeId: target.sourceEmployeeId ?? null,
      foodZone: defaultZone,
      lunchId: randomUUID(),
      lunchToken: newToken(),
      snacksId: randomUUID(),
      snacksToken: newToken(),
    });
    if ("conflict" in created) {
      const winner = await store.findByMobile(eventId, mobileLast10);
      if (!winner) throw new Error("Coupon recipient conflict could not be reloaded");
      issued.push(pairFrom(winner, false));
      continue;
    }
    issued.push(pairFrom(created, true));
  }

  return { issued, failed };
}
