import { beforeEach, describe, expect, it, vi } from "vitest";

const prisma = {
  couponEmployee: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  couponRecipient: {
    findMany: vi.fn(),
  },
  coupon: {
    updateMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
};

vi.mock("@/lib/server/prisma", () => ({ prisma }));

describe("coupon employee store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (handler: (tx: typeof prisma) => Promise<void>) => {
      await handler(prisma);
    });
  });

  it("lists only active employees", async () => {
    prisma.couponEmployee.findMany.mockResolvedValue([]);
    const { listCouponEmployees } = await import("@/lib/server/coupons/employee-store");
    await listCouponEmployees();
    expect(prisma.couponEmployee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) })
    );
  });

  it("soft deletes and revokes employee-issued coupons only", async () => {
    prisma.couponEmployee.findFirst.mockResolvedValue({
      id: "emp-1",
      eventId: "evt-001",
      name: "Asha",
      designation: "Dean",
      institution: "River",
      mobileNumber: "9876543210",
      mobileLast10: "9876543210",
    });
    prisma.$queryRaw.mockResolvedValue([{ id: "emp-1" }]);
    prisma.couponRecipient.findMany.mockResolvedValue([
      { coupons: [{ id: "c-lunch" }, { id: "c-snacks" }] },
    ]);
    const { softDeleteCouponEmployee } = await import("@/lib/server/coupons/employee-store");
    const result = await softDeleteCouponEmployee("emp-1");
    expect(result.ok).toBe(true);
    expect(prisma.couponEmployee.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) })
    );
    expect(prisma.coupon.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["c-lunch", "c-snacks"] }, revokedAt: null },
      })
    );
  });

  it("returns not found on duplicate delete", async () => {
    prisma.couponEmployee.findFirst.mockResolvedValue(null);
    const { softDeleteCouponEmployee } = await import("@/lib/server/coupons/employee-store");
    const result = await softDeleteCouponEmployee("missing");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(404);
  });
});