import { describe, expect, it } from "vitest";

import { couponStatusAfterWebhook } from "@/lib/coupons/delivery-status";
import {
  foodCouponKeywordYieldsToRegistration,
  parseFoodCouponKeyword,
} from "@/lib/coupons/keyword";

describe("food coupon delivery status", () => {
  it("keeps API acceptance distinct from confirmed delivery", () => {
    expect(couponStatusAfterWebhook("SENDING", "sent")).toBe("SENT");
    expect(couponStatusAfterWebhook("ACCEPTED", "sent")).toBe("SENT");
    expect(couponStatusAfterWebhook("ACCEPTED", "delivered")).toBe("DELIVERED");
    expect(couponStatusAfterWebhook("ACCEPTED", "read")).toBe("READ");
    expect(couponStatusAfterWebhook("DELIVERED", "sent")).toBeNull();
    expect(couponStatusAfterWebhook("DELIVERED", "failed")).toBeNull();
    expect(couponStatusAfterWebhook("READ", "delivered")).toBeNull();
    expect(couponStatusAfterWebhook("SENT", "failed")).toBe("FAILED");
    expect(couponStatusAfterWebhook("ACCEPTED", "failed")).toBe("FAILED");
  });
});

describe("food coupon keywords", () => {
  it("accepts lunch, snack, and snacks after trimming", () => {
    expect(parseFoodCouponKeyword("  LUNCH ")).toBe("lunch");
    expect(parseFoodCouponKeyword("Snacks")).toBe("snacks");
    expect(parseFoodCouponKeyword(" SNACK ")).toBe("snacks");
    expect(parseFoodCouponKeyword("lunch please")).toBeNull();
    expect(parseFoodCouponKeyword("give me my qr")).toBeNull();
  });

  it("yields only while a registration step is in progress", () => {
    expect(foodCouponKeywordYieldsToRegistration(null)).toBe(false);
    expect(
      foodCouponKeywordYieldsToRegistration({ status: "ACTIVE", currentStep: "AWAITING_START" })
    ).toBe(false);
    expect(
      foodCouponKeywordYieldsToRegistration({ status: "COMPLETED", currentStep: "COMPLETED" })
    ).toBe(false);
    expect(
      foodCouponKeywordYieldsToRegistration({ status: "ACTIVE", currentStep: "AWAITING_EMAIL" })
    ).toBe(true);
    expect(
      foodCouponKeywordYieldsToRegistration({ status: "READY_TO_REGISTER", currentStep: "READY_TO_REGISTER" })
    ).toBe(true);
  });
});
