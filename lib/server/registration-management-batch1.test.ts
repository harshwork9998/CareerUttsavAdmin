import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/server/admin-auth", () => ({
  requireSuperuser: vi.fn(),
  requireAdminUser: vi.fn(),
}));

vi.mock("@/lib/server/registration-service", () => ({
  deleteRegistrationForApi: vi.fn(),
}));

import { requireSuperuser } from "@/lib/server/admin-auth";
import { deleteRegistrationForApi } from "@/lib/server/registration-service";
import { DELETE as deleteRegistrationRoute } from "@/app/api/registrations/[id]/route";
import { POST as dismissPartial } from "@/app/api/partial-registrations/dismiss/route";

describe("registration management batch 1 authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when a non-superuser deletes a registration", async () => {
    vi.mocked(requireSuperuser).mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const response = await deleteRegistrationRoute(
      new Request("http://localhost"),
      { params: Promise.resolve({ id: "reg-1" }) }
    );
    expect(response.status).toBe(403);
    expect(deleteRegistrationForApi).not.toHaveBeenCalled();
  });

  it("allows superuser registration deletion", async () => {
    vi.mocked(requireSuperuser).mockResolvedValue({
      user: { id: "su-1", role: "superuser", status: "Active" } as never,
    });
    vi.mocked(deleteRegistrationForApi).mockResolvedValue({
      success: true,
      id: "reg-1",
    });
    const response = await deleteRegistrationRoute(
      new Request("http://localhost"),
      { params: Promise.resolve({ id: "reg-1" }) }
    );
    expect(response.status).toBe(200);
    expect(deleteRegistrationForApi).toHaveBeenCalledWith("reg-1");
  });

  it("returns 403 when a non-superuser dismisses a partial registration", async () => {
    vi.mocked(requireSuperuser).mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const response = await dismissPartial(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ consolidationKey: "evt-1:9876543210" }),
      })
    );
    expect(response.status).toBe(403);
  });
});