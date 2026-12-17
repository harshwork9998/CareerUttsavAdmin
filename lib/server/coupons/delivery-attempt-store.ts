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

const RESEND_ALLOWED = ["ACCEPTED", "DELIVERED", "SENT", "FAILED", "READ"] as const;
const PRESERVED_STATUSES = ["SENT", "DELIVERED", "READ"] as const;
const SEND_ALLOWED = ["NOT_SENT", "FAILED"] as const;

function asState(value: string): CouponDeliveryState {
  if (
    value === "NOT_SENT" ||
    value === "SENDING" ||
    value === "ACCEPTED" ||
    value === "DELIVERED" ||
    value === "FAILED" ||
    value === "SENT" ||
    value === "READ"
  ) {
    return value;
  }
  return "NOT_SENT";
}

async function lockCoupon(tx: Tx, couponId: string) {
  const rows = await tx.$queryRaw<
    Array<{
      deliveryStatus: string;
      sentAt: Date | null;
      deliveredAt: Date | null;
      readAt: Date | null;
      acceptedAt: Date | null;
      failedAt: Date | null;
      sendInFlight: boolean;
    }>
  >`
    SELECT "deliveryStatus"::text AS "deliveryStatus",
           "sentAt",
           "deliveredAt",
           "readAt",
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
    select: {
      status: true,
      lastError: true,
      metaErrorCode: true,
      sentAt: true,
      deliveredAt: true,
      readAt: true,
      failedAt: true,
    },
  });
  const known = resolveKnownDeliveryStatus(
    asState(coupon.deliveryStatus),
    attempts.map((attempt) => asState(attempt.status))
  );
  const latest = attempts[0];
  const sentAt = attempts.find((attempt) => attempt.sentAt)?.sentAt ?? null;
  const deliveredAt = attempts.find((attempt) => attempt.deliveredAt)?.deliveredAt ?? null;
  const readAt = attempts.find((attempt) => attempt.readAt)?.readAt ?? null;
  await tx.coupon.update({
    where: { id: couponId },
    data: {
      deliveryStatus: known,
      ...(!coupon.sentAt && sentAt ? { sentAt } : {}),
      ...(!coupon.deliveredAt && deliveredAt ? { deliveredAt } : {}),
      ...(!coupon.readAt && readAt ? { readAt } : {}),
      ...(known === "FAILED" && latest?.failedAt ? { failedAt: latest.failedAt } : {}),
      lastError: latest?.status === "FAILED" ? latest.lastError : null,
      metaErrorCode: latest?.status === "FAILED" ? latest.metaErrorCode : null,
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
                  WHEN "deliveryStatus"::text IN (${PRESERVED_STATUSES[0]}, ${PRESERVED_STATUSES[1]}, ${PRESERVED_STATUSES[2]}) THEN "deliveryStatus"
                  ELSE 'SENDING'::"CouponDeliveryStatus"
                END
            WHERE id = ${input.couponId}
              AND (
                (
                  "sendInFlight" = false
                  AND "deliveryStatus"::text IN (${RESEND_ALLOWED[0]}, ${RESEND_ALLOWED[1]}, ${RESEND_ALLOWED[2]}, ${RESEND_ALLOWED[3]}, ${RESEND_ALLOWED[4]})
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
                  WHEN "deliveryStatus"::text IN (${PRESERVED_STATUSES[0]}, ${PRESERVED_STATUSES[1]}, ${PRESERVED_STATUSES[2]}) THEN "deliveryStatus"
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
        acceptedAt: coupon.acceptedAt ?? now,
      },
    });
    await refreshKnownStatus(tx, couponId);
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
    await tx.couponDeliveryAttempt.updateMany({
      where: { couponId, status: "SENDING" },
      data: { status: "FAILED", failedAt: now, lastError: message },
    });
    await tx.coupon.update({
      where: { id: couponId },
      data: { sendInFlight: false },
    });
    await refreshKnownStatus(tx, couponId);
    return true;
  });
}

type LockedAttempt = {
  id: string;
  couponId: string;
  status: string;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  acceptedAt: Date | null;
  failedAt: Date | null;
};

/** One short retry, and only for the recipient whose send is still unsaved. */
const WEBHOOK_MATCH_RETRY_MS = 200;

function webhookEventTime(timestamp: string | undefined): Date {
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || seconds < 1_000_000_000) return new Date();
  return new Date(seconds * 1000);
}

function webhookFailure(status: NormalizedWhatsAppStatus): {
  message: string;
  code: string | null;
} {
  const error = status.deliveryErrors?.[0];
  const message =
    error?.deliveryErrorMessage ||
    error?.deliveryErrorDetails ||
    error?.deliveryErrorTitle ||
    "delivery_failed";
  return {
    message: message.slice(0, 300),
    code: typeof error?.deliveryErrorCode === "number" ? String(error.deliveryErrorCode) : null,
  };
}

async function applyCouponDeliveryStatusOnce(
  status: NormalizedWhatsAppStatus
): Promise<"applied" | "missing"> {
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
      if (!coupon) return "missing";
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
      if (!attempt) return "missing";
    }
    await lockCoupon(tx, attempt.couponId);
    const locked = await tx.$queryRaw<LockedAttempt[]>`
      SELECT id, "couponId", status::text AS status,
             "sentAt", "deliveredAt", "readAt", "acceptedAt", "failedAt"
      FROM coupon_delivery_attempts
      WHERE id = ${attempt.id}
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) return "missing";
    const next = couponStatusAfterWebhook(asState(row.status), status.status);
    if (!next) return "applied";
    const now = webhookEventTime(status.timestamp);
    const failure = webhookFailure(status);
    const updated = await tx.couponDeliveryAttempt.updateMany({
      where: { id: row.id, status: asState(row.status) as CouponDeliveryStatus },
      data: {
        status: next,
        ...(next === "SENT" ? { sentAt: row.sentAt ?? now } : {}),
        ...(next === "DELIVERED" ? { deliveredAt: row.deliveredAt ?? now } : {}),
        ...(next === "READ" ? { readAt: row.readAt ?? now } : {}),
        ...(next === "FAILED"
          ? {
              failedAt: row.failedAt ?? now,
              lastError: failure.message,
              metaErrorCode: failure.code,
            }
          : {}),
      },
    });
    if (updated.count !== 1) return "applied";
    await refreshKnownStatus(tx, row.couponId);
    return "applied";
  });
}

function recipientLast10(recipientId: string | undefined): string | null {
  const digits = recipientId?.replace(/\D/g, "") ?? "";
  const last10 = digits.slice(-10);
  return last10.length === 10 ? last10 : null;
}

/** True only when this recipient has a coupon send whose message id is not saved yet. */
async function couponSendInFlightForRecipient(recipientId: string | undefined): Promise<boolean> {
  const last10 = recipientLast10(recipientId);
  if (!last10) return false;
  const row = await prisma.couponDeliveryAttempt.findFirst({
    where: {
      status: "SENDING",
      metaMessageId: null,
      sendClaimedAt: { gt: new Date(Date.now() - 60_000) },
      coupon: { recipient: { mobileLast10: last10 } },
    },
    select: { id: true },
  });
  return row != null;
}

function logUnmatchedCouponStatus(status: NormalizedWhatsAppStatus): void {
  console.info("[food-coupon] status webhook unmatched", {
    messageSuffix: status.messageId.slice(-8),
    status: status.status,
  });
}

export async function applyCouponDeliveryStatus(
  status: NormalizedWhatsAppStatus
): Promise<boolean> {
  if (!status.messageId) return false;
  if ((await applyCouponDeliveryStatusOnce(status)) === "applied") return true;
  if (!(await couponSendInFlightForRecipient(status.recipientId))) {
    logUnmatchedCouponStatus(status);
    return false;
  }
  await new Promise((resolve) => setTimeout(resolve, WEBHOOK_MATCH_RETRY_MS));
  if ((await applyCouponDeliveryStatusOnce(status)) === "applied") return true;
  logUnmatchedCouponStatus(status);
  return false;
}
