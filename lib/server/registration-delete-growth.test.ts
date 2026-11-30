import { beforeEach, describe, expect, it, vi } from "vitest";

const updateManyTrigger = vi.fn();
const transactionMock = vi.fn();

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    registration: {
      findUnique: vi.fn(async () => ({
        id: "reg-001",
        eventId: "evt-001",
        kind: "student",
      })),
    },
    event: {
      findUnique: vi.fn(async () => ({ registrationCount: 1 })),
      update: vi.fn(),
    },
    $transaction: (...args: unknown[]) => transactionMock(...args),
  },
}));

vi.mock("@/lib/server/whatsapp/whatsapp-conversation-store", () => ({
  resetWhatsAppConversationsForDeletedRegistration: vi.fn(async () => 1),
}));

import { deletePrismaRegistration } from "@/lib/server/registration-prisma-store";

describe("deletePrismaRegistration growth trigger cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transactionMock.mockImplementation(async (callback: (tx: unknown) => Promise<void>) =>
      callback({
        registration: { delete: vi.fn() },
        event: {
          findUnique: vi.fn(async () => ({ registrationCount: 1 })),
          update: vi.fn(),
        },
        whatsAppPostRegistrationTrigger: {
          updateMany: updateManyTrigger,
        },
      })
    );
    updateManyTrigger.mockResolvedValue({ count: 2 });
  });

  it("cancels pending growth triggers during registration delete", async () => {
    await deletePrismaRegistration("reg-001");
    expect(updateManyTrigger).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          registrationId: "reg-001",
          status: { in: ["PENDING", "CLAIMED"] },
        }),
        data: expect.objectContaining({ status: "CANCELLED" }),
      })
    );
  });
});