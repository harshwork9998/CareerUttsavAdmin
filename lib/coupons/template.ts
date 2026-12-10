import type { WhatsAppTemplateComponent } from "@/lib/server/whatsapp/meta-client";
import {
  FOOD_COUPON_TEMPLATE_LANGUAGE,
  LUNCH_COUPON_WHATSAPP_TEMPLATE,
  REFRESHMENT_COUPON_WHATSAPP_TEMPLATE,
} from "@/lib/coupons/food-coupon";

export type FoodCouponType = "lunch" | "snacks";

function imageHeaderComponents(mediaId: string): WhatsAppTemplateComponent[] {
  return [
    {
      type: "header",
      parameters: [{ type: "image", image: { id: mediaId } }],
    },
  ];
}

export function lunchCouponTemplateMessage(input: { to: string; mediaId: string }) {
  return {
    to: input.to,
    templateName: LUNCH_COUPON_WHATSAPP_TEMPLATE.name,
    languageCode: FOOD_COUPON_TEMPLATE_LANGUAGE,
    components: imageHeaderComponents(input.mediaId),
  };
}

export function refreshmentCouponTemplateMessage(input: { to: string; mediaId: string }) {
  return {
    to: input.to,
    templateName: REFRESHMENT_COUPON_WHATSAPP_TEMPLATE.name,
    languageCode: FOOD_COUPON_TEMPLATE_LANGUAGE,
    components: imageHeaderComponents(input.mediaId),
  };
}

/** @deprecated Use lunchCouponTemplateMessage / refreshmentCouponTemplateMessage */
export function foodCouponTemplateComponents(input: {
  recipientName: string;
  couponType: FoodCouponType;
  mediaId: string;
}): WhatsAppTemplateComponent[] {
  return imageHeaderComponents(input.mediaId);
}

/** @deprecated Use lunchCouponTemplateMessage / refreshmentCouponTemplateMessage */
export function foodCouponTemplateMessage(input: {
  to: string;
  recipientName: string;
  couponType: FoodCouponType;
  mediaId: string;
}) {
  return input.couponType === "lunch"
    ? lunchCouponTemplateMessage({ to: input.to, mediaId: input.mediaId })
    : refreshmentCouponTemplateMessage({ to: input.to, mediaId: input.mediaId });
}