import { describe, expect, it } from "vitest";

import {
  buildPartnerSeatBlocks,
  mergeRosterWithPartnerSeats,
  panelistSeatsFromRoster,
} from "@/lib/seminar-partner-seats";
import type { Partner } from "@/types";

const eventId = "evt-001";
const seminarId = "sem-a";

function partnerWithPortalSpeaker(): Partner {
  return {
    id: "partner-bms",
    name: "BMS Group of Institutions",
    city: "Bangalore",
    state: "Karnataka",
    primaryContact: {
      name: "Contact",
      designation: "Dir",
      phone: "9876543210",
      email: "a@bms.edu",
    },
    secondaryContact: {
      name: "Sec",
      designation: "Dir",
      phone: "9876543211",
      email: "b@bms.edu",
    },
    eventIds: [eventId],
    relationshipOwner: {
      organization: "K2",
      managerName: "M",
      managerPhone: "9876543212",
      managerEmail: "m@k2.in",
    },
    stage: "Confirmed",
    stageRemarks: [],
    seminarSlotAssignments: [
      {
        eventId,
        seminarId,
        slots: 1,
        seminarTitle: "AI Careers",
      },
    ],
    portalSeminarSpeakers: [
      {
        eventId,
        seminarId,
        speakers: [
          {
            id: "sp-1",
            name: "Dr. Patel",
            designation: "Dean",
            contact: "9876501234",
            introduction: "Bio text",
            linkedinProfile: "https://www.linkedin.com/in/dr-patel",
          },
        ],
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  } as Partner;
}

describe("portal speaker linkedin mapping", () => {
  it("merges linkedin from portal submission into admin stage speaker", () => {
    const partners = [partnerWithPortalSpeaker()];
    const merged = mergeRosterWithPartnerSeats(
      null,
      eventId,
      seminarId,
      4,
      partners
    );
    const seats = panelistSeatsFromRoster(merged, 4);
    expect(seats[0]?.linkedinProfile).toBe(
      "https://www.linkedin.com/in/dr-patel"
    );
  });

  it("keeps persisted roster linkedin when portal submission has no linkedin", () => {
    const partners = [partnerWithPortalSpeaker()];
    partners[0].portalSeminarSpeakers![0].speakers[0] = {
      ...partners[0].portalSeminarSpeakers![0].speakers[0],
      linkedinProfile: undefined,
    };
    const merged = mergeRosterWithPartnerSeats(
      {
        eventId,
        seminarId,
        moderator: null,
        panelists: [
          {
            id: "partner-seat-partner-bms-0",
            name: "Dr. Patel",
            organization: "BMS Group of Institutions",
            designation: "Dean",
            contact: "9876501234",
            linkedinProfile: "https://www.linkedin.com/in/saved-on-roster",
            seatIndex: 0,
            status: "Invited",
            partnerId: "partner-bms",
          },
        ],
        topicBrief: "",
        notes: "",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      eventId,
      seminarId,
      4,
      partners
    );
    const blocks = buildPartnerSeatBlocks(partners, eventId, seminarId, 4);
    expect(blocks).toHaveLength(1);
    expect(merged.panelists[0]?.linkedinProfile).toBe(
      "https://www.linkedin.com/in/saved-on-roster"
    );
  });
});