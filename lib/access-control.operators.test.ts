import { describe, expect, it } from "vitest";

import {
  canAccessRoute,
  canCheckInRegistrations,
  canRedeemFoodCoupons,
  canRegisterOnSpot,
  getDefaultRouteForRole,
  getNavItemsForRole,
  isAdminPortalRole,
} from "@/lib/access-control";

describe("operator access", () => {
  it("sends a gate operator to /gate and a food operator to /food", () => {
    expect(getDefaultRouteForRole("gate_operator")).toBe("/gate");
    expect(getDefaultRouteForRole("food_operator")).toBe("/food");
    expect(getDefaultRouteForRole("user")).toBe("/registrations");
    expect(getDefaultRouteForRole("superuser")).toBe("/dashboard");
  });

  it("limits gate and food operators to their own pages", () => {
    expect(canAccessRoute("gate_operator", "/gate")).toBe(true);
    expect(canAccessRoute("gate_operator", "/registrations")).toBe(false);
    expect(canAccessRoute("gate_operator", "/food")).toBe(false);
    expect(canAccessRoute("gate_operator", "/users")).toBe(false);
    expect(canAccessRoute("food_operator", "/food")).toBe(true);
    expect(canAccessRoute("food_operator", "/gate")).toBe(false);
    expect(canAccessRoute("food_operator", "/registrations")).toBe(false);
    expect(canAccessRoute("food_operator", "/coupons")).toBe(false);
    expect(canAccessRoute("gate_operator", "/coupons")).toBe(false);
    expect(canAccessRoute("user", "/coupons")).toBe(false);
    expect(canAccessRoute("user", "/coupons/employees")).toBe(false);
    expect(canAccessRoute("superuser", "/coupons")).toBe(true);
    expect(canAccessRoute("user", "/gate")).toBe(true);
    expect(canAccessRoute("user", "/food")).toBe(false);
    expect(canAccessRoute("superuser", "/food")).toBe(true);
    expect(canAccessRoute("superuser", "/gate")).toBe(true);
    expect(canAccessRoute("superuser", "/campaigns")).toBe(true);
    expect(canAccessRoute("user", "/on-spot-registration")).toBe(true);
    expect(canAccessRoute("superuser", "/on-spot-registration")).toBe(true);
    expect(canAccessRoute("gate_operator", "/on-spot-registration")).toBe(false);
    expect(canAccessRoute("food_operator", "/on-spot-registration")).toBe(false);
    expect(getNavItemsForRole("gate_operator")).toEqual([]);
    expect(getNavItemsForRole("food_operator")).toEqual([]);
    expect(getNavItemsForRole("user").map((item) => item.href)).toEqual([
      "/registrations",
      "/on-spot-registration",
      "/partners",
      "/seminars",
    ]);
    expect(getNavItemsForRole("user").some((item) => item.href === "/coupons")).toBe(false);
    expect(getNavItemsForRole("superuser").some((item) => item.href === "/coupons")).toBe(true);
    expect(
      getNavItemsForRole("superuser", false).some((item) => item.href === "/coupons")
    ).toBe(false);
    expect(
      getNavItemsForRole("superuser", true).some((item) => item.href === "/coupons")
    ).toBe(true);
    expect(getNavItemsForRole("user", false).map((item) => item.href)).toEqual([
      "/registrations",
      "/on-spot-registration",
      "/partners",
      "/seminars",
    ]);
  });

  it("allows registration check-in for admin roles and gate operators only", () => {
    expect(canCheckInRegistrations("user")).toBe(true);
    expect(canCheckInRegistrations("superuser")).toBe(true);
    expect(canCheckInRegistrations("gate_operator")).toBe(true);
    expect(canCheckInRegistrations("food_operator")).toBe(false);
    expect(canRedeemFoodCoupons("food_operator")).toBe(true);
    expect(canRedeemFoodCoupons("gate_operator")).toBe(false);
    expect(canRedeemFoodCoupons("user")).toBe(false);
    expect(canRedeemFoodCoupons("superuser")).toBe(true);
    expect(canRegisterOnSpot("user")).toBe(true);
    expect(canRegisterOnSpot("superuser")).toBe(true);
    expect(canRegisterOnSpot("gate_operator")).toBe(false);
    expect(canRegisterOnSpot("food_operator")).toBe(false);
    expect(isAdminPortalRole("gate_operator")).toBe(false);
    expect(isAdminPortalRole("food_operator")).toBe(false);
    expect(isAdminPortalRole("user")).toBe(true);
  });
});
