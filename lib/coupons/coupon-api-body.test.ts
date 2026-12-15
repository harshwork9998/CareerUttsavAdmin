import { describe, expect, it } from "vitest";

import { couponDispatchNotice, parseCouponApiBody } from "@/lib/coupons/coupon-api-body";

describe("parseCouponApiBody", () => {
  it("returns structured JSON", () => {
    expect(parseCouponApiBody('{"results":[{"meals":[{"meal":"lunch","action":"sent","status":"ACCEPTED"}]}]}')).toEqual({
      results: [{ meals: [{ meal: "lunch", action: "sent", status: "ACCEPTED" }] }],
    });
  });

  it("shows the skip reason returned for a revoked coupon", () => {
    expect(
      couponDispatchNotice([
        { meal: "lunch", action: "sent", status: "ACCEPTED" },
        { meal: "snacks", action: "skipped", status: "NOT_SENT", reason: "Coupon revoked" },
      ])
    ).toBe("lunch: sent (ACCEPTED)\nsnacks: skipped (NOT_SENT) — Coupon revoked");
  });

  it("does not throw on an empty or non-JSON body", () => {
    expect(parseCouponApiBody("")).toEqual({ error: "Could not send coupons" });
    expect(parseCouponApiBody("   ")).toEqual({ error: "Could not send coupons" });
    expect(parseCouponApiBody("Unexpected end of JSON input")).toEqual({
      error: "Could not send coupons",
    });
  });
});
