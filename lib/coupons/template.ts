import type { WhatsAppTemplateComponent } from "@/lib/server/whatsapp/meta-client";
import {
  FOOD_COUPON_TEMPLATE_LANGUAGE,
  FOOD_COUPON_WHATSAPP_TEMPLATE,
} from "@/lib/coupons/food-coupon";

export type FoodCouponType = "lunch" | "snacks";

export function foodCouponTemplateComponents(input: {
  recipientName: string;
  couponType: FoodCouponType;
  mediaId: string;
}): WhatsAppTemplateComponent[] {
  return [
    {
      type: "header",
      parameters: [{ type: "image", image: { id: input.mediaId } }],
    },
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "recipient_name",
          text: input.recipientName.trim(),
        },
        {
          type: "text",
          parameter_name: "coupon_type",
          text: input.couponType,
        },
      ],
    },
  ];
}

export function foodCouponTemplateMessage(input: {
  to: string;
  recipientName: string;
  couponType: FoodCouponType;
  mediaId: string;
}) {
  return {
    to: input.to,
    templateName: FOOD_COUPON_WHATSAPP_TEMPLATE.name,
    languageCode: FOOD_COUPON_TEMPLATE_LANGUAGE,
    components: foodCouponTemplateComponents(input),
  };
}
