import { describe, expect, it } from "vitest";

import { istCalendarDate } from "@/lib/registration-attendance";
import {
  COUPON_REDEMPTION_SERVING_SLOT,
} from "@/lib/coupons/redemption-serving";
import { historicalServingSlotForRedemption } from "@/lib/coupons/serving-slot-backfill";

describe("historical serving slot backfill (UTC instant → IST)", () => {
  it("classifies lunch as LUNCH", () => {
    expect(
      historicalServingSlotForRedemption("LUNCH", new Date("2026-12-19T06:00:00.000Z"))
    ).toBe(COUPON_REDEMPTION_SERVING_SLOT.LUNCH);
  });

  it("classifies refreshment before 1 PM IST as morning", () => {
    expect(
      historicalServingSlotForRedemption("SNACKS", new Date("2026-12-19T07:29:00.000Z"))
    ).toBe(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING);
  });

  it("classifies exactly 1 PM IST as ambiguous", () => {
    expect(
      historicalServingSlotForRedemption("SNACKS", new Date("2026-12-19T07:30:00.000Z"))
    ).toBe(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS);
  });

  it("classifies 2:59 PM IST as ambiguous", () => {
    expect(
      historicalServingSlotForRedemption("SNACKS", new Date("2026-12-19T09:29:00.000Z"))
    ).toBe(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS);
  });

  it("classifies exactly 3 PM IST as afternoon", () => {
    expect(
      historicalServingSlotForRedemption("SNACKS", new Date("2026-12-19T09:30:00.000Z"))
    ).toBe(COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON);
  });

  it("respects IST midnight crossing for redemption dates", () => {
    const instant = new Date("2026-12-18T18:30:00.000Z");
    expect(istCalendarDate(instant)).toBe("2026-12-19");
    const morningIst = new Date("2026-12-19T03:00:00.000Z");
    expect(historicalServingSlotForRedemption("SNACKS", morningIst)).toBe(
      COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING
    );
  });
});