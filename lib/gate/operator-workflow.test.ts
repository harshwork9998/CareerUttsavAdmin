import { describe, expect, it } from "vitest";

import {
  gateCardFromFailure,
  gateCardFromView,
  gateClassAndStream,
} from "@/lib/gate/check-in-result";
import {
  decideGateScan,
  gateNextStudentQr,
  gateNextStudentSearch,
  gateScanProcessing,
  gateScanResult,
  isCurrentGateSearch,
  noteGateScannerGap,
  type GateScanPhase,
} from "@/lib/gate/operator-workflow";
import type { RegistrationCheckInView } from "@/lib/server/registration-check-in-types";

function view(overrides: Partial<RegistrationCheckInView> = {}): RegistrationCheckInView {
  return {
    id: "reg-1",
    registrationNumber: "CU-BLR-2026-00042",
    studentName: "Anita Rao",
    college: "River College",
    classLabel: "Class 12",
    interestedStream: "Science",
    status: "Checked In",
    eventId: "evt-001",
    eventTitle: "Career Uttsav",
    alreadyCheckedIn: false,
    checkInTime: "2026-12-19T04:30:00.000Z",
    ...overrides,
  };
}

function failure(input: { status?: number; code?: string; message?: string; student?: object }) {
  const error = new Error(input.message ?? "Check-in failed") as Error & {
    status?: number;
    code?: string;
    student?: object;
  };
  error.status = input.status;
  error.code = input.code;
  error.student = input.student;
  return error;
}

describe("gate check-in result cards", () => {
  it("shows a green checked-in card with the operational details", () => {
    const card = gateCardFromView(view());
    expect(card.tone).toBe("success");
    expect(card.heading).toBe("CHECKED IN");
    expect(card.message).toBe("Entry permitted.");
    expect(card.studentName).toBe("Anita Rao");
    expect(card.passId).toBe("CU-BLR-2026-00042");
    expect(card.institution).toBe("River College");
    expect(card.classAndStream).toBe("Class 12 · Science");
    expect(card.previousCheckIn).toBeUndefined();
    expect(card.showNextStudent).toBe(true);
    expect(card.retryable).toBe(false);
  });

  it("shows a red already-checked-in card with the previous IST time", () => {
    const card = gateCardFromView(view({ alreadyCheckedIn: true }));
    expect(card.tone).toBe("rejected");
    expect(card.heading).toBe("ALREADY CHECKED IN");
    expect(card.message).toMatch(/already checked in/i);
    expect(card.previousCheckIn).toMatch(/IST$/);
    expect(card.showNextStudent).toBe(true);
  });

  it("omits a previous check-in time when the server did not provide one", () => {
    const card = gateCardFromView(
      view({ alreadyCheckedIn: true, checkInTime: undefined, classLabel: undefined, interestedStream: "" })
    );
    expect(card.previousCheckIn).toBeUndefined();
    expect(card.classAndStream).toBeUndefined();
    expect(card.institution).toBe("River College");
  });

  it("shows red cards for an invalid pass, a missing registration, and the wrong event", () => {
    expect(gateCardFromFailure(failure({ status: 400, message: "bad" })).heading).toBe(
      "INVALID PASS"
    );
    expect(
      gateCardFromFailure(failure({ status: 404, code: "invalid_registration" })).heading
    ).toBe("REGISTRATION NOT FOUND");
    const wrongEvent = gateCardFromFailure(
      failure({
        status: 409,
        code: "event_mismatch",
        student: {
          studentName: "Anita Rao",
          registrationNumber: "CU-BLR-2026-00042",
          college: "River College",
        },
      })
    );
    expect(wrongEvent.heading).toBe("WRONG EVENT");
    expect(wrongEvent.studentName).toBe("Anita Rao");
    expect(wrongEvent.passId).toBe("CU-BLR-2026-00042");
    expect(gateCardFromFailure(failure({ code: "not_eligible", message: "not eligible" })).heading).toBe(
      "REGISTRATION NOT ELIGIBLE"
    );
    for (const card of [
      gateCardFromFailure(failure({ status: 400 })),
      gateCardFromFailure(failure({ status: 404, code: "invalid_registration" })),
      wrongEvent,
    ]) {
      expect(card.tone).toBe("rejected");
      expect(card.showNextStudent).toBe(true);
    }
  });

  it("treats a connection failure as retryable and not as an invalid pass", () => {
    const card = gateCardFromFailure(new TypeError("Failed to fetch"));
    expect(card.tone).toBe("network");
    expect(card.heading).toBe("CONNECTION PROBLEM");
    expect(card.heading).not.toBe("INVALID PASS");
    expect(card.retryable).toBe(true);
    expect(card.showNextStudent).toBe(true);
    expect(card.passId).toBeUndefined();
    const server = gateCardFromFailure(failure({ status: 503, message: "Check-in failed (503)" }));
    expect(server.tone).toBe("network");
    expect(server.message).not.toContain("503");
  });

  it("renders class or stream alone when the other is missing", () => {
    expect(gateClassAndStream("Class 10", undefined)).toBe("Class 10");
    expect(gateClassAndStream(undefined, "Commerce")).toBe("Commerce");
    expect(gateClassAndStream("  ", " ")).toBeUndefined();
  });
});

describe("gate scanner and manual next-student workflow", () => {
  function step(phase: GateScanPhase, held: string | null, rearm: boolean, sawGap: boolean, payload: string) {
    return decideGateScan({ phase, payload, heldPayload: held, rearm, sawGap });
  }

  it("accepts one scan, then ignores the camera until Next Student and a fresh presentation", () => {
    expect(step("ready", null, false, false, "CU-1")).toBe("submit");
    const processing = gateScanProcessing("CU-1");
    expect(processing.phase).toBe("processing");
    expect(step("processing", processing.heldPayload, false, false, "CU-1")).toBe("ignore");
    expect(step("processing", processing.heldPayload, false, false, "CU-2")).toBe("ignore");
    const showing = gateScanResult();
    expect(step(showing.phase, "CU-1", false, false, "CU-1")).toBe("ignore");

    const next = gateNextStudentQr("CU-1");
    expect(next.result).toBeNull();
    expect(next.mode).toBe("qr");
    expect(next.camera).toBe("keep");
    expect(step(next.phase, next.heldPayload, next.rearm, next.sawGap, "CU-1")).toBe("ignore");
    const sawGap = noteGateScannerGap(next.rearm);
    expect(step(next.phase, next.heldPayload, next.rearm, sawGap, "CU-1")).toBe("submit");
  });

  it("checks in the next student immediately and does not start another camera", () => {
    const next = gateNextStudentQr("CU-1");
    expect(step(next.phase, next.heldPayload, next.rearm, false, "CU-2")).toBe("submit");
    const again = gateNextStudentQr("CU-2");
    expect(again.camera).toBe("keep");
    expect(gateNextStudentQr(again.heldPayload).camera).toBe("keep");
  });

  it("clears manual search without starting the camera", () => {
    const next = gateNextStudentSearch();
    expect(next.mode).toBe("search");
    expect(next.query).toBe("");
    expect(next.matches).toEqual([]);
    expect(next.pending).toBeNull();
    expect(next.result).toBeNull();
    expect(next.focusSearch).toBe(true);
    expect(next.camera).toBe("stopped");
    expect(next.heldPayload).toBeNull();
  });

  it("drops a stale search response after Next Student", () => {
    const previous = 4;
    const current = previous + 1;
    expect(isCurrentGateSearch(previous, current)).toBe(false);
    expect(isCurrentGateSearch(current, current)).toBe(true);
  });
});
