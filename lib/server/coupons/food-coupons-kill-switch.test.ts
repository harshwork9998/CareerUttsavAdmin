import { afterEach, describe, expect, it, vi } from "vitest";

import { FOOD_COUPONS_DISABLED_MESSAGE } from "@/lib/coupons/food-coupons-enabled";
import { issueCouponPairs } from "@/lib/server/coupons/issue";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";
import { replyToFoodCouponKeyword } from "@/lib/server/coupons/retrieve";

const original = process.env.FOOD_COUPONS_ENABLED;

afterEach(() => {
  if (original === undefined) delete process.env.FOOD_COUPONS_ENABLED;
  else process.env.FOOD_COUPONS_ENABLED = original;
});

describe("food coupon operations when disabled", () => {
  it("does not issue, redeem, or send a keyword reply", async () => {
    process.env.FOOD_COUPONS_ENABLED = "false";
    const write = vi.fn();
    const sendText = vi.fn();
    await expect(
      issueCouponPairs("evt-001", [], { findRecipient: write } as never)
    ).rejects.toThrow(FOOD_COUPONS_DISABLED_MESSAGE);
    await expect(
      redeemFoodCoupon(
        {
          qrPayload: "cu-food-coupon:abcdefghijklmnopqrstuvwxyz",
          operatorId: "op-1",
          idempotencyKey: "one",
        },
        { findByToken: write } as never,
        "ZONE_1"
      )
    ).rejects.toThrow(FOOD_COUPONS_DISABLED_MESSAGE);
    await replyToFoodCouponKeyword(
      { waId: "919876543210", meal: "lunch" },
      { sendText, sendImage: write, findCoupon: write, render: write, upload: write }
    );
    expect(write).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });
});
