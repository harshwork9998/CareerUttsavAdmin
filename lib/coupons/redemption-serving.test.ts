import { describe, expect, it } from "vitest";

import {
  COUPON_REDEMPTION_SERVING_SLOT,
  refreshmentEligibilityAt,
  servingSlotForRefreshment,
} from "@/lib/coupons/redemption-serving";

describe("refreshment serving windows (IST)", () => {
  it("ends the first serving at 12:30:00 IST and starts the second at 15:00:00 IST", () => {
    expect(refreshmentEligibilityAt(new Date("2026-12-19T06:59:59.000Z")).kind).toBe("morning");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T07:00:00.000Z")).kind).toBe("blocked_window");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T07:00:01.000Z")).kind).toBe("blocked_window");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T09:29:59.000Z")).kind).toBe("blocked_window");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T09:30:00.000Z")).kind).toBe("afternoon");
    expect(refreshmentEligibilityAt(new Date("2026-12-19T09:30:01.000Z")).kind).toBe("afternoon");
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