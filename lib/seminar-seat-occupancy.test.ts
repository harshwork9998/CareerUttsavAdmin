import { describe, expect, it } from "vitest";

import {
  computeSeminarSeatOccupancy,
  isPanelistSeatOccupied,
  panelistSeatDotOccupancy,
} from "@/lib/seminar-seat-occupancy";
import type { Partner, SeminarSessionRoster } from "@/types";

const partner: Partner = {
  id: "partner-1",
  name: "Jain University",
  city: "Bengaluru",
  state: "Karnataka",
  primaryContact: { name: "", designation: "", phone: "", email: "" },
  secondaryContact: { name: "", designation: "", phone: "", email: "" },
  relationshipOwner: {
    organization: "",
    managerName: "",
    managerPhone: "",
    managerEmail: "",
  },
  stage: "Confirmed",
  stageRemarks: [],
  seminarSlotAssignments: [
    {
      eventId: "evt-1",
      seminarId: "sem-1",
      slots: 1,
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  eventIds: ["evt-1"],
};

describe("seminar seat occupancy", () => {
  it("counts partner reservation without speaker name", () => {
    const occ = computeSeminarSeatOccupancy({
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 4,
      roster: null,
      partners: [partner],
    });
    expect(occ.occupied).toBe(1);
    expect(occ.occupancyLabel).toBe("1/4 occupied");
    expect(occ.institutions).toEqual(["Jain University"]);
  });

  it("counts manual admin speaker and partner reservation without double counting one seat", () => {
    const roster: SeminarSessionRoster = {
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: null,
      panelists: [
        {
          id: "manual-1",
          name: "Sripal Jain",
          organization: "Career Uttsav",
          designation: "Host",
          contact: "9876543210",
          status: "Confirmed",
          seatIndex: 1,
        },
      ],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const occ = computeSeminarSeatOccupancy({
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 4,
      roster,
      partners: [partner],
    });
    expect(occ.occupied).toBe(2);
    expect(occ.institutions).toContain("Career Uttsav");
    expect(occ.institutions).toContain("Jain University");
  });

  it("treats partner-linked seat as occupied", () => {
    expect(
      isPanelistSeatOccupied({
        seatIndex: 0,
        blocks: [
          {
            seatIndex: 0,
            partner,
            speakerSlotIndex: 0,
            confirmed: true,
          },
        ],
        speaker: { name: "", organization: "Jain University", partnerId: "p1" },
      })
    ).toBe(true);
  });

  it("builds sidebar dot flags aligned with unified occupancy", () => {
    const dots = panelistSeatDotOccupancy({
      roster: null,
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 4,
      partners: [partner],
    });
    expect(dots).toEqual({
      capacity: 4,
      filled: 1,
      occupied: [true, false, false, false],
    });
  });
});