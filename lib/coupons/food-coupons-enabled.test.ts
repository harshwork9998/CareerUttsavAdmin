import { afterEach, describe, expect, it } from "vitest";

import {
  FOOD_COUPONS_DISABLED_MESSAGE,
  assertFoodCouponsEnabled,
  couponsAdminRedirectPath,
  foodCouponsEnabled,
} from "@/lib/coupons/food-coupons-enabled";

const original = process.env.FOOD_COUPONS_ENABLED;

afterEach(() => {
  if (original === undefined) delete process.env.FOOD_COUPONS_ENABLED;
  else process.env.FOOD_COUPONS_ENABLED = original;
});

describe("food coupon kill switch", () => {
  it("stays enabled unless the flag is exactly false", () => {
    expect(foodCouponsEnabled(undefined)).toBe(true);
    expect(foodCouponsEnabled("")).toBe(true);
    expect(foodCouponsEnabled("true")).toBe(true);
    expect(foodCouponsEnabled("false")).toBe(false);
    expect(foodCouponsEnabled(" FALSE ")).toBe(false);
  });

  it("throws the operator message when coupons are disabled", () => {
    process.env.FOOD_COUPONS_ENABLED = "false";
    expect(() => assertFoodCouponsEnabled()).toThrow(FOOD_COUPONS_DISABLED_MESSAGE);
  });

  it("sends the coupons admin page to the dashboard only while disabled", () => {
    expect(couponsAdminRedirectPath(true)).toBeNull();
    expect(couponsAdminRedirectPath(false)).toBe("/dashboard");
  });
});
