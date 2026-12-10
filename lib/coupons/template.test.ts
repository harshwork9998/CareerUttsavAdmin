import { describe, expect, it } from "vitest";

import { FOOD_COUPON_TEMPLATE_LANGUAGE } from "@/lib/coupons/food-coupon";
import {
  lunchCouponTemplateMessage,
  refreshmentCouponTemplateMessage,
} from "@/lib/coupons/template";

describe("food coupon templates", () => {
  it("sends lunch with image header only", () => {
    const message = lunchCouponTemplateMessage({
      to: "919876543210",
      mediaId: "media-lunch",
    });
    expect(message.templateName).toBe("career_uttsav_lunch_coupon");
    expect(message.languageCode).toBe(FOOD_COUPON_TEMPLATE_LANGUAGE);
    expect(message.components).toEqual([
      { type: "header", parameters: [{ type: "image", image: { id: "media-lunch" } }] },
    ]);
  });

  it("sends refreshment with image header only", () => {
    const message = refreshmentCouponTemplateMessage({
      to: "919876543210",
      mediaId: "media-refreshment",
    });
    expect(message.templateName).toBe("career_uttsav_refreshment_coupon");
    expect(message.components).toEqual([
      { type: "header", parameters: [{ type: "image", image: { id: "media-refreshment" } }] },
    ]);
  });
});