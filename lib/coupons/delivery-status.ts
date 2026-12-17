export type CouponDeliveryState =
  | "NOT_SENT"
  | "SENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "FAILED"
  | "SENT"
  | "READ";

const RANK: Record<CouponDeliveryState, number> = {
  NOT_SENT: 0,
  FAILED: 1,
  SENDING: 2,
  ACCEPTED: 3,
  SENT: 4,
  DELIVERED: 5,
  READ: 6,
};

function webhookTarget(webhookStatus: string): CouponDeliveryState | null {
  const next = webhookStatus.trim().toLowerCase();
  if (next === "failed") return "FAILED";
  if (next === "sent") return "SENT";
  if (next === "delivered") return "DELIVERED";
  if (next === "read") return "READ";
  return null;
}

/**
 * Advance one attempt from a Meta status webhook.
 * A later weaker status does not replace stronger evidence on that attempt.
 * API acceptance is not a webhook status.
 */
export function couponStatusAfterWebhook(
  current: CouponDeliveryState,
  webhookStatus: string
): CouponDeliveryState | null {
  const target = webhookTarget(webhookStatus);
  if (!target || target === current) return null;
  if (target === "FAILED") {
    if (current === "DELIVERED" || current === "READ" || current === "FAILED") return null;
    return "FAILED";
  }
  if (RANK[target] <= RANK[current]) return null;
  return target;
}

/**
 * Best verified coupon status across attempts.
 * Sent, Delivered and Read survive a later failed attempt.
 * API acceptance does not outrank a later failure.
 */
export function resolveKnownDeliveryStatus(
  current: CouponDeliveryState,
  attemptStatuses: readonly CouponDeliveryState[]
): CouponDeliveryState {
  const pool = [current, ...attemptStatuses];
  if (pool.includes("READ")) return "READ";
  if (pool.includes("DELIVERED")) return "DELIVERED";
  if (pool.includes("SENT")) return "SENT";
  const latest = attemptStatuses[0] ?? current;
  if (latest === "FAILED" || pool.includes("FAILED")) {
    if (!pool.includes("ACCEPTED") || latest === "FAILED") return "FAILED";
  }
  if (pool.includes("ACCEPTED")) return "ACCEPTED";
  if (current === "SENDING" || latest === "SENDING") return "SENDING";
  if (pool.includes("FAILED")) return "FAILED";
  return "NOT_SENT";
}

export type MealDeliveryPresentation = {
  label: string;
  className: string;
  secondary: string | null;
  error: string | null;
  read: boolean;
};

function resendNote(
  known: CouponDeliveryState,
  latest: CouponDeliveryState | null,
  kind: string | null
): string | null {
  if (kind !== "resend" || !latest) return null;
  if (RANK[known] <= RANK[latest]) return null;
  if (latest === "FAILED") return "Resend failed";
  if (latest === "SENDING" || latest === "ACCEPTED") return "Resend processing";
  if (latest === "SENT") return "Resend sent";
  return null;
}

/** Admin label for one meal. Redemption is not treated as delivery evidence. */
export function presentMealDelivery(input: {
  knownStatus: CouponDeliveryState;
  latestStatus: CouponDeliveryState | null;
  latestKind: string | null;
  latestError: string | null;
}): MealDeliveryPresentation {
  const known = input.knownStatus;
  const latestFailed = input.latestStatus === "FAILED";
  const error =
    known === "FAILED" || latestFailed ? input.latestError : null;
  const secondary = resendNote(known, input.latestStatus, input.latestKind);
  if (known === "READ") {
    return { label: "Read", className: "bg-emerald-700", secondary, error, read: true };
  }
  if (known === "DELIVERED") {
    return { label: "Delivered", className: "bg-emerald-600", secondary, error, read: false };
  }
  if (known === "SENT") {
    return { label: "Sent", className: "bg-blue-600", secondary, error, read: false };
  }
  if (known === "FAILED") {
    return { label: "Failed", className: "bg-rose-600", secondary: null, error: input.latestError, read: false };
  }
  if (known === "ACCEPTED" || known === "SENDING") {
    return { label: "Processing", className: "bg-amber-500", secondary, error, read: false };
  }
  return { label: "Pending", className: "bg-neutral-400", secondary: null, error: null, read: false };
}

const META_COUPON_ERROR_MEANING: Record<string, string> = {
  "131026": "Message undeliverable.",
  "131049": "Healthy ecosystem engagement restriction.",
  "130472": "Marketing experiment.",
};

/** Canonical meaning of a stored Meta error code. Unknown codes stay unlabeled. */
export function metaCouponErrorMeaning(code: string | null | undefined): string | null {
  if (!code) return null;
  return META_COUPON_ERROR_MEANING[code] ?? null;
}

export function mealDeliveryExplanation(status: CouponDeliveryState): string | null {
  if (status === "ACCEPTED") {
    return "WhatsApp accepted the request, but sending or delivery has not been confirmed yet.";
  }
  if (status === "SENDING") return "Dispatch is in progress.";
  return null;
}

export const COUPON_DELIVERY_POLL_MS = 12_000;

/** Poll only while a meal is still waiting for a send, delivery, or read webhook. */
export function couponDeliveryRefetchInterval(
  statuses: readonly (CouponDeliveryState | null | undefined)[],
  documentHidden = false
): number | false {
  if (documentHidden) return false;
  return statuses.some((status) => status === "SENDING" || status === "ACCEPTED")
    ? COUPON_DELIVERY_POLL_MS
    : false;
}

/** Drop ids that left the visible list. Unchanged ids stay selected. */
export function retainVisibleEmployeeSelection(
  selected: readonly string[],
  visible: readonly string[]
): string[] {
  const visibleIds = new Set(visible);
  return selected.filter((id) => visibleIds.has(id));
}
