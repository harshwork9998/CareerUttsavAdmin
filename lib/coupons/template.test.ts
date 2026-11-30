import { describe, expect, it } from "vitest";

import { FOOD_COUPON_TEMPLATE_LANGUAGE, FOOD_COUPON_WHATSAPP_TEMPLATE } from "@/lib/coupons/food-coupon";
import { foodCouponTemplateMessage } from "@/lib/coupons/template";

describe("food coupon template", () => {
  it("sends a dynamic image header and named lunch parameters", () => {
    const message = foodCouponTemplateMessage({
      to: "919876543210",
      recipientName: "Asha Rao",
      couponType: "lunch",
      mediaId: "media-lunch",
    });
    expect(message.templateName).toBe("career_uttsav_food_coupons");
    expect(message.languageCode).toBe(FOOD_COUPON_TEMPLATE_LANGUAGE);
    expect(message.languageCode).toBe("en");
    expect(message.components).toEqual([
      { type: "header", parameters: [{ type: "image", image: { id: "media-lunch" } }] },
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "recipient_name", text: "Asha Rao" },
          { type: "text", parameter_name: "coupon_type", text: "lunch" },
        ],
      },
    ]);
    expect(FOOD_COUPON_WHATSAPP_TEMPLATE.couponTypeValues).toEqual(["lunch", "snacks"]);
  });

  it("uses snacks as the coupon type for the second message", () => {
    const message = foodCouponTemplateMessage({
      to: "919876543210",
      recipientName: "Asha Rao",
      couponType: "snacks",
      mediaId: "media-snacks",
    });
    expect(message.components[1]?.parameters?.[1]).toEqual({
      type: "text",
      parameter_name: "coupon_type",
      text: "snacks",
    });
  });
});
