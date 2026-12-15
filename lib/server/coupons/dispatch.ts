import { FOOD_COUPON_CLAIM_STALE_MS } from "@/lib/coupons/dispatch-rules";
import type { FoodCouponType } from "@/lib/coupons/template";
import type { FoodZone } from "@/lib/coupons/food-zone";
import { couponTemplateMessageForDispatch } from "@/lib/coupons/template";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { toWhatsAppRecipientWaId } from "@/lib/server/whatsapp/campaign-phone";
import {
  sendWhatsAppTemplate,
  uploadWhatsAppMedia,
} from "@/lib/server/whatsapp/meta-client";
import { maskWaId } from "@/lib/server/whatsapp/meta-webhook";
import { renderFoodCouponPng } from "@/lib/server/coupons/coupon-image";
import {
  issueCouponPairs,
  type CouponIssueTarget,
} from "@/lib/server/coupons/issue";
import { prisma } from "@/lib/server/prisma";

export type CouponDispatchMode = "send" | "resend";

export type MealDispatchResult = {
  meal: FoodCouponType;
  action: "sent" | "skipped" | "failed";
  status: string;
  dispatchKind: "initial" | "retry" | "resend" | null;
  reason?: string;
};

type MealRow = {
  id: string;
  mealType: "LUNCH" | "SNACKS";
  token: string;
  deliveryStatus: string;
  dispatchKind: string | null;
  sendClaimedAt: Date | null;
  revokedAt: Date | null;
};

type RecipientRow = {
  mobileLast10: string;
  recipientName: string;
  designation: string | null;
  institution: string;
  foodZone: FoodZone;
  coupons: MealRow[];
};

export type CouponDispatchDeps = {
  now: () => Date;
  issue: typeof issueCouponPairs;
  loadRecipient: (eventId: string, mobileLast10: string) => Promise<RecipientRow | null>;
  claim: (input: {
    couponId: string;
    mode: CouponDispatchMode;
    now: Date;
    staleBefore: Date;
    dispatchKind: "initial" | "retry" | "resend";
  }) => Promise<boolean>;
  confirmClaim: (input: { couponId: string; claimedAt: Date; now: Date }) => Promise<Date | null>;
  markAccepted: (couponId: string, messageId: string, now: Date, claimedAt: Date) => Promise<boolean>;
  markFailed: (couponId: string, error: string, now: Date, claimedAt: Date) => Promise<boolean>;
  render: typeof renderFoodCouponPng;
  upload: (png: Buffer, filename: string) => Promise<{ ok: true; mediaId: string } | { ok: false; error: string }>;
  send: (input: {
    to: string;
    couponType: FoodCouponType;
    foodZone: FoodZone;
    mediaId: string;
  }) => Promise<{ ok: true; messageId: string } | { ok: false; error: string }>;
};

const SEND_STATUSES = new Set(["NOT_SENT", "FAILED"]);
const RESEND_STATUSES = new Set(["ACCEPTED", "DELIVERED", "SENT"]);

function mealTypeOf(meal: "LUNCH" | "SNACKS"): FoodCouponType {
  return meal === "LUNCH" ? "lunch" : "snacks";
}

function kindFor(mode: CouponDispatchMode, status: string): "initial" | "retry" | "resend" {
  if (mode === "resend") return "resend";
  if (status === "FAILED" || status === "SENDING") return "retry";
  return "initial";
}

function shouldAttempt(mode: CouponDispatchMode, row: MealRow, staleBefore: Date): boolean {
  if (row.deliveryStatus === "SENDING") {
    return row.sendClaimedAt !== null && row.sendClaimedAt < staleBefore;
  }
  const allowed = mode === "resend" ? RESEND_STATUSES : SEND_STATUSES;
  return allowed.has(row.deliveryStatus);
}

const prismaDeps: CouponDispatchDeps = {
  now: () => new Date(),
  issue: issueCouponPairs,
  async loadRecipient(eventId, mobileLast10) {
    const row = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId, mobileLast10 } },
      include: { coupons: true },
    });
    if (!row) return null;
    return {
      mobileLast10: row.mobileLast10,
      recipientName: row.recipientName,
      designation: row.designation,
      institution: row.institution,
      foodZone: row.foodZone as FoodZone,
      coupons: row.coupons.map((coupon) => ({
        id: coupon.id,
        mealType: coupon.mealType,
        token: coupon.token,
        deliveryStatus: coupon.deliveryStatus,
        dispatchKind: coupon.dispatchKind,
        sendClaimedAt: coupon.sendClaimedAt,
        revokedAt: coupon.revokedAt,
      })),
    };
  },
  async claim(input) {
    const allowed = input.mode === "resend"
      ? ["ACCEPTED", "DELIVERED", "SENT"]
      : ["NOT_SENT", "FAILED"];
    const updated = await prisma.coupon.updateMany({
      where: {
        id: input.couponId,
        OR: [
          { deliveryStatus: { in: allowed as ("NOT_SENT" | "FAILED" | "ACCEPTED" | "DELIVERED" | "SENT")[] } },
          { deliveryStatus: "SENDING", sendClaimedAt: { lt: input.staleBefore } },
        ],
      },
      data: {
        deliveryStatus: "SENDING",
        sendClaimedAt: input.now,
        dispatchKind: input.dispatchKind,
        lastError: null,
      },
    });
    return updated.count === 1;
  },
  async confirmClaim(input) {
    const updated = await prisma.coupon.updateMany({
      where: {
        id: input.couponId,
        deliveryStatus: "SENDING",
        sendClaimedAt: input.claimedAt,
      },
      data: { sendClaimedAt: input.now },
    });
    return updated.count === 1 ? input.now : null;
  },
  async markAccepted(couponId, messageId, now, claimedAt) {
    const updated = await prisma.coupon.updateMany({
      where: { id: couponId, deliveryStatus: "SENDING", sendClaimedAt: claimedAt },
      data: {
        deliveryStatus: "ACCEPTED",
        metaMessageId: messageId,
        acceptedAt: now,
        deliveredAt: null,
        failedAt: null,
        lastError: null,
      },
    });
    return updated.count === 1;
  },
  async markFailed(couponId, error, now, claimedAt) {
    const updated = await prisma.coupon.updateMany({
      where: { id: couponId, deliveryStatus: "SENDING", sendClaimedAt: claimedAt },
      data: {
        deliveryStatus: "FAILED",
        failedAt: now,
        lastError: error.slice(0, 300),
      },
    });
    return updated.count === 1;
  },
  render: renderFoodCouponPng,
  async upload(png, filename) {
    if (process.env.CAREER_UTTSAV_DISPOSABLE_DEV === "1") {
      return { ok: false, error: "disposable_dev_blocked" };
    }
    const uploaded = await uploadWhatsAppMedia({
      mimeType: "image/png",
      filename,
      contentBase64: png.toString("base64"),
    });
    if (!uploaded.success) return { ok: false, error: uploaded.errorCode };
    return { ok: true, mediaId: uploaded.mediaId };
  },
  async send(input) {
    if (process.env.CAREER_UTTSAV_DISPOSABLE_DEV === "1") {
      return { ok: false, error: "disposable_dev_blocked" };
    }
    const message = couponTemplateMessageForDispatch({
      to: input.to,
      couponType: input.couponType,
      zone: input.foodZone,
      mediaId: input.mediaId,
    });
    const sent = await sendWhatsAppTemplate(message);
    if (!sent.success) return { ok: false, error: sent.errorCode };
    return { ok: true, messageId: sent.messageId };
  },
};

export async function dispatchCouponMessages(
  targets: readonly CouponIssueTarget[],
  mode: CouponDispatchMode,
  eventId = CURRENT_EVENT_ID,
  deps: CouponDispatchDeps = prismaDeps
): Promise<{
  results: Array<{ mobileLast10: string; meals: MealDispatchResult[]; created: boolean }>;
  failed: { phone: string; reason: string }[];
}> {
  const prepared = await deps.issue(eventId, targets);
  const results: Array<{ mobileLast10: string; meals: MealDispatchResult[]; created: boolean }> = [];
  const now = deps.now();
  const staleBefore = new Date(now.getTime() - FOOD_COUPON_CLAIM_STALE_MS);

  for (const pair of prepared.issued) {
    const recipient = await deps.loadRecipient(eventId, pair.mobileLast10);
    const waId = toWhatsAppRecipientWaId(pair.mobileLast10);
    const meals: MealDispatchResult[] = [];
    for (const mealType of ["LUNCH", "SNACKS"] as const) {
      const row = recipient?.coupons.find((coupon) => coupon.mealType === mealType);
      const couponType = mealTypeOf(mealType);
      if (!row || !waId || !recipient) {
        meals.push({
          meal: couponType,
          action: "failed",
          status: "FAILED",
          dispatchKind: null,
          reason: "Coupon pair is incomplete",
        });
        continue;
      }
      if (row.revokedAt) {
        meals.push({
          meal: couponType,
          action: "skipped",
          status: row.deliveryStatus,
          dispatchKind: null,
          reason: "Coupon revoked",
        });
        continue;
      }
      if (!shouldAttempt(mode, row, staleBefore)) {
        meals.push({
          meal: couponType,
          action: "skipped",
          status: row.deliveryStatus,
          dispatchKind: (row.dispatchKind as MealDispatchResult["dispatchKind"]) ?? null,
          reason: mode === "resend" ? "This meal has not been sent yet" : "This meal was already sent",
        });
        continue;
      }
      const dispatchKind = kindFor(mode, row.deliveryStatus);
      const claimed = await deps.claim({
        couponId: row.id,
        mode,
        now,
        staleBefore,
        dispatchKind,
      });
      if (!claimed) {
        meals.push({
          meal: couponType,
          action: "skipped",
          status: "SENDING",
          dispatchKind,
          reason: "Another send is already in progress",
        });
        continue;
      }
      const lostClaim = {
        meal: couponType,
        action: "skipped" as const,
        status: "SENDING",
        dispatchKind,
        reason: "Another send is already in progress",
      };
      let ownedAt: Date | null = null;
      try {
        const zoneAtRender =
          (await deps.loadRecipient(eventId, pair.mobileLast10))?.foodZone ?? recipient.foodZone;
        const png = await deps.render({
          meal: mealType,
          foodZone: zoneAtRender,
          recipientName: recipient.recipientName,
          designation: recipient.designation,
          institution: recipient.institution,
          token: row.token,
        });
        let uploaded = await deps.upload(png, `${couponType}-coupon.png`);
        ownedAt = await deps.confirmClaim({
          couponId: row.id,
          claimedAt: now,
          now: deps.now(),
        });
        if (!ownedAt) {
          meals.push(lostClaim);
          continue;
        }
        if (!uploaded.ok) {
          await deps.markFailed(row.id, uploaded.error, now, ownedAt);
          meals.push({
            meal: couponType,
            action: "failed",
            status: "FAILED",
            dispatchKind,
            reason: "The coupon image could not be uploaded",
          });
          continue;
        }
        const zoneAtSend =
          (await deps.loadRecipient(eventId, pair.mobileLast10))?.foodZone ?? zoneAtRender;
        if (zoneAtSend !== zoneAtRender) {
          const revised = await deps.render({
            meal: mealType,
            foodZone: zoneAtSend,
            recipientName: recipient.recipientName,
            designation: recipient.designation,
            institution: recipient.institution,
            token: row.token,
          });
          const reupload = await deps.upload(revised, `${couponType}-coupon.png`);
          if (!reupload.ok) {
            await deps.markFailed(row.id, reupload.error, now, ownedAt);
            meals.push({
              meal: couponType,
              action: "failed",
              status: "FAILED",
              dispatchKind,
              reason: "The coupon image could not be uploaded after a zone change",
            });
            continue;
          }
          uploaded = reupload;
        }
        const sent = await deps.send({
          to: waId,
          couponType,
          foodZone: zoneAtSend,
          mediaId: uploaded.mediaId,
        });
        if (!sent.ok) {
          await deps.markFailed(row.id, sent.error, now, ownedAt);
          meals.push({
            meal: couponType,
            action: "failed",
            status: "FAILED",
            dispatchKind,
            reason: "WhatsApp did not accept the message",
          });
          continue;
        }
        const accepted = await deps.markAccepted(row.id, sent.messageId, now, ownedAt);
        meals.push({
          meal: couponType,
          action: "sent",
          status: "ACCEPTED",
          dispatchKind,
          reason: accepted
            ? undefined
            : "WhatsApp accepted the message before this send could store acceptance",
        });
      } catch (error) {
        if (!ownedAt) {
          ownedAt = await deps.confirmClaim({
            couponId: row.id,
            claimedAt: now,
            now: deps.now(),
          });
        }
        if (ownedAt) {
          await deps.markFailed(
            row.id,
            error instanceof Error ? error.message : "send_failed",
            now,
            ownedAt
          );
        }
        console.error("[food-coupon] send failed", {
          meal: couponType,
          sender: maskWaId(waId),
        });
        meals.push(
          ownedAt
            ? {
                meal: couponType,
                action: "failed",
                status: "FAILED",
                dispatchKind,
                reason: "WhatsApp did not accept the message",
              }
            : lostClaim
        );
      }
    }
    results.push({ mobileLast10: pair.mobileLast10, meals, created: pair.created });
  }

  return { results, failed: prepared.failed };
}
