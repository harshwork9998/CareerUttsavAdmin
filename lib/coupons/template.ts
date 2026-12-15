import type { FoodZone } from "@/lib/coupons/food-zone";
import {
  assertWhatsAppZoneTemplateConfigured,
  whatsAppTemplateNameForCoupon,
} from "@/lib/coupons/whatsapp-zone-templates";
import type { WhatsAppTemplateComponent } from "@/lib/server/whatsapp/meta-client";

export type FoodCouponType = "lunch" | "snacks";

function imageHeaderComponents(mediaId: string): WhatsAppTemplateComponent[] {
  return [
    {
      type: "header",
      parameters: [{ type: "image", image: { id: mediaId } }],
    },
  ];
}

export function zoneCouponTemplateMessage(input: {
  to: string;
  meal: "LUNCH" | "SNACKS";
  zone: FoodZone;
  mediaId: string;
}) {
  const { templateName, languageCode } = assertWhatsAppZoneTemplateConfigured({
    meal: input.meal,
    zone: input.zone,
  });
  return {
    to: input.to,
    templateName,
    languageCode,
    components: imageHeaderComponents(input.mediaId),
  };
}

export function lunchCouponTemplateMessage(input: { to: string; mediaId: string; zone?: FoodZone }) {
  if (!input.zone) {
    throw new Error("Food zone is required for lunch coupon WhatsApp template routing");
  }
  return zoneCouponTemplateMessage({
    to: input.to,
    meal: "LUNCH",
    zone: input.zone,
    mediaId: input.mediaId,
  });
}

export function refreshmentCouponTemplateMessage(input: { to: string; mediaId: string; zone?: FoodZone }) {
  if (!input.zone) {
    throw new Error("Food zone is required for refreshment coupon WhatsApp template routing");
  }
  return zoneCouponTemplateMessage({
    to: input.to,
    meal: "SNACKS",
    zone: input.zone,
    mediaId: input.mediaId,
  });
}

export function couponTemplateMessageForDispatch(input: {
  to: string;
  couponType: FoodCouponType;
  zone: FoodZone;
  mediaId: string;
}) {
  const meal = input.couponType === "lunch" ? "LUNCH" : "SNACKS";
  const expected = whatsAppTemplateNameForCoupon({ meal, zone: input.zone });
  const message = zoneCouponTemplateMessage({
    to: input.to,
    meal,
    zone: input.zone,
    mediaId: input.mediaId,
  });
  if (message.templateName !== expected) {
    throw new Error(
      `WhatsApp template routing mismatch for ${meal} ${input.zone} (got ${message.templateName})`
    );
  }
  return message;
}