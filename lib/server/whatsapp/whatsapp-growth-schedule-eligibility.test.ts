import { beforeEach, describe, expect, it, vi } from "vitest";

const updateManyMock = vi.fn();
const triggerCountMock = vi.fn();
const conversationFindUniqueMock = vi.fn();

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    whatsAppRegistrationConversation: {
      updateMany: (...args: unknown[]) => updateManyMock(...args),
      findUnique: (...args: unknown[]) => conversationFindUniqueMock(...args),
    },
    whatsAppPostRegistrationTrigger: {
      count: (...args: unknown[]) => triggerCountMock(...args),
    },
  },
}));

import {
  markPostRegistrationEntryPassDelivered,
  recordEntryPassAnchorForRegistration,
} from "@/lib/server/whatsapp/whatsapp-growth-schedule-eligibility";

describe("post-registration growth schedule eligibility", () => {
  beforeEach(() => {
    updateManyMock.mockReset();
    triggerCountMock.mockReset();
    conversationFindUniqueMock.mockReset();
    updateManyMock.mockResolvedValue({ count: 1 });
    triggerCountMock.mockResolvedValue(0);
  });

  it("persists entry-pass delivery timestamp only when not already set", async () => {
    const at = new Date("2026-10-22T12:00:00.000Z");
    const saved = await markPostRegistrationEntryPassDelivered("919876543210", at);

    expect(saved).toBe(true);
    expect(updateManyMock).toHaveBeenCalledWith({
      where: {
        waId: "919876543210",
        postRegistrationEntryPassDeliveredAt: null,
      },
      data: { postRegistrationEntryPassDeliveredAt: at },
    });
  });

  it("returns false when timestamp was already recorded (idempotent)", async () => {
    updateManyMock.mockResolvedValue({ count: 0 });
    const at = new Date("2026-10-22T12:00:00.000Z");
    const saved = await markPostRegistrationEntryPassDelivered("919876543210", at);
    expect(saved).toBe(false);
  });

  it("replaces a stale entry-pass timestamp for a registration that has no triggers", async () => {
    const deliveredAt = new Date("2026-11-30T07:17:00.000Z");
    const anchor = await recordEntryPassAnchorForRegistration({
      waId: "919876543210",
      registrationId: "reg-002",
      deliveredAt,
    });
    expect(anchor).toBe(deliveredAt);
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { waId: "919876543210" },
      data: { postRegistrationEntryPassDeliveredAt: deliveredAt },
    });
  });

  it("keeps the stored entry-pass timestamp once growth triggers exist", async () => {
    const stored = new Date("2026-11-30T07:17:00.000Z");
    triggerCountMock.mockResolvedValue(4);
    conversationFindUniqueMock.mockResolvedValue({
      postRegistrationEntryPassDeliveredAt: stored,
    });
    const anchor = await recordEntryPassAnchorForRegistration({
      waId: "919876543210",
      registrationId: "reg-002",
      deliveredAt: new Date("2026-11-30T09:00:00.000Z"),
    });
    expect(anchor).toBe(stored);
    expect(updateManyMock).not.toHaveBeenCalled();
  });
});