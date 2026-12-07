import { describe, expect, it } from "vitest";

import type { RegistrationAttemptRecord } from "@/lib/registration-attempt";
import {
  consolidatePartialRegistrationAttempts,
  consolidatedPartialVisibleAfterDismissal,
  countConsolidatedPartials,
  pickCanonicalPartialAttempt,
} from "@/lib/partial-registration-consolidation";

const baseAttempt = (
  patch: Partial<RegistrationAttemptRecord>
): RegistrationAttemptRecord => ({
  id: patch.id ?? "att-1",
  eventId: patch.eventId ?? "evt-1",
  source: patch.source ?? "WEBSITE",
  status: patch.status ?? "IN_PROGRESS",
  phone: patch.phone ?? "9876543210",
  phoneLast10: patch.phoneLast10 ?? "9876543210",
  email: patch.email ?? "test@example.com",
  emailNormalized: patch.emailNormalized ?? "test@example.com",
  name: patch.name ?? "Student",
  classLabel: patch.classLabel ?? null,
  gender: patch.gender ?? null,
  board: patch.board ?? null,
  interestedStream: patch.interestedStream ?? null,
  college: patch.college ?? null,
  city: patch.city ?? null,
  seminarInterests: [],
  attributionTrackingCode: null,
  lastStep: patch.lastStep ?? "NAME",
  startedAt: patch.startedAt ?? "2026-01-01T10:00:00.000Z",
  lastActivityAt: patch.lastActivityAt ?? "2026-01-01T10:00:00.000Z",
  completedAt: null,
  completedRegistrationId: null,
  whatsappWaId: null,
  createdAt: patch.createdAt ?? "2026-01-01T10:00:00.000Z",
  updatedAt: patch.updatedAt ?? "2026-01-01T10:00:00.000Z",
});

describe("partial registration consolidation", () => {
  it("merges website and whatsapp attempts for the same phone", () => {
    const attempts = [
      baseAttempt({
        id: "web",
        source: "WEBSITE",
        status: "ABANDONED",
        lastActivityAt: "2026-01-01T09:00:00.000Z",
      }),
      baseAttempt({
        id: "wa",
        source: "WHATSAPP",
        status: "IN_PROGRESS",
        lastActivityAt: "2026-01-01T11:00:00.000Z",
        name: "WhatsApp Lead",
      }),
    ];
    const rows = consolidatePartialRegistrationAttempts({
      attempts,
      completedStudentPhonesByEvent: new Map(),
      dismissalsByKey: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect([...(rows[0]?.attemptIds ?? [])].sort()).toEqual(["wa", "web"]);
    expect(rows[0]?.name).toBe("WhatsApp Lead");
    expect(rows[0]?.source).toBe("Multiple");
    expect(countConsolidatedPartials(rows)).toBe(1);
  });

  it("excludes phones with completed student registrations", () => {
    const completed = new Map<string, Set<string>>();
    completed.set("evt-1", new Set(["9876543210"]));
    const rows = consolidatePartialRegistrationAttempts({
      attempts: [baseAttempt({})],
      completedStudentPhonesByEvent: completed,
      dismissalsByKey: new Map(),
    });
    expect(rows).toHaveLength(0);
  });

  it("skips attempts without valid phoneLast10", () => {
    const rows = consolidatePartialRegistrationAttempts({
      attempts: [
        {
          ...baseAttempt({}),
          phoneLast10: null,
          phone: "",
        },
      ],
      completedStudentPhonesByEvent: new Map(),
      dismissalsByKey: new Map(),
    });
    expect(rows).toHaveLength(0);
  });

  it("hides dismissed partials unless a newer attempt started", () => {
    const attempts = [
      baseAttempt({
        startedAt: "2026-01-01T08:00:00.000Z",
      }),
    ];
    const dismissals = new Map([["evt-1:9876543210", "2026-01-01T09:00:00.000Z"]]);
    expect(
      consolidatedPartialVisibleAfterDismissal({
        attempts,
        dismissedAt: dismissals.get("evt-1:9876543210"),
      })
    ).toBe(false);

    const rows = consolidatePartialRegistrationAttempts({
      attempts,
      completedStudentPhonesByEvent: new Map(),
      dismissalsByKey: dismissals,
    });
    expect(rows).toHaveLength(0);

    const revived = consolidatePartialRegistrationAttempts({
      attempts: [
        ...attempts,
        baseAttempt({
          id: "new",
          startedAt: "2026-01-01T10:00:00.000Z",
          lastActivityAt: "2026-01-01T10:00:00.000Z",
        }),
      ],
      completedStudentPhonesByEvent: new Map(),
      dismissalsByKey: dismissals,
    });
    expect(revived).toHaveLength(1);
  });

  it("prefers in-progress over abandoned for canonical fields", () => {
    const canonical = pickCanonicalPartialAttempt([
      baseAttempt({
        status: "ABANDONED",
        name: "Old",
        lastActivityAt: "2026-01-02T10:00:00.000Z",
      }),
      baseAttempt({
        id: "active",
        status: "IN_PROGRESS",
        name: "Active",
        lastActivityAt: "2026-01-01T10:00:00.000Z",
      }),
    ]);
    expect(canonical?.id).toBe("active");
    expect(canonical?.name).toBe("Active");
  });
});