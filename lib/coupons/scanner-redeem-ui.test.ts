import { describe, expect, it } from "vitest";

import {
  foodScannerIsSuccessfulRedemption,
  foodScannerSuccessHeadline,
  foodScannerServingTitle,
  type FoodScannerResult,
} from "@/lib/coupons/scanner-redeem-ui";

describe("food scanner redeem UI copy", () => {
  const lunchOk: FoodScannerResult = { outcome: "redeemed", meal: "LUNCH", serving: "LUNCH" };
  const lunchDup: FoodScannerResult = {
    outcome: "already_redeemed",
    meal: "LUNCH",
    serving: "LUNCH",
  };
  const refreshFirstOk: FoodScannerResult = {
    outcome: "redeemed",
    meal: "SNACKS",
    serving: "REFRESHMENT_FIRST",
  };
  const refreshFirstDup: FoodScannerResult = {
    outcome: "already_redeemed",
    meal: "SNACKS",
    serving: "REFRESHMENT_FIRST",
  };
  const refreshSecondOk: FoodScannerResult = {
    outcome: "redeemed",
    meal: "SNACKS",
    serving: "REFRESHMENT_SECOND",
  };
  const refreshSecondDup: FoodScannerResult = {
    outcome: "already_redeemed",
    meal: "SNACKS",
    serving: "REFRESHMENT_SECOND",
  };
  const blocked: FoodScannerResult = { outcome: "refreshment_blocked_hours", meal: "SNACKS" };
  const invalid: FoodScannerResult = { outcome: "invalid" };

  it("maps serving titles", () => {
    expect(foodScannerServingTitle("LUNCH", "LUNCH")).toBe("Lunch Lounge");
    expect(foodScannerServingTitle("REFRESHMENT_FIRST", "SNACKS")).toContain("first");
    expect(foodScannerServingTitle("REFRESHMENT_SECOND", "SNACKS")).toContain("second");
    expect(foodScannerServingTitle(undefined, "SNACKS")).toBe("Refreshment Pass");
  });

  it("shows success headlines only for redeemed outcome", () => {
    expect(foodScannerSuccessHeadline(lunchOk, true)).toBe("Lunch redemption successful");
    expect(foodScannerSuccessHeadline(refreshFirstOk, true)).toContain("First");
    expect(foodScannerSuccessHeadline(refreshSecondOk, true)).toContain("Second");
    expect(foodScannerIsSuccessfulRedemption(lunchOk)).toBe(true);
    expect(foodScannerIsSuccessfulRedemption(lunchDup)).toBe(false);
  });

  it("shows duplicate messages per serving", () => {
    expect(foodScannerSuccessHeadline(lunchDup, false)).toBe("Already redeemed today");
    expect(foodScannerSuccessHeadline(refreshFirstDup, false)).toContain("first serving");
    expect(foodScannerSuccessHeadline(refreshSecondDup, false)).toContain("second serving");
  });

  it("treats blocked hours as failure, not success", () => {
    expect(foodScannerSuccessHeadline(blocked, false)).toContain("unavailable");
    expect(foodScannerSuccessHeadline(blocked, true)).toContain("unavailable");
    expect(foodScannerIsSuccessfulRedemption(blocked)).toBe(false);
  });

  it("covers invalid QR copy path via non-success branch", () => {
    expect(foodScannerIsSuccessfulRedemption(invalid)).toBe(false);
    expect(foodScannerSuccessHeadline(invalid, false)).toBe("Already redeemed today");
  });

  it("surfaces wrong-zone and unassigned operator headlines", () => {
    expect(
      foodScannerSuccessHeadline({ outcome: "wrong_zone", recipientZone: "ZONE_2" }, false)
    ).toBe("Wrong zone");
    expect(
      foodScannerSuccessHeadline({ outcome: "operator_unassigned", message: "Contact admin" }, false)
    ).toContain("not assigned");
  });
});