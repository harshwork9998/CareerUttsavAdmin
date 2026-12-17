import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Registration } from "@/types";

const { checkInPrismaRegistration, isPrismaRegistrationPersistence } = vi.hoisted(
  () => ({
    checkInPrismaRegistration: vi.fn(),
    isPrismaRegistrationPersistence: vi.fn(() => true),
  })
);

vi.mock("@/lib/server/registration-persistence-mode", () => ({
  isPrismaRegistrationPersistence: () => isPrismaRegistrationPersistence(),
}));

vi.mock("@/lib/server/registration-prisma-store", () => ({
  checkInPrismaRegistration: (...args: unknown[]) =>
    checkInPrismaRegistration(...args),
}));

import {
  checkInRegistrationForApi,
  resolveCheckInIdentifiers,
} from "@/lib/server/registration-check-in";

function sampleRegistration(
  overrides: Partial<Registration> = {}
): Registration {
  return {
    id: "reg-abc",
    registrationNumber: "CU-BLR-2026-00042",
    kind: "student",
    eventId: "evt-001",
    eventTitle: "Career Uttsav",
    status: "Confirmed",
    paymentStatus: "Waived",
    registeredAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:00:00.000Z",
    studentName: "Aarav Sharma",
    email: "aarav@example.com",
    phone: "9876543210",
    college: "School",
    classLabel: "12",
    city: "Bengaluru",
    seminarInterests: [],
    source: "WEBSITE",
    ...overrides,
  } as Registration;
}

describe("resolveCheckInIdentifiers", () => {
  it("keeps a QR payload separate from a typed registration number", () => {
    expect(
      resolveCheckInIdentifiers({
        eventId: "evt-001",
        qrPayload: "  reg-issued ",
      })
    ).toEqual({
      eventId: "evt-001",
      qrPayload: "reg-issued",
    });
    expect(
      resolveCheckInIdentifiers({
        eventId: "evt-001",
        registrationNumber: " CU-BLR-2026-00042 ",
      })
    ).toEqual({
      eventId: "evt-001",
      registrationNumber: "CU-BLR-2026-00042",
    });
  });

  it("rejects a check-in from a food operator", async () => {
    const result = await checkInRegistrationForApi(
      { eventId: "evt-001", qrPayload: "reg-issued" },
      { role: "food_operator", id: "usr-food" }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(403);
    expect(checkInPrismaRegistration).not.toHaveBeenCalled();
  });
});

describe("checkInRegistrationForApi (prisma)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isPrismaRegistrationPersistence.mockReturnValue(true);
  });

  it("returns 404 when registration is missing", async () => {
    checkInPrismaRegistration.mockResolvedValue({ outcome: "not_found" });
    const result = await checkInRegistrationForApi({
      eventId: "evt-001",
      qrPayload: "CU-BLR-2026-99999",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(404);
      expect(result.code).toBe("invalid_registration");
    }
  });

  it("rejects event mismatch", async () => {
    checkInPrismaRegistration.mockResolvedValue({
      outcome: "event_mismatch",
      registration: sampleRegistration({ eventId: "evt-002" }),
    });
    const result = await checkInRegistrationForApi({
      eventId: "evt-001",
      qrPayload: "CU-BLR-2026-00042",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("event_mismatch");
      expect(result.status).toBe(409);
      expect(result.student?.studentName).toBe("Aarav Sharma");
      expect(result.student?.registrationNumber).toBe("CU-BLR-2026-00042");
      expect(result.student?.college).toBe("School");
    }
  });

  it("transitions Confirmed to Checked In", async () => {
    const checkedIn = sampleRegistration({
      status: "Checked In",
      checkInTime: "2026-04-10T08:30:00.000Z",
    });
    checkInPrismaRegistration.mockResolvedValue({
      outcome: "checked_in",
      registration: checkedIn,
    });
    const result = await checkInRegistrationForApi({
      eventId: "evt-001",
      qrPayload: "CU-BLR-2026-00042",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.alreadyCheckedIn).toBe(false);
      expect(result.data.status).toBe("Checked In");
      expect(result.data.checkInTime).toBeDefined();
      expect(result.data.college).toBe("School");
    }
  });

  it("returns alreadyCheckedIn on second scan", async () => {
    const checkedIn = sampleRegistration({
      status: "Checked In",
      checkInTime: "2026-04-10T08:30:00.000Z",
    });
    checkInPrismaRegistration.mockResolvedValue({
      outcome: "already_checked_in",
      registration: checkedIn,
    });
    const result = await checkInRegistrationForApi({
      eventId: "evt-001",
      qrPayload: "CU-BLR-2026-00042",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.alreadyCheckedIn).toBe(true);
    }
  });

  it("rejects a food coupon QR before registration lookup", async () => {
    const result = await checkInRegistrationForApi({
      eventId: "evt-001",
      qrPayload: "cu-food-coupon:abcdefghijklmnopqrstuvwxyz012345",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/food coupon/i);
    }
    expect(checkInPrismaRegistration).not.toHaveBeenCalled();
  });
});
