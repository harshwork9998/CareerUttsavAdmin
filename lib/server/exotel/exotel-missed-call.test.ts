import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { consolidatePartialRegistrationAttempts } from "@/lib/partial-registration-consolidation";
import { ATTEMPT_SOURCE_LABELS } from "@/lib/registration-attempt";
import { REGISTRATION_SOURCE_LABELS } from "@/lib/registration-source";
import {
  canonicalizeExotelIvrDigits,
  parseExotelIvrNumbers,
  verifyExotelPassthruSecret,
} from "@/lib/server/exotel/exotel-config";
import { handleExotelMissedCallGet } from "@/lib/server/exotel/exotel-missed-call-handler";
import {
  parseExotelPassthruGetRequest,
  parseExotelPassthruTimestamp,
} from "@/lib/server/exotel/exotel-passthru";

const processMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/server/exotel/exotel-missed-call-service", () => ({
  processExotelMissedCallDurable: (...args: unknown[]) => processMock(...args),
}));

vi.mock("@/lib/server/registration-persistence-mode", () => ({
  isPrismaRegistrationPersistence: vi.fn(() => true),
}));

describe("exotel passthru parsing", () => {
  it("parses timestamps: UTC Zulu, explicit offsets, and timezone-less IST", () => {
    expect(parseExotelPassthruTimestamp("2026-12-05T09:00:00.000Z")?.toISOString()).toBe(
      "2026-12-05T09:00:00.000Z"
    );
    expect(parseExotelPassthruTimestamp("2026-12-05T14:30:00+05:30")?.toISOString()).toBe(
      "2026-12-05T09:00:00.000Z"
    );
    // Exotel CurrentTime-style value without offset → Asia/Kolkata wall clock.
    expect(parseExotelPassthruTimestamp("2026-12-05 14:30:00")?.toISOString()).toBe(
      "2026-12-05T09:00:00.000Z"
    );
  });

  it("normalizes IVR destinations and rejects outbound calls", () => {
    expect(canonicalizeExotelIvrDigits("080-468-10000")).toBe("8046810000");
    expect(canonicalizeExotelIvrDigits("8046810000")).toBe("8046810000");
    expect(canonicalizeExotelIvrDigits("+918046810000")).toBe("8046810000");

    const inbound = parseExotelPassthruGetRequest(
      new URLSearchParams({
        CallSid: "abc123def456",
        Direction: "incoming",
        CallTo: "+918046810000",
        CallFrom: "+919876543210",
        CurrentTime: "2026-12-05 14:30:00",
      }),
      parseExotelIvrNumbers("08046810000")
    );
    expect(inbound.ok).toBe(true);
    if (inbound.ok) {
      expect(inbound.value.callerPhoneLast10).toBe("9876543210");
    }

    const outbound = parseExotelPassthruGetRequest(
      new URLSearchParams({
        CallSid: "abc123def457",
        Direction: "outbound",
        CallTo: "+918046810000",
        CallFrom: "+919876543210",
      }),
      parseExotelIvrNumbers("08046810000")
    );
    expect(outbound.ok).toBe(false);
  });

  it("rejects invalid callers and wrong IVR", () => {
    const invalidCaller = parseExotelPassthruGetRequest(
      new URLSearchParams({
        CallSid: "abc123def458",
        Direction: "incoming",
        CallTo: "+918046810000",
        CallFrom: "12345",
      }),
      ["8046810000"]
    );
    expect(invalidCaller.ok).toBe(false);

    const wrongIvr = parseExotelPassthruGetRequest(
      new URLSearchParams({
        CallSid: "abc123def459",
        Direction: "incoming",
        CallTo: "+919999999999",
        CallFrom: "+919876543210",
      }),
      ["8046810000"]
    );
    expect(wrongIvr.ok).toBe(false);
  });
});

describe("exotel webhook handler", () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    processMock.mockReset();
    processMock.mockResolvedValue("lead_created");
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it("returns 503 when enabled but secret is missing", async () => {
    process.env.EXOTEL_MISSED_CALL_ENABLED = "true";
    delete process.env.EXOTEL_PASSTHRU_SECRET;
    const res = await handleExotelMissedCallGet(
      "https://admin.example/api/webhooks/exotel/missed-call?key=x"
    );
    expect(res.status).toBe(503);
  });

  it("returns 404 when integration is disabled", async () => {
    process.env.EXOTEL_MISSED_CALL_ENABLED = "false";
    const res = await handleExotelMissedCallGet(
      "https://admin.example/api/webhooks/exotel/missed-call"
    );
    expect(res.status).toBe(404);
    expect(processMock).not.toHaveBeenCalled();
  });

  it("returns 403 for unauthorized callbacks", async () => {
    process.env.EXOTEL_MISSED_CALL_ENABLED = "true";
    process.env.EXOTEL_PASSTHRU_SECRET = "top-secret";
    const res = await handleExotelMissedCallGet(
      "https://admin.example/api/webhooks/exotel/missed-call?key=wrong"
    );
    expect(res.status).toBe(403);
  });

  it("processes a valid GET callback after auth", async () => {
    process.env.EXOTEL_MISSED_CALL_ENABLED = "true";
    process.env.EXOTEL_PASSTHRU_SECRET = "top-secret";
    const url =
      "https://admin.example/api/webhooks/exotel/missed-call?key=top-secret" +
      "&CallSid=callsidthirteen&Direction=incoming&CallTo=%2B918046810000" +
      "&CallFrom=%2B919876543210&CurrentTime=2026-12-05%2014%3A30%3A00";
    const res = await handleExotelMissedCallGet(url);
    expect(res.status).toBe(200);
    expect(processMock).toHaveBeenCalledOnce();
    expect(res.headers["Cache-Control"]).toContain("no-store");
  });

  it("returns 503 on durable processing failure", async () => {
    process.env.EXOTEL_MISSED_CALL_ENABLED = "true";
    process.env.EXOTEL_PASSTHRU_SECRET = "top-secret";
    processMock.mockRejectedValue(new Error("db down"));
    const url =
      "https://admin.example/api/webhooks/exotel/missed-call?key=top-secret" +
      "&CallSid=callsidthirteen&Direction=incoming&CallTo=%2B918046810000" +
      "&CallFrom=%2B919876543210";
    const res = await handleExotelMissedCallGet(url);
    expect(res.status).toBe(503);
  });
});

describe("telephony labels and consolidation", () => {
  it("exposes Telephony in source labels", () => {
    expect(ATTEMPT_SOURCE_LABELS.TELEPHONY).toBe("Telephony");
    expect(REGISTRATION_SOURCE_LABELS.TELEPHONY).toBe("Telephony");
  });

  it("does not show Multiple when only telephony attempt exists", () => {
    const rows = consolidatePartialRegistrationAttempts({
      attempts: [
        {
          id: "rat-t1",
          eventId: CURRENT_EVENT_ID,
          source: "TELEPHONY",
          status: "IN_PROGRESS",
          phone: "9876543210",
          phoneLast10: "9876543210",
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
          startedAt: "2026-12-05T10:00:00.000Z",
          lastActivityAt: "2026-12-05T10:00:00.000Z",
          completedAt: null,
          completedRegistrationId: null,
          whatsappWaId: null,
          createdAt: "2026-12-05T10:00:00.000Z",
          updatedAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      completedStudentPhonesByEvent: new Map(),
      dismissalsByKey: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.source).toBe("Telephony");
  });
});

describe("exotel secret verification", () => {
  it("uses constant-time comparison", () => {
    expect(verifyExotelPassthruSecret("same", "same")).toBe(true);
    expect(verifyExotelPassthruSecret("same", "diff")).toBe(false);
    expect(verifyExotelPassthruSecret("", "x")).toBe(false);
  });
});