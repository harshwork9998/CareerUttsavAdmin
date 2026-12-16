import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminUser = vi.hoisted(() => vi.fn());

vi.mock("@/lib/server/admin-auth", () => ({
  requireAdminUser,
}));

import { GET } from "@/app/api/registrations/bulk/template/route";
import { POST } from "@/app/api/registrations/bulk/imports/route";

describe("bulk registration authorisation", () => {
  beforeEach(() => {
    requireAdminUser.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
  });

  it("rejects an unauthorised template download before building a workbook", async () => {
    const response = await GET(new Request("http://localhost/api/registrations/bulk/template?eventId=evt-001"));
    expect(response.status).toBe(403);
  });

  it("rejects an unauthorised import before reading the upload", async () => {
    const response = await POST(new Request("http://localhost/api/registrations/bulk/imports", { method: "POST" }));
    expect(response.status).toBe(403);
  });
});
