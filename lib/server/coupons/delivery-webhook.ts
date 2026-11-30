import { prisma } from "@/lib/server/prisma";
import type { NormalizedWhatsAppStatus } from "@/lib/server/whatsapp/meta-webhook";
import {
  couponStatusAfterWebhook,
  type CouponDeliveryState,
} from "@/lib/coupons/delivery-status";

export async function applyCouponDeliveryStatus(
  status: NormalizedWhatsAppStatus
): Promise<boolean> {
  if (!status.messageId) return false;
  const coupon = await prisma.coupon.findUnique({
    where: { metaMessageId: status.messageId },
    select: { id: true, deliveryStatus: true },
  });
  if (!coupon) return false;
  const next = couponStatusAfterWebhook(
    coupon.deliveryStatus as CouponDeliveryState,
    status.status
  );
  if (!next) return true;
  const now = new Date();
  await prisma.coupon.update({
    where: { id: coupon.id },
    data: {
      deliveryStatus: next,
      ...(next === "DELIVERED" ? { deliveredAt: now } : {}),
      ...(next === "FAILED"
        ? {
            failedAt: now,
            lastError:
              status.deliveryErrors?.[0]?.deliveryErrorMessage ??
              status.deliveryErrors?.[0]?.deliveryErrorTitle ??
              "delivery_failed",
          }
        : {}),
      ...(next === "ACCEPTED" ? { acceptedAt: coupon.deliveryStatus === "ACCEPTED" ? undefined : now } : {}),
    },
  });
  return true;
}
