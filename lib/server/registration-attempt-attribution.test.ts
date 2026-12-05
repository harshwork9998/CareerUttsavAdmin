import { beforeEach, describe, expect, it, vi } from "vitest";

import { CURRENT_EVENT_ID } from "@/lib/current-events";
import type { RegistrationAttemptRecord } from "@/lib/registration-attempt";
import { resolveStudentRegistrationAttemptForCompletion } from "@/lib/server/registration-attempt-attribution";

const PHONE = "9876543210";

const { getAttemptMock, listAttemptsMock } = vi.hoisted(() => ({
  getAttemptMock: vi.fn(),
  listAttemptsMock: vi.fn(),
}));

vi.mock("@/lib/server/registration-attempt-store", () => ({
  getRegistrationAttempt: (...args: unknown[]) => getAttemptMock(...args),
  listInProgressRegistrationAttemptsForPhone: (...args: unknown[]) =>
    listAttemptsMock(...args),
}));

function attempt(
  overrides: Partial<RegistrationAttemptRecord> & Pick<RegistrationAttemptRecord, "id" | "source" | "startedAt">
): RegistrationAttemptRecord {
  return {
    eventId: CURRENT_EVENT_ID,
    status: "IN_PROGRESS",
    phone: PHONE,
    phoneLast10: PHONE,
    email: null,
    emailNormalized: null,
    name: null,
    classLabel: null,
    gender: null,
    board: null,
    interestedStream: null,
    college: null,
    city: null,
    seminarInterests: [],
    attributionTrackingCode: null,
    lastStep: "WELCOME",
    lastActivityAt: overrides.startedAt,
    completedAt: null,
    completedRegistrationId: null,
    whatsappWaId: null,
    createdAt: overrides.startedAt,
    updatedAt: overrides.startedAt,
    ...overrides,
  };
}

describe("resolveStudentRegistrationAttemptForCompletion", () => {
  beforeEach(() => {
    getAttemptMock.mockReset();
    listAttemptsMock.mockReset();
  });

  it("rejects public Telephony attempt IDs", async () => {
    getAttemptMock.mockResolvedValue(
      attempt({ id: "rat-tel", source: "TELEPHONY", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    const result = await resolveStudentRegistrationAttemptForCompletion({
      eventId: CURRENT_EVENT_ID,
      phoneLast10: PHONE,
      clientAttemptId: "rat-tel",
    });
    expect(result.ok).toBe(false);
  });

  it("preserves earliest Telephony attribution over a later Website attempt", async () => {
    getAttemptMock.mockResolvedValue(
      attempt({
        id: "rat-web",
        source: "WEBSITE",
        startedAt: "2026-01-02T00:00:00.000Z",
        lastStep: "YOU",
      })
    );
    listAttemptsMock.mockResolvedValue([
      attempt({
        id: "rat-tel",
        source: "TELEPHONY",
        startedAt: "2026-01-01T00:00:00.000Z",
      }),
      attempt({
        id: "rat-web",
        source: "WEBSITE",
        startedAt: "2026-01-02T00:00:00.000Z",
        lastStep: "YOU",
      }),
    ]);

    const result = await resolveStudentRegistrationAttemptForCompletion({
      eventId: CURRENT_EVENT_ID,
      phoneLast10: PHONE,
      clientAttemptId: "rat-web",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.source).toBe("TELEPHONY");
      expect(result.value.attemptId).toBe("rat-tel");
    }
  });

  it("preserves Website when it started before Telephony", async () => {
    getAttemptMock.mockResolvedValue(
      attempt({
        id: "rat-web",
        source: "WEBSITE",
        startedAt: "2026-01-01T00:00:00.000Z",
        lastStep: "YOU",
      })
    );
    listAttemptsMock.mockResolvedValue([
      attempt({
        id: "rat-web",
        source: "WEBSITE",
        startedAt: "2026-01-01T00:00:00.000Z",
        lastStep: "YOU",
      }),
      attempt({
        id: "rat-tel",
        source: "TELEPHONY",
        startedAt: "2026-01-02T00:00:00.000Z",
      }),
    ]);

    const result = await resolveStudentRegistrationAttemptForCompletion({
      eventId: CURRENT_EVENT_ID,
      phoneLast10: PHONE,
      clientAttemptId: "rat-web",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.source).toBe("WEBSITE");
      expect(result.value.attemptId).toBe("rat-web");
    }
  });
});