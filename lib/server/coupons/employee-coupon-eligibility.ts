import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/server/prisma";

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Active employee row for coupon operations. */
export async function findActiveCouponEmployeeById(id: string) {
  return prisma.couponEmployee.findFirst({
    where: { id, deletedAt: null },
  });
}

export async function findActiveCouponEmployeeByMobile(eventId: string, mobileLast10: string) {
  return prisma.couponEmployee.findFirst({
    where: { eventId, mobileLast10, deletedAt: null },
  });
}

export async function assertCouponEmployeeTargetsActive(
  employeeIds: readonly string[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (employeeIds.length === 0) return { ok: true };
  const active = await prisma.couponEmployee.findMany({
    where: { id: { in: [...employeeIds] }, deletedAt: null },
    select: { id: true },
  });
  if (active.length !== employeeIds.length) {
    return { ok: false, error: "One or more selected employees are no longer active." };
  }
  return { ok: true };
}

export type RecipientCouponRow = {
  recipientId: string;
  sourceKind: string;
  sourceEmployeeId: string | null;
  couponId: string;
  revokedAt: Date | null;
};

/** Revoke employee-issued coupons for audit retention; partner rows on same mobile are untouched. */
export async function revokeEmployeeIssuedCoupons(employeeId: string, revokedAt: Date): Promise<number> {
  const recipients = await prisma.couponRecipient.findMany({
    where: { sourceKind: "employee", sourceEmployeeId: employeeId },
    select: { id: true, coupons: { select: { id: true } } },
  });
  if (recipients.length === 0) return 0;
  const couponIds = recipients.flatMap((row) => row.coupons.map((coupon) => coupon.id));
  const result = await prisma.coupon.updateMany({
    where: { id: { in: couponIds }, revokedAt: null },
    data: { revokedAt },
  });
  return result.count;
}

export async function isFoodCouponRedeemable(input: {
  sourceKind: string;
  sourceEmployeeId: string | null;
  revokedAt: Date | null;
}): Promise<boolean> {
  if (input.revokedAt) return false;
  if (input.sourceKind !== "employee" || !input.sourceEmployeeId) return true;
  const employee = await findActiveCouponEmployeeById(input.sourceEmployeeId);
  return Boolean(employee);
}

export async function isEmployeeKeywordCouponAvailable(recipient: {
  sourceKind: string;
  sourceEmployeeId: string | null;
}): Promise<boolean> {
  if (recipient.sourceKind !== "employee") return true;
  if (!recipient.sourceEmployeeId) return false;
  return Boolean(await findActiveCouponEmployeeById(recipient.sourceEmployeeId));
}

/**
 * Re-issue employee coupons after a deleted employee's mobile returns: new tokens, clear revoke, bind recipient.
 */
export async function rebindEmployeeRecipientForIssuance(input: {
  recipientId: string;
  employeeId: string;
  recipientName: string;
  designation: string | null;
  institution: string;
}): Promise<void> {
  const lunchToken = newToken();
  const snacksToken = newToken();
  await prisma.$transaction(async (tx) => {
    await tx.couponRecipient.update({
      where: { id: input.recipientId },
      data: {
        sourceKind: "employee",
        sourceEmployeeId: input.employeeId,
        recipientName: input.recipientName,
        designation: input.designation,
        institution: input.institution,
      },
    });
    await tx.coupon.update({
      where: { recipientId_mealType: { recipientId: input.recipientId, mealType: "LUNCH" } },
      data: { token: lunchToken, revokedAt: null },
    });
    await tx.coupon.update({
      where: { recipientId_mealType: { recipientId: input.recipientId, mealType: "SNACKS" } },
      data: { token: snacksToken, revokedAt: null },
    });
  });
}

export async function recipientRequiresEmployeeRebind(
  recipient: {
    sourceKind: string;
    sourceEmployeeId: string | null;
    coupons: Array<{ revokedAt: Date | null }>;
  },
  targetEmployeeId: string
): Promise<boolean> {
  if (recipient.sourceKind !== "employee") return false;
  if (!recipient.sourceEmployeeId) return true;
  if (recipient.sourceEmployeeId === targetEmployeeId) {
    return recipient.coupons.some((coupon) => coupon.revokedAt);
  }
  const prior = await prisma.couponEmployee.findUnique({
    where: { id: recipient.sourceEmployeeId },
    select: { deletedAt: true },
  });
  return Boolean(prior?.deletedAt);
}