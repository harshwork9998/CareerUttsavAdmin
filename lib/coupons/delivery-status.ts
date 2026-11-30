export type CouponDeliveryState =
  | "NOT_SENT"
  | "SENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "FAILED"
  | "SENT";

/**
 * Meta's "sent" webhook means the message was handed onward.
 * Confirmed delivery is "delivered" or "read".
 * API acceptance is recorded separately and is not delivery.
 */
export function couponStatusAfterWebhook(
  current: CouponDeliveryState,
  webhookStatus: string
): CouponDeliveryState | null {
  const next = webhookStatus.trim().toLowerCase();
  if (current === "DELIVERED" && next !== "failed") return null;
  if (next === "failed") {
    if (current === "DELIVERED") return null;
    return current === "FAILED" ? null : "FAILED";
  }
  if (next === "delivered" || next === "read") {
    return current === "DELIVERED" ? null : "DELIVERED";
  }
  if (next === "sent") {
    if (current === "ACCEPTED" || current === "SENT" || current === "DELIVERED") return null;
    return "ACCEPTED";
  }
  return null;
}
