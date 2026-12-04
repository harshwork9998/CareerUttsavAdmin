import { describe, expect, it } from "vitest";

import {
  buildPartnerSeatBlocks,
  seatDisplayMetaForSeminar,
} from "@/lib/seminar-partner-seats";
import type { Partner } from "@/types";

describe("stage pending label source", () => {
  it("marks partner reserved seats pending confirmation when assignment has no confirmedAt", () => {
    const partners = [
      {
        id: "partner-bms",
        name: "BMS Group of Institutions",
        seminarSlotAssignments: [
          {
            eventId: "evt-001",
            seminarId: "sem-a",
            slots: 1,
            confirmedAt: null,
          },
        ],
        portalSeminarSpeakers: [
          {
            eventId: "evt-001",
            seminarId: "sem-a",
            speakers: [
              {
                name: "Dr. Patel",
                designation: "Dean",
                contact: "9876501234",
                introduction: "Complete bio",
                linkedinProfile: "https://www.linkedin.com/in/dr-patel",
              },
            ],
            updatedAt: "2026-11-01T00:00:00.000Z",
          },
        ],
      } as Partner,
    ];

    const blocks = buildPartnerSeatBlocks(partners, "evt-001", "sem-a", 4);
    const meta = seatDisplayMetaForSeminar(
      [
        {
          id: "partner-seat-partner-bms-0",
          name: "Dr. Patel",
          organization: "BMS Group of Institutions",
          designation: "Dean",
          contact: "9876501234",
          seatIndex: 0,
          status: "Invited",
          partnerId: "partner-bms",
        },
      ],
      blocks
    );

    expect(meta[0]?.confirmation).toBe("Pending Confirmation");
    expect(meta[0]?.awaitingSpeaker).toBe(false);
  });
});