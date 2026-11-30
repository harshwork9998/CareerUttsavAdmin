import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireFoodRedemptionUser = vi.fn();

vi.mock("@/lib/server/admin-auth", () => ({
  requireFoodRedemptionUser: () => requireFoodRedemptionUser(),
}));

vi.mock("@/lib/server/coupons/redeem", () => ({
  redeemFoodCoupon: vi.fn(async () => ({ outcome: "redeemed", meal: "LUNCH" })),
}));

describe("food redemption route access", () => {
  beforeEach(() => {
    requireFoodRedemptionUser.mockReset();
  });

  it("rejects a gate operator", async () => {
    requireFoodRedemptionUser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { POST } = await import("@/app/api/coupons/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/coupons/redeem", {
        method: "POST",
        body: JSON.stringify({ qrPayload: "cu-food-coupon:abcdefghijklmnopqrstuvwxyz012345" }),
      })
    );
    expect(response.status).toBe(403);
  });

  it("allows a food operator through to redemption", async () => {
    requireFoodRedemptionUser.mockResolvedValue({ user: { id: "food-1", role: "food_operator" } });
    const { POST } = await import("@/app/api/coupons/redeem/route");
    const response = await POST(
      new Request("http://localhost/api/coupons/redeem", {
        method: "POST",
        body: JSON.stringify({ qrPayload: "cu-food-coupon:abcdefghijklmnopqrstuvwxyz012345" }),
      })
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { outcome: string };
    expect(body.outcome).toBe("redeemed");
    expect(JSON.stringify(body)).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });
});
