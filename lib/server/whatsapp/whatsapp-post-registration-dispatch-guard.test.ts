import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUniqueTrigger, findUniqueRegistration } = vi.hoisted(() => ({
  findUniqueTrigger: vi.fn(),
  findUniqueRegistration: vi.fn(),
}));

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    whatsAppPostRegistrationTrigger: { findUnique: findUniqueTrigger },
    registration: { findUnique: findUniqueRegistration },
  },
}));

import { postRegistrationGrowthDispatchBlockReason } from "@/lib/server/whatsapp/whatsapp-post-registration-store";

describe("postRegistrationGrowthDispatchBlockReason", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows dispatch when trigger is CLAIMED and registration exists", async () => {
    findUniqueTrigger.mockResolvedValue({ status: "CLAIMED" });
    findUniqueRegistration.mockResolvedValue({ id: "reg-001" });
    await expect(
      postRegistrationGrowthDispatchBlockReason("trg-1", "reg-001")
    ).resolves.toBeNull();
  });

  it("blocks when registration was deleted", async () => {
    findUniqueTrigger.mockResolvedValue({ status: "CLAIMED" });
    findUniqueRegistration.mockResolvedValue(null);
    await expect(
      postRegistrationGrowthDispatchBlockReason("trg-1", "reg-001")
    ).resolves.toBe("registration_missing");
  });

  it("blocks when trigger was cancelled", async () => {
    findUniqueTrigger.mockResolvedValue({ status: "CANCELLED" });
    findUniqueRegistration.mockResolvedValue({ id: "reg-001" });
    await expect(
      postRegistrationGrowthDispatchBlockReason("trg-1", "reg-001")
    ).resolves.toBe("trigger_cancelled");
  });
});