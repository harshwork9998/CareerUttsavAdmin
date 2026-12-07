import { describe, expect, it } from "vitest";

import { CURRENT_EVENT_ID } from "@/lib/current-events";
import {
  allEventsHaveTier,
  operationalEventIdsForPartnershipChapter,
} from "@/lib/partner-event-config";
import type { Event, PartnerEventPartnership } from "@/types";

const bengaluru2026 = {
  id: CURRENT_EVENT_ID,
  title: "Career Uttsav Bengaluru 2026",
  city: "Bangalore",
} as Event;

const legacyProbe = {
  id: "evt-batch1-legacy-probe",
  title: "Batch1 legacy probe",
  city: "City",
} as Event;

function partnership(
  eventId: string,
  tier?: PartnerEventPartnership["sponsorshipTier"]
): PartnerEventPartnership {
  return {
    eventId,
    sponsorshipTier: tier,
    deliverables: [],
    seminarSlotCount: 0,
  };
}

describe("operationalEventIdsForPartnershipChapter", () => {
  it("scopes Chapter 4 to Bengaluru 2026 when evt-001 is in the catalog", () => {
    const selected = [legacyProbe.id, CURRENT_EVENT_ID];
    expect(
      operationalEventIdsForPartnershipChapter(
        [bengaluru2026, legacyProbe],
        selected
      )
    ).toEqual([CURRENT_EVENT_ID]);
  });

  it("accepts tier on evt-001 while legacy probe id lacks tier on partner row", () => {
    const partnerships = [
      partnership(legacyProbe.id),
      partnership(CURRENT_EVENT_ID, "Presenting Partner"),
    ];
    const operationalIds = operationalEventIdsForPartnershipChapter(
      [bengaluru2026, legacyProbe],
      [legacyProbe.id, CURRENT_EVENT_ID]
    );
    expect(allEventsHaveTier(partnerships, operationalIds)).toBe(true);
    expect(
      allEventsHaveTier(partnerships, [legacyProbe.id, CURRENT_EVENT_ID])
    ).toBe(false);
  });
});