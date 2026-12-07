import { describe, expect, it } from "vitest";

import {
  normalizeStallIdentifier,
  parseCommaSeparatedStallIdentifiers,
  stallAllocationFingerprint,
  validateAndNormalizeStallAllocations,
} from "@/lib/partner-stall-allocation";
import type { PartnerEventPartnership } from "@/types";

const basePartnership = (): PartnerEventPartnership => ({
  eventId: "evt-001",
  deliverables: [
    {
      id: "d1",
      key: "stallSize",
      label: "Stall Size (Square Meter)",
      included: true,
      option: "6 (3x2)",
    },
  ],
  seminarSlotCount: 0,
});

describe("stall allocation parsing and validation", () => {
  it("parses comma-separated identifiers", () => {
    expect(parseCommaSeparatedStallIdentifiers("KP-G1, KP-G2")).toEqual([
      "KP-G1",
      "KP-G2",
    ]);
  });

  it("normalizes whitespace without altering display beyond trimming", () => {
    const { display, key } = normalizeStallIdentifier("  UP/PP 1 ");
    expect(display).toBe("UP/PP 1");
    expect(key).toBe("up/pp 1");
  });

  it("rejects duplicate identifiers", () => {
    expect(() =>
      validateAndNormalizeStallAllocations({
        partnership: basePartnership(),
        rawIdentifiers: ["EP5", "ep5"],
      })
    ).toThrow(/Duplicate/);
  });

  it("creates a stable fingerprint", () => {
    const rows = validateAndNormalizeStallAllocations({
      partnership: basePartnership(),
      rawIdentifiers: ["EP5"],
    });
    const fp = stallAllocationFingerprint("evt-001", rows);
    expect(fp).toContain("ep5");
  });
});