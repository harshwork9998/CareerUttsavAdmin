import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/lib/generated/prisma/client";

const transactionMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    $transaction: (...args: unknown[]) => transactionMock(...args),
  },
}));

vi.mock("@/lib/server/registration-persistence-mode", () => ({
  isPrismaRegistrationPersistence: vi.fn(() => true),
}));

describe("processExotelMissedCallDurable transaction safety", () => {
  beforeEach(() => {
    transactionMock.mockReset();
  });

  it("rolls back when attempt creation fails (receipt not left committed)", async () => {
    transactionMock.mockImplementation(async (callback) => {
      const tx = {
        exotelMissedCallReceipt: {
          create: vi.fn().mockResolvedValue({ callSid: "sid-1" }),
        },
        registration: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        registrationAttempt: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockRejectedValue(new Error("insert failed")),
        },
        partialRegistrationDismissal: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      };
      return callback(tx);
    });

    const { processExotelMissedCallDurable } = await import(
      "@/lib/server/exotel/exotel-missed-call-service"
    );

    await expect(
      processExotelMissedCallDurable({
        callSid: "sid-1",
        callerPhoneLast10: "9876543210",
        destinationCanonical: "8046810000",
        direction: "incoming",
        callTime: new Date(),
      })
    ).rejects.toThrow("insert failed");
    expect(transactionMock).toHaveBeenCalledOnce();
  });

  it("recovers from concurrent telephony unique races", async () => {
    transactionMock.mockImplementation(async (callback) => {
      const racedAttempt = {
        id: "rat-raced",
        startedAt: new Date("2026-01-01T00:00:00.000Z"),
      };
      const create = vi
        .fn()
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError("race", {
            code: "P2002",
            clientVersion: "test",
          })
        );
      const tx = {
        exotelMissedCallReceipt: {
          create: vi.fn().mockResolvedValue({ callSid: "sid-2" }),
        },
        registration: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        registrationAttempt: {
          findFirst: vi
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(racedAttempt),
          create,
          update: vi.fn().mockResolvedValue(racedAttempt),
        },
        partialRegistrationDismissal: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      };
      return callback(tx);
    });

    const { processExotelMissedCallDurable } = await import(
      "@/lib/server/exotel/exotel-missed-call-service"
    );

    const outcome = await processExotelMissedCallDurable({
      callSid: "sid-2",
      callerPhoneLast10: "9876543210",
      destinationCanonical: "8046810000",
      direction: "incoming",
      callTime: new Date(),
    });
    expect(outcome).toBe("lead_reused");
  });
});