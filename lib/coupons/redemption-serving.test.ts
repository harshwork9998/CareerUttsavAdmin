import { describe, expect, it } from "vitest";

import {
  COUPON_REDEMPTION_SERVING_SLOT,
  refreshmentEligibilityAt,
  servingSlotForRefreshment,
} from "@/lib/coupons/redemption-serving";

describe("refreshment serving windows (IST)", () => {
  it("treats 12:59 as morning and 13:00 as blocked", () => {
    expect(refreshmentEligibilityAt(new Date("2026-12-19T07:29:59.000Z")).kind).toBe("morning");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T07:30:00.000Z")).kind).toBe("blocked_window");
  });

  it("treats 14:59 as blocked and 15:00 as afternoon", () => {
    expect(refreshmentEligibilityAt(new Date("2026-12-19T09:29:59.000Z")).kind).toBe("blocked_window");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T09:30:00.000Z")).kind).toBe("afternoon");
  });

  it("maps eligibility to serving slots", () => {
    expect(servingSlotForRefreshment({ kind: "morning" })).toBe(
      COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING
    );
    expect(servingSlotForRefreshment({ kind: "afternoon" })).toBe(
      COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON
    );
    expect(servingSlotForRefreshment({ kind: "blocked_window" })).toBeNull();
  });
});