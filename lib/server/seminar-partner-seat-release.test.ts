import { describe, expect, it } from "vitest";

import { releasePartnerBlockSeat } from "@/lib/server/seminar-partner-seat-release";
import type { Partner } from "@/types";

function partner(partial: Partial<Partner> & Pick<Partner, "id" | "name">): Partner {
  return {
    city: "Bengaluru",
    state: "Karnataka",
    stage: "Confirmed",
    eventIds: ["evt-1"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    seminarSlotAssignments: [
      { eventId: "evt-1", seminarId: "sem-1", slots: 2, confirmedAt: null },
    ],
    portalSeminarSpeakers: [
      {
        eventId: "evt-1",
        seminarId: "sem-1",
        speakers: [
          { id: "sp-0", name: "A", designation: "Dean", contact: "9876543210" },
          { id: "sp-1", name: "B", designation: "Prof", contact: "9876543211" },
        ],
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    ...partial,
  } as Partner;
}

describe("releasePartnerBlockSeat", () => {
  it("removes the targeted speaker slot and decrements assignment slots", () => {
    const next = releasePartnerBlockSeat(
      partner({ id: "p1", name: "Jain University" }),
      "evt-1",
      "sem-1",
      0
    );
    expect(next.seminarSlotAssignments?.[0]?.slots).toBe(1);
    expect(next.portalSeminarSpeakers?.[0]?.speakers.map((s) => s.name)).toEqual([
      "B",
    ]);
  });

  it("drops the portal row when the last speaker is removed", () => {
    const one = partner({
      id: "p2",
      name: "Manipal University",
      seminarSlotAssignments: [
        { eventId: "evt-1", seminarId: "sem-1", slots: 1, confirmedAt: null },
      ],
      portalSeminarSpeakers: [
        {
          eventId: "evt-1",
          seminarId: "sem-1",
          speakers: [{ id: "sp-0", name: "Only", designation: "Dean", contact: "9876543210" }],
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    const next = releasePartnerBlockSeat(one, "evt-1", "sem-1", 0);
    expect(next.seminarSlotAssignments ?? []).toEqual([]);
    expect(next.portalSeminarSpeakers ?? []).toEqual([]);
  });
});