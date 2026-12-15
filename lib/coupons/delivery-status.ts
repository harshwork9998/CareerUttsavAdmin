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

const KNOWN_RANK: Record<CouponDeliveryState, number> = {
  NOT_SENT: 0,
  SENDING: 1,
  FAILED: 2,
  SENT: 3,
  ACCEPTED: 3,
  DELIVERED: 4,
};

/**
 * Best confirmed coupon status across attempts.
 * DELIVERED stays DELIVERED when a later attempt fails.
 * A failed attempt does not outrank an accepted or sent attempt.
 */
export function resolveKnownDeliveryStatus(
  current: CouponDeliveryState,
  attemptStatuses: readonly CouponDeliveryState[]
): CouponDeliveryState {
  if (current === "DELIVERED" || attemptStatuses.includes("DELIVERED")) return "DELIVERED";
  let best: CouponDeliveryState = current === "SENDING" ? "NOT_SENT" : current;
  for (const status of attemptStatuses) {
    if (status === "SENDING") continue;
    if (KNOWN_RANK[status] > KNOWN_RANK[best]) best = status;
  }
  if (best === "NOT_SENT" && current === "SENDING") return "SENDING";
  return best;
}

export type MealDeliveryPresentation = {
  label: string;
  className: string;
  secondary: string | null;
  error: string | null;
};

/** Admin label for one meal. Redemption is not treated as delivery evidence. */
export function presentMealDelivery(input: {
  knownStatus: CouponDeliveryState;
  latestStatus: CouponDeliveryState | null;
  latestKind: string | null;
  latestError: string | null;
  redeemed: boolean;
}): MealDeliveryPresentation {
  const delivered = input.knownStatus === "DELIVERED";
  const latestFailed = input.latestStatus === "FAILED";
  const error = latestFailed ? input.latestError : null;
  if (delivered) {
    return {
      label: "Delivered",
      className: "bg-emerald-500",
      secondary: latestFailed && input.latestKind === "resend" ? "Resend failed" : null,
      error,
    };
  }
  if (input.redeemed && input.knownStatus !== "DELIVERED") {
    return {
      label: "Redeemed",
      className: "bg-emerald-600",
      secondary: latestFailed ? "Last attempt failed" : null,
      error,
    };
  }
  if (input.knownStatus === "FAILED") {
    return { label: "Failed", className: "bg-rose-500", secondary: null, error: input.latestError };
  }
  if (input.knownStatus === "SENDING") {
    return { label: "Sending", className: "bg-amber-400", secondary: null, error: null };
  }
  if (input.knownStatus === "ACCEPTED" || input.knownStatus === "SENT") {
    return { label: "Accepted", className: "bg-sky-500", secondary: null, error: null };
  }
  return { label: "Not sent", className: "bg-muted-foreground/40", secondary: null, error: null };
}
