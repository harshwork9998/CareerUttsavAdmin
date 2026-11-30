import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminUser = vi.fn();

vi.mock("@/lib/server/admin-auth", () => ({
  requireAdminUser: () => requireAdminUser(),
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

describe("coupon management routes", () => {
  beforeEach(() => {
    requireAdminUser.mockReset();
  });

  it("rejects a food operator before coupon data is read", async () => {
    requireAdminUser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { GET } = await import("@/app/api/coupons/representatives/route");
    const response = await GET();
    expect(response.status).toBe(403);
  });

  it("rejects a gate operator from employee management", async () => {
    requireAdminUser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { GET } = await import("@/app/api/coupons/employees/route");
    const response = await GET(new Request("http://localhost/api/coupons/employees"));
    expect(response.status).toBe(403);
  });

  it("prepares coupons without reporting a WhatsApp delivery or returning tokens", async () => {
    requireAdminUser.mockResolvedValue({ user: { id: "admin-1", role: "user" } });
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
    requireAdminUser.mockResolvedValue(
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
});
