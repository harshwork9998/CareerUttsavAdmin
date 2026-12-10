import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminUser = vi.fn();
const softDeleteCouponEmployee = vi.fn();
const softDeleteCouponEmployees = vi.fn();

vi.mock("@/lib/server/admin-auth", () => ({
  requireAdminUser: () => requireAdminUser(),
}));

vi.mock("@/lib/server/coupons/employee-store", () => ({
  softDeleteCouponEmployee,
  softDeleteCouponEmployees,
  updateCouponEmployee: vi.fn(),
}));

describe("employee delete routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects food operators from deleting employees", async () => {
    requireAdminUser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const { DELETE } = await import("@/app/api/coupons/employees/[id]/route");
    const response = await DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ id: "emp-1" }),
    });
    expect(response.status).toBe(403);
  });

  it("deletes one employee", async () => {
    requireAdminUser.mockResolvedValue({ user: { id: "admin-1", role: "user" } });
    softDeleteCouponEmployee.mockResolvedValue({ ok: true });
    const { DELETE } = await import("@/app/api/coupons/employees/[id]/route");
    const response = await DELETE(new Request("http://localhost"), {
      params: Promise.resolve({ id: "emp-1" }),
    });
    expect(response.status).toBe(200);
    expect(softDeleteCouponEmployee).toHaveBeenCalledWith("emp-1");
  });

  it("bulk deletes requested ids", async () => {
    requireAdminUser.mockResolvedValue({ user: { id: "admin-1", role: "user" } });
    softDeleteCouponEmployees.mockResolvedValue({ deletedIds: ["a", "b"], notFoundIds: ["c"] });
    const { POST } = await import("@/app/api/coupons/employees/delete/route");
    const response = await POST(
      new Request("http://localhost/api/coupons/employees/delete", {
        method: "POST",
        body: JSON.stringify({ ids: ["a", "b", "c"] }),
      })
    );
    const body = (await response.json()) as { deletedCount: number; notFoundIds: string[] };
    expect(response.status).toBe(200);
    expect(body.deletedCount).toBe(2);
    expect(body.notFoundIds).toEqual(["c"]);
  });
});