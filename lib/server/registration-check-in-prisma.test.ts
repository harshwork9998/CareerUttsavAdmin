import { beforeEach, describe, expect, it, vi } from "vitest";

import { RegistrationStatus as PrismaRegistrationStatus } from "@/lib/generated/prisma/client";
import { attendanceDateForStorage } from "@/lib/registration-attendance";

const findUnique = vi.fn();
const registrationUpdate = vi.fn();
const attendanceFind = vi.fn();
const attendanceCreate = vi.fn();

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    registration: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      update: (...args: unknown[]) => registrationUpdate(...args),
    },
    registrationAttendance: {
      findUnique: (...args: unknown[]) => attendanceFind(...args),
      create: (...args: unknown[]) => attendanceCreate(...args),
    },
    $transaction: async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        registration: { update: (...args: unknown[]) => registrationUpdate(...args) },
        registrationAttendance: {
          create: (...args: unknown[]) => attendanceCreate(...args),
        },
      }),
  },
}));

import { checkInPrismaRegistration } from "@/lib/server/registration-prisma-store";

const baseRecord = {
  id: "reg-1",
  registrationNumber: "CU-BLR-2026-00042",
  kind: "student",
  eventId: "evt-001",
  eventTitle: "Event",
  status: PrismaRegistrationStatus.Confirmed,
  paymentStatus: "Waived",
  registeredAt: new Date("2026-01-01T10:00:00.000Z"),
  updatedAt: new Date("2026-01-01T10:00:00.000Z"),
  amount: null,
  checkInTime: null,
  studentName: "Student",
  email: "s@example.com",
  phone: "9876543210",
  registrationSeminars: [],
  attendances: [],
};

const day1 = new Date("2026-12-18T18:30:00.000Z");
const day1Late = new Date("2026-12-19T12:00:00.000Z");
const beforeMidnight = new Date("2026-12-18T18:29:59.000Z");
const day2 = new Date("2026-12-19T18:30:00.000Z");

describe("checkInPrismaRegistration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    attendanceFind.mockResolvedValue(null);
    attendanceCreate.mockResolvedValue({});
    registrationUpdate.mockResolvedValue({});
    findUnique.mockImplementation(async (args: { where: Record<string, unknown> }) => {
      if (args.where.id === "reg-1" || args.where.registrationNumber === "CU-BLR-2026-00042") {
        return baseRecord;
      }
      if (args.where.id === "reg-issued") return { ...baseRecord, id: "reg-issued" };
      return null;
    });
  });

  it("checks in a registration number on the first scan of the IST day", async () => {
    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      operatorId: "usr-gate",
      now: day1,
    });

    expect(result.outcome).toBe("checked_in");
    expect(attendanceCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        registrationId: "reg-1",
        attendanceDate: attendanceDateForStorage("2026-12-19"),
        checkedInAt: day1,
        operatorId: "usr-gate",
      }),
    });
    expect(registrationUpdate).toHaveBeenCalledWith({
      where: { id: "reg-1" },
      data: expect.objectContaining({
        status: PrismaRegistrationStatus.CheckedIn,
        checkInTime: day1,
      }),
    });
  });

  it("resolves a previously issued QR that contains the registration id", async () => {
    findUnique.mockImplementation(async (args: { where: { registrationNumber?: string; id?: string } }) => {
      if (args.where.registrationNumber === "reg-issued") return null;
      if (args.where.id === "reg-issued") return { ...baseRecord, id: "reg-issued" };
      return null;
    });

    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      qrPayload: "reg-issued",
      now: day1,
    });

    expect(result.outcome).toBe("checked_in");
    expect(attendanceCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ registrationId: "reg-issued" }),
    });
  });

  it("returns already_checked_in for a second scan on the same IST day", async () => {
    const checkedInAt = new Date("2026-12-19T01:00:00.000Z");
    attendanceFind.mockResolvedValue({ checkedInAt });
    findUnique.mockResolvedValue({
      ...baseRecord,
      status: PrismaRegistrationStatus.CheckedIn,
      checkInTime: checkedInAt,
    });

    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      now: day1Late,
    });

    expect(result.outcome).toBe("already_checked_in");
    if (result.outcome === "already_checked_in") {
      expect(result.attendanceDate).toBe("2026-12-19");
      expect(result.checkedInAt).toBe(checkedInAt.toISOString());
    }
    expect(attendanceCreate).not.toHaveBeenCalled();
    expect(registrationUpdate).not.toHaveBeenCalled();
  });

  it("checks in again on the next IST day without moving the original checkInTime", async () => {
    const first = new Date("2026-12-19T01:00:00.000Z");
    findUnique.mockResolvedValue({
      ...baseRecord,
      status: PrismaRegistrationStatus.CheckedIn,
      checkInTime: first,
    });

    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      now: day2,
    });

    expect(result.outcome).toBe("checked_in");
    if (result.outcome === "checked_in") {
      expect(result.attendanceDate).toBe("2026-12-20");
    }
    const update = registrationUpdate.mock.calls[0]?.[0] as { data: { checkInTime?: Date } };
    expect(update.data.checkInTime).toBeUndefined();
  });

  it("treats 18:30 UTC as the next IST calendar day and 18:29 UTC as the previous day", async () => {
    await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      now: beforeMidnight,
    });
    const first = attendanceCreate.mock.calls[0]?.[0] as {
      data: { attendanceDate: Date };
    };
    expect(first.data.attendanceDate.toISOString()).toBe("2026-12-18T00:00:00.000Z");

    attendanceCreate.mockClear();
    await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      now: day1,
    });
    const second = attendanceCreate.mock.calls[0]?.[0] as {
      data: { attendanceDate: Date };
    };
    expect(second.data.attendanceDate.toISOString()).toBe("2026-12-19T00:00:00.000Z");
  });

  it("records one attendance when a simultaneous insert hits the unique constraint", async () => {
    attendanceCreate.mockRejectedValue({ code: "P2002" });
    attendanceFind.mockResolvedValueOnce(null).mockResolvedValueOnce({
      checkedInAt: day1,
    });

    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
      now: day1,
    });

    expect(result.outcome).toBe("already_checked_in");
    expect(registrationUpdate).not.toHaveBeenCalled();
  });

  it("returns not_found for an unknown QR", async () => {
    const result = await checkInPrismaRegistration({
      eventId: "evt-001",
      qrPayload: "missing-qr",
      now: day1,
    });
    expect(result.outcome).toBe("not_found");
  });
});
