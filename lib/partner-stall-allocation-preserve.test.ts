import { describe, expect, it } from "vitest";

import { preserveStallAllocationsOnPartnerships } from "@/lib/partner-stall-allocation";
import type { PartnerEventPartnership } from "@/types";

describe("preserveStallAllocationsOnPartnerships", () => {
  it("keeps existing stalls when partnership patch omits stallAllocations", () => {
    const existing: PartnerEventPartnership[] = [
      {
        eventId: "evt-001",
        deliverables: [],
        seminarSlotCount: 0,
        stallAllocations: [{ identifier: "EP5", identifierKey: "ep5", sortOrder: 0 }],
      },
    ];
    const next: PartnerEventPartnership[] = [
      {
        eventId: "evt-001",
        deliverables: [],
        seminarSlotCount: 0,
      },
    ];
    const merged = preserveStallAllocationsOnPartnerships(existing, next);
    expect(merged?.[0].stallAllocations?.[0].identifier).toBe("EP5");
  });

  it("allows explicit clearing with an empty array", () => {
    const existing: PartnerEventPartnership[] = [
      {
        eventId: "evt-001",
        deliverables: [],
        seminarSlotCount: 0,
        stallAllocations: [{ identifier: "EP5", identifierKey: "ep5", sortOrder: 0 }],
      },
    ];
    const next: PartnerEventPartnership[] = [
      {
        eventId: "evt-001",
        deliverables: [],
        seminarSlotCount: 0,
        stallAllocations: [],
      },
    ];
    const merged = preserveStallAllocationsOnPartnerships(existing, next);
    expect(merged?.[0].stallAllocations).toEqual([]);
  });
});