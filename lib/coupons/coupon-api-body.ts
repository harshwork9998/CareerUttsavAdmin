export type CouponDispatchNoticeMeal = {
  meal: string;
  action: string;
  status: string;
  reason?: string;
};

export type CouponSendApiBody = {
  error?: string;
  results?: { meals: CouponDispatchNoticeMeal[] }[];
};

export function couponDispatchNotice(meals: readonly CouponDispatchNoticeMeal[]): string {
  return meals
    .map((meal) => {
      const summary = `${meal.meal}: ${meal.action} (${meal.status})`;
      return meal.reason ? `${summary} — ${meal.reason}` : summary;
    })
    .join("\n");
}

/** Read a coupon API body. Empty and non-JSON responses become a structured error. */
export function parseCouponApiBody(text: string): CouponSendApiBody {
  if (!text.trim()) return { error: "Could not send coupons" };
  try {
    const body = JSON.parse(text) as CouponSendApiBody;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { error: "Could not send coupons" };
    }
    return body;
  } catch {
    return { error: "Could not send coupons" };
  }
}
