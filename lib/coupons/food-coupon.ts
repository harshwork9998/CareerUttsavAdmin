/** Prefix that a registration entry QR never uses. */
export const FOOD_COUPON_QR_PREFIX = "cu-food-coupon:";

/**
 * English language code used by the existing Meta templates in this codebase.
 * Campaign fixtures and the Meta client tests send `en`. `en_US` is a
 * different Meta language pack and is not used here.
 */
export const FOOD_COUPON_TEMPLATE_LANGUAGE = "en";

/** @deprecated Use LUNCH_COUPON_WHATSAPP_TEMPLATE / REFRESHMENT_COUPON_WHATSAPP_TEMPLATE */
export const FOOD_COUPON_WHATSAPP_TEMPLATE = {
  name: "career_uttsav_food_coupons",
  language: FOOD_COUPON_TEMPLATE_LANGUAGE,
  header: "image",
  variableType: "named",
  bodyVariables: ["recipient_name", "coupon_type"],
  couponTypeValues: ["lunch", "snacks"],
  messagesPerRecipient: 2,
} as const;

/** Zone 1 reference names; live dispatch routes by recipient zone — see whatsapp-zone-templates. */
export const LUNCH_COUPON_WHATSAPP_TEMPLATE = {
  name: "cu_zone1_lunch",
  language: FOOD_COUPON_TEMPLATE_LANGUAGE,
  header: "image",
} as const;

export const REFRESHMENT_COUPON_WHATSAPP_TEMPLATE = {
  name: "cu_zone1_refreshments",
  language: FOOD_COUPON_TEMPLATE_LANGUAGE,
  header: "image",
} as const;

export const FOOD_COUPON_WHATSAPP_DELIVERY_AVAILABLE = true;

export const COUPON_DELIVERY_UNAVAILABLE_MESSAGE =
  "WhatsApp delivery is not available yet. Coupons are not marked as sent.";

/**
 * Limits that stay in place after issuance.
 * A later edit does not mint a second pair and does not move the first pair.
 */
export const COUPON_IDENTITY_LIMITATIONS = [
  "One normalized mobile number has one lunch coupon and one snacks coupon for this event, whether the number is on one university, several universities, an employee, or both.",
  "The name, designation, and institution stored on that pair are taken from the first issuance. Later name or designation edits, and another institution that uses the same number, do not rewrite the pair.",
  "Changing the mobile number on a representative or an employee does not move the existing pair. The pair stays on the original number. The new number gets a pair only when it is issued, and only if that number does not already have one.",
  "Removing a representative or an employee does not delete the pair.",
  "When several records for a new number are issued together, the first record in that request supplies the stored name and institution.",
] as const;

export function foodCouponQrPayload(token: string): string {
  const trimmed = token.trim();
  if (!/^[A-Za-z0-9_-]{16,}$/.test(trimmed)) {
    throw new Error("Coupon token cannot be encoded");
  }
  return `${FOOD_COUPON_QR_PREFIX}${trimmed}`;
}

export function isFoodCouponQrPayload(value: string): boolean {
  return (
    value.startsWith(FOOD_COUPON_QR_PREFIX) &&
    value.length > FOOD_COUPON_QR_PREFIX.length
  );
}