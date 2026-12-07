import { describe, expect, it } from "vitest";

import { applyStallCommaInputToPartnership } from "@/lib/partner-stall-allocation";
import {
  applyAllStallNumberDrafts,
  registerStallNumberDraftGetter,
  resetStallNumberDraftRegistryForTests,
} from "@/lib/partner-stall-numbers-draft-registry";
import type { PartnerEventPartnership } from "@/types";

const partnership = (): PartnerEventPartnership => ({
  eventId: "evt-001",
  deliverables: [
    {
      id: "d1",
      key: "stallSize",
      label: "Stall",
      included: true,
      option: "6 (3x2)",
    },
  ],
  seminarSlotCount: 0,
  stallAllocations: [{ identifier: "OLD", identifierKey: "old", sortOrder: 0 }],
});

describe("stall number draft registry", () => {
  it("flushes in-progress text on save without blur", () => {
    resetStallNumberDraftRegistryForTests();
    registerStallNumberDraftGetter("evt-001", () => "NEW-1, NEW-2");
    const [merged] = applyAllStallNumberDrafts([partnership()]);
    expect(merged.stallAllocations?.map((row) => row.identifier)).toEqual([
      "NEW-1",
      "NEW-2",
    ]);
  });

  it("clears allocations when draft text is empty", () => {
    resetStallNumberDraftRegistryForTests();
    registerStallNumberDraftGetter("evt-001", () => "   ");
    const [merged] = applyAllStallNumberDrafts([partnership()]);
    expect(merged.stallAllocations).toBeUndefined();
  });

  it("applyStallCommaInputToPartnership matches registry flush", () => {
    const merged = applyStallCommaInputToPartnership(partnership(), "KP-G1");
    expect(merged.stallAllocations?.[0].identifier).toBe("KP-G1");
  });
});