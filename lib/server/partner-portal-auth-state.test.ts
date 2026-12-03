import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPartnerPortalAuthStateForApi } from "@/lib/server/partner-portal-auth-state";

vi.mock("@/lib/server/partner-persistence-mode", () => ({
  isPrismaPartnerPersistence: vi.fn(() => false),
}));

vi.mock("@/lib/server/partners-persistence", () => ({
  loadPartners: vi.fn(() => [
    {
      id: "partner-001",
      name: "Test University",
      portalLogin: "partner@test.edu",
      portalAccessEnabled: true,
      portalAuthVersion: 3,
      portalPasswordChangedAt: "2026-01-01T00:00:00.000Z",
      portalPasswordHash: "scrypt$deadbeefcafebabe$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
    {
      id: "partner-002",
      name: "Other",
      portalLogin: "other@test.edu",
      portalAccessEnabled: false,
      portalAuthVersion: 0,
      portalPasswordHash: null,
    },
  ]),
}));

describe("getPartnerPortalAuthStateForApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns minimal auth fields for an existing partner", async () => {
    const state = await getPartnerPortalAuthStateForApi("partner-001");
    expect(state).toEqual({
      partnerId: "partner-001",
      name: "Test University",
      portalLogin: "partner@test.edu",
      portalAccessEnabled: true,
      portalAuthVersion: 3,
      portalPasswordChangedAt: "2026-01-01T00:00:00.000Z",
      hasPortalPassword: true,
    });
    expect(state).not.toHaveProperty("portalPasswordHash");
    expect(state).not.toHaveProperty("totalAmount");
  });

  it("returns null for unknown partner id (cross-partner isolation)", async () => {
    await expect(getPartnerPortalAuthStateForApi("partner-other")).resolves.toBeNull();
  });
});