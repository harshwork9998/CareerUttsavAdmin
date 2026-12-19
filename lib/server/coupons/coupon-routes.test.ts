import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FOOD_COUPONS_DISABLED_MESSAGE } from "@/lib/coupons/food-coupons-enabled";
import { issueCouponPairs } from "@/lib/server/coupons/issue";

const requireSuperuser = vi.fn();

vi.mock("@/lib/server/admin-auth", () => ({
  requireSuperuser: () => requireSuperuser(),
}));

vi.mock("@/lib/server/coupons/directory", () => ({
  listUniversityCouponCards: vi.fn(async () => ({ cards: [], otherEventRepresentativeCount: 0 })),
  employeeIssuanceByMobile: vi.fn(async () => new Map()),
}));

vi.mock("@/lib/server/coupons/employee-store", () => ({
  listCouponEmployees: vi.fn(async () => []),
  createCouponEmployee: vi.fn(),
  updateCouponEmployee: vi.fn(),
  importCouponEmployees: vi.fn(),
}));

vi.mock("@/lib/server/coupons/issue", () => ({
  issueCouponPairs: vi.fn(async () => ({
    issued: [
      {
        mobileLast10: "9876543210",
        created: true,
        reused: false,
        recipientId: "recipient-1",
        recipientName: "Asha",
        designation: "Dean",
        institution: "River College",
        lunchToken: "lunch-token-should-not-leak",
        snacksToken: "snacks-token-should-not-leak",
        deliveryStatus: "NOT_SENT",
      },
    ],
    failed: [],
  })),
}));

vi.mock("@/lib/server/coupons/dispatch", () => ({
  dispatchCouponMessages: vi.fn(),
}));

const originalCouponsFlag = process.env.FOOD_COUPONS_ENABLED;

describe("coupon management routes", () => {
  beforeEach(() => {
    requireSuperuser.mockReset();
    if (originalCouponsFlag === undefined) delete process.env.FOOD_COUPONS_ENABLED;
    else process.env.FOOD_COUPONS_ENABLED = originalCouponsFlag;
  });

  afterEach(() => {
    if (originalCouponsFlag === undefined) delete process.env.FOOD_COUPONS_ENABLED;
    else process.env.FOOD_COUPONS_ENABLED = originalCouponsFlag;
  });

  it("rejects a food operator before coupon data is read", async () => {
    requireSuperuser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { GET } = await import("@/app/api/coupons/representatives/route");
    const response = await GET();
    expect(response.status).toBe(403);
  });

  it("rejects a gate operator from employee management", async () => {
    requireSuperuser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { GET } = await import("@/app/api/coupons/employees/route");
    const response = await GET(new Request("http://localhost/api/coupons/employees"));
    expect(response.status).toBe(403);
  });

  it("prepares coupons without reporting a WhatsApp delivery or returning tokens", async () => {
    requireSuperuser.mockResolvedValue({ user: { id: "admin-1", role: "user" } });
    const { POST } = await import("@/app/api/coupons/issue/route");
    const response = await POST(
      new Request("http://localhost/api/coupons/issue", {
        method: "POST",
        body: JSON.stringify({
          targets: [
            {
              name: "Asha",
              institution: "River College",
              phone: "9876543210",
              sourceKind: "representative",
            },
          ],
        }),
      })
    );
    const body = (await response.json()) as {
      delivered: boolean;
      whatsapp: string;
      recipients: { deliveryStatus: string; lunchToken?: string }[];
    };
    expect(response.status).toBe(200);
    expect(body.delivered).toBe(false);
    expect(body.whatsapp).toBe("unavailable");
    expect(body.recipients[0]?.deliveryStatus).toBe("NOT_SENT");
    expect(JSON.stringify(body)).not.toContain("lunch-token-should-not-leak");
  });

  it("rejects a food operator from coupon sending", async () => {
    requireSuperuser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { POST } = await import("@/app/api/coupons/send/route");
    const response = await POST(
      new Request("http://localhost/api/coupons/send", {
        method: "POST",
        body: JSON.stringify({
          mode: "send",
          targets: [{ name: "Asha", institution: "River College", phone: "9876543210", sourceKind: "representative" }],
        }),
      })
    );
    expect(response.status).toBe(403);
  });

  it("refuses issuance and still allows reporting when coupons are disabled", async () => {
    process.env.FOOD_COUPONS_ENABLED = "false";
    vi.mocked(issueCouponPairs).mockClear();
    requireSuperuser.mockResolvedValue({ user: { id: "admin-1", role: "superuser" } });
    const { POST } = await import("@/app/api/coupons/issue/route");
    const { GET } = await import("@/app/api/coupons/representatives/route");
    const issued = await POST(
      new Request("http://localhost/api/coupons/issue", {
        method: "POST",
        body: JSON.stringify({
          targets: [
            {
              name: "Asha",
              institution: "River College",
              phone: "9876543210",
              sourceKind: "representative",
            },
          ],
        }),
      })
    );
    const report = await GET();
    expect(issued.status).toBe(503);
    expect(await issued.json()).toMatchObject({
      error: FOOD_COUPONS_DISABLED_MESSAGE,
      code: "food_coupons_disabled",
    });
    expect(vi.mocked(issueCouponPairs)).not.toHaveBeenCalled();
    expect(report.status).toBe(200);
  });
});
