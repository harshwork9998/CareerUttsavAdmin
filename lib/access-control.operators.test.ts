import { describe, expect, it } from "vitest";

import {
  canAccessRoute,
  canCheckInRegistrations,
  canRedeemFoodCoupons,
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
    expect(canAccessRoute("user", "/coupons")).toBe(true);
    expect(canAccessRoute("superuser", "/coupons")).toBe(true);
    expect(canAccessRoute("user", "/gate")).toBe(true);
    expect(canAccessRoute("user", "/food")).toBe(true);
    expect(canAccessRoute("superuser", "/food")).toBe(true);
    expect(canAccessRoute("superuser", "/gate")).toBe(true);
    expect(canAccessRoute("superuser", "/campaigns")).toBe(true);
    expect(getNavItemsForRole("gate_operator")).toEqual([]);
    expect(getNavItemsForRole("food_operator")).toEqual([]);
    expect(getNavItemsForRole("user").some((item) => item.href === "/coupons")).toBe(true);
    expect(getNavItemsForRole("superuser").some((item) => item.href === "/coupons")).toBe(true);
  });

  it("allows registration check-in for admin roles and gate operators only", () => {
    expect(canCheckInRegistrations("user")).toBe(true);
    expect(canCheckInRegistrations("superuser")).toBe(true);
    expect(canCheckInRegistrations("gate_operator")).toBe(true);
    expect(canCheckInRegistrations("food_operator")).toBe(false);
    expect(canRedeemFoodCoupons("food_operator")).toBe(true);
    expect(canRedeemFoodCoupons("gate_operator")).toBe(false);
    expect(canRedeemFoodCoupons("user")).toBe(true);
    expect(canRedeemFoodCoupons("superuser")).toBe(true);
    expect(isAdminPortalRole("gate_operator")).toBe(false);
    expect(isAdminPortalRole("food_operator")).toBe(false);
    expect(isAdminPortalRole("user")).toBe(true);
  });
});
