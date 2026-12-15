import { randomUUID } from "node:crypto";

import type { CouponDeliveryStatus } from "@/lib/generated/prisma/client";
import {
  couponStatusAfterWebhook,
  resolveKnownDeliveryStatus,
  type CouponDeliveryState,
} from "@/lib/coupons/delivery-status";
import { prisma } from "@/lib/server/prisma";
import type { NormalizedWhatsAppStatus } from "@/lib/server/whatsapp/meta-webhook";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const RESEND_ALLOWED = ["ACCEPTED", "DELIVERED", "SENT", "FAILED"] as const;
const SEND_ALLOWED = ["NOT_SENT", "FAILED"] as const;

function asState(value: string): CouponDeliveryState {
  if (
    value === "NOT_SENT" ||
    value === "SENDING" ||
    value === "ACCEPTED" ||
    value === "DELIVERED" ||
    value === "FAILED" ||
    value === "SENT"
  ) {
    return value;
  }
  return "NOT_SENT";
}

async function lockCoupon(tx: Tx, couponId: string) {
  const rows = await tx.$queryRaw<
    Array<{
      deliveryStatus: string;
      deliveredAt: Date | null;
      acceptedAt: Date | null;
      failedAt: Date | null;
      sendInFlight: boolean;
    }>
  >`
    SELECT "deliveryStatus"::text AS "deliveryStatus",
           "deliveredAt",
           "acceptedAt",
           "failedAt",
           "sendInFlight"
    FROM coupons
    WHERE id = ${couponId}
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

async function refreshKnownStatus(tx: Tx, couponId: string): Promise<void> {
  const coupon = await lockCoupon(tx, couponId);
  if (!coupon) return;
  const attempts = await tx.couponDeliveryAttempt.findMany({
    where: { couponId },
    orderBy: { createdAt: "desc" },
    select: { status: true, lastError: true, deliveredAt: true },
  });
  const known = resolveKnownDeliveryStatus(
    asState(coupon.deliveryStatus),
    attempts.map((attempt) => asState(attempt.status))
  );
  const latest = attempts[0];
  const deliveredAttempt = attempts.find(
    (attempt) => attempt.status === "DELIVERED" && attempt.deliveredAt
  );
  await tx.coupon.update({
    where: { id: couponId },
    data: {
      deliveryStatus: known,
      ...(coupon.deliveredAt || deliveredAttempt?.deliveredAt
        ? { deliveredAt: coupon.deliveredAt ?? deliveredAttempt?.deliveredAt }
        : {}),
      lastError: latest?.status === "FAILED" ? latest.lastError : null,
    },
  });
}

export async function claimCouponSend(input: {
  couponId: string;
  mode: "send" | "resend";
  now: Date;
  staleBefore: Date;
  dispatchKind: "initial" | "retry" | "resend";
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const updated =
      input.mode === "resend"
        ? await tx.$executeRaw`
            UPDATE coupons
            SET "sendInFlight" = true,
                "sendClaimedAt" = ${input.now},
                "dispatchKind" = ${input.dispatchKind},
                "deliveryStatus" = CASE
                  WHEN "deliveryStatus" = 'DELIVERED'::"CouponDeliveryStatus" THEN "deliveryStatus"
                  ELSE 'SENDING'::"CouponDeliveryStatus"
                END
            WHERE id = ${input.couponId}
              AND (
                (
                  "sendInFlight" = false
                  AND "deliveryStatus"::text IN (${RESEND_ALLOWED[0]}, ${RESEND_ALLOWED[1]}, ${RESEND_ALLOWED[2]}, ${RESEND_ALLOWED[3]})
                )
                OR ("sendInFlight" = true AND "sendClaimedAt" < ${input.staleBefore})
              )
          `
        : await tx.$executeRaw`
            UPDATE coupons
            SET "sendInFlight" = true,
                "sendClaimedAt" = ${input.now},
                "dispatchKind" = ${input.dispatchKind},
                "deliveryStatus" = CASE
                  WHEN "deliveryStatus" = 'DELIVERED'::"CouponDeliveryStatus" THEN "deliveryStatus"
                  ELSE 'SENDING'::"CouponDeliveryStatus"
                END
            WHERE id = ${input.couponId}
              AND (
                (
                  "sendInFlight" = false
                  AND "deliveryStatus"::text IN (${SEND_ALLOWED[0]}, ${SEND_ALLOWED[1]})
                )
                OR ("sendInFlight" = true AND "sendClaimedAt" < ${input.staleBefore})
              )
          `;
    if (Number(updated) !== 1) return false;
    await tx.couponDeliveryAttempt.updateMany({
      where: { couponId: input.couponId, status: "SENDING" },
      data: { status: "FAILED", failedAt: input.now, lastError: "send_claim_expired" },
    });
    await tx.couponDeliveryAttempt.create({
      data: {
        id: randomUUID(),
        couponId: input.couponId,
        status: "SENDING",
        dispatchKind: input.dispatchKind,
        sendClaimedAt: input.now,
      },
    });
    return true;
  });
}

export async function confirmCouponClaim(input: {
  couponId: string;
  claimedAt: Date;
  now: Date;
}): Promise<Date | null> {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.coupon.updateMany({
      where: {
        id: input.couponId,
        sendInFlight: true,
        sendClaimedAt: input.claimedAt,
      },
      data: { sendClaimedAt: input.now },
    });
    if (updated.count !== 1) return null;
    await tx.couponDeliveryAttempt.updateMany({
      where: { couponId: input.couponId, status: "SENDING", sendClaimedAt: input.claimedAt },
      data: { sendClaimedAt: input.now },
    });
    return input.now;
  });
}

export async function markCouponAccepted(
  couponId: string,
  messageId: string,
  now: Date,
  claimedAt: Date
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const coupon = await lockCoupon(tx, couponId);
    if (!coupon?.sendInFlight) return false;
    const owned = await tx.coupon.findFirst({
      where: { id: couponId, sendInFlight: true, sendClaimedAt: claimedAt },
      select: { id: true },
    });
    if (!owned) return false;
    const current = asState(coupon.deliveryStatus);
    const known = resolveKnownDeliveryStatus(current, ["ACCEPTED"]);
    await tx.couponDeliveryAttempt.updateMany({
      where: { couponId, status: "SENDING" },
      data: {
        status: "ACCEPTED",
        metaMessageId: messageId,
        acceptedAt: now,
        sendClaimedAt: claimedAt,
      },
    });
    await tx.coupon.update({
      where: { id: couponId },
      data: {
        sendInFlight: false,
        metaMessageId: messageId,
        deliveryStatus: known,
        acceptedAt: current === "DELIVERED" ? coupon.acceptedAt : now,
        failedAt: known === "DELIVERED" ? coupon.failedAt : null,
        lastError: null,
      },
    });
    return true;
  });
}

export async function markCouponFailed(
  couponId: string,
  error: string,
  now: Date,
  claimedAt: Date
): Promise<boolean> {
  const message = error.slice(0, 300);
  return prisma.$transaction(async (tx) => {
    const coupon = await lockCoupon(tx, couponId);
    if (!coupon?.sendInFlight) return false;
    const owned = await tx.coupon.findFirst({
      where: { id: couponId, sendInFlight: true, sendClaimedAt: claimedAt },
      select: { id: true },
    });
    if (!owned) return false;
    const current = asState(coupon.deliveryStatus);
    const known = resolveKnownDeliveryStatus(current, ["FAILED"]);
    await tx.couponDeliveryAttempt.updateMany({
      where: { couponId, status: "SENDING" },
      data: { status: "FAILED", failedAt: now, lastError: message },
    });
    await tx.coupon.update({
      where: { id: couponId },
      data: {
        sendInFlight: false,
        deliveryStatus: known,
        lastError: message,
        ...(known === "DELIVERED" ? {} : { failedAt: now }),
      },
    });
    return true;
  });
}

type LockedAttempt = {
  id: string;
  couponId: string;
  status: string;
  deliveredAt: Date | null;
  acceptedAt: Date | null;
  failedAt: Date | null;
};

export async function applyCouponDeliveryStatus(
  status: NormalizedWhatsAppStatus
): Promise<boolean> {
  if (!status.messageId) return false;
  return prisma.$transaction(async (tx) => {
    let attempt = await tx.couponDeliveryAttempt.findUnique({
      where: { metaMessageId: status.messageId },
      select: { id: true, couponId: true },
    });
    if (!attempt) {
      const coupon = await tx.coupon.findUnique({
        where: { metaMessageId: status.messageId },
        select: {
          id: true,
          deliveryStatus: true,
          dispatchKind: true,
          sendClaimedAt: true,
          acceptedAt: true,
          deliveredAt: true,
          failedAt: true,
          lastError: true,
        },
      });
      if (!coupon) return false;
      await lockCoupon(tx, coupon.id);
      const attemptId = randomUUID();
      await tx.$executeRaw`
        INSERT INTO coupon_delivery_attempts (
          id, "couponId", "metaMessageId", "dispatchKind", status,
          "sendClaimedAt", "acceptedAt", "deliveredAt", "failedAt", "lastError", "createdAt"
        ) VALUES (
          ${attemptId},
          ${coupon.id},
          ${status.messageId},
          ${coupon.dispatchKind},
          ${coupon.deliveryStatus}::"CouponDeliveryStatus",
          ${coupon.sendClaimedAt},
          ${coupon.acceptedAt},
          ${coupon.deliveredAt},
          ${coupon.failedAt},
          ${coupon.lastError},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("metaMessageId") DO NOTHING
      `;
      attempt = await tx.couponDeliveryAttempt.findUnique({
        where: { metaMessageId: status.messageId },
        select: { id: true, couponId: true },
      });
      if (!attempt) return false;
    }
    await lockCoupon(tx, attempt.couponId);
    const locked = await tx.$queryRaw<LockedAttempt[]>`
      SELECT id, "couponId", status::text AS status, "deliveredAt", "acceptedAt", "failedAt"
      FROM coupon_delivery_attempts
      WHERE id = ${attempt.id}
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) return false;
    const next = couponStatusAfterWebhook(asState(row.status), status.status);
    if (!next) return true;
    const now = new Date();
    const error =
      status.deliveryErrors?.[0]?.deliveryErrorMessage ??
      status.deliveryErrors?.[0]?.deliveryErrorTitle ??
      "delivery_failed";
    const updated = await tx.couponDeliveryAttempt.updateMany({
      where: { id: row.id, status: asState(row.status) as CouponDeliveryStatus },
      data: {
        status: next,
        ...(next === "DELIVERED" ? { deliveredAt: row.deliveredAt ?? now } : {}),
        ...(next === "FAILED"
          ? { failedAt: row.failedAt ?? now, lastError: error.slice(0, 300) }
          : {}),
        ...(next === "ACCEPTED" ? { acceptedAt: row.acceptedAt ?? now } : {}),
      },
    });
    if (updated.count !== 1) return true;
    await refreshKnownStatus(tx, row.couponId);
    return true;
  });
}
