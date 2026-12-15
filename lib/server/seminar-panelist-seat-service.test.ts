import { describe, expect, it } from "vitest";

import {
  planPanelistSeatSave,
  SEMINAR_SEAT_CONFLICT,
} from "@/lib/server/seminar-panelist-seat-service";
import { SeminarSessionWriteConflict } from "@/lib/server/seminar-session-transaction";
import type { SeminarSessionTxContext } from "@/lib/server/seminar-session-transaction";
import type { SeminarSpeaker } from "@/types";

describe("planPanelistSeatSave (in-transaction)", () => {
  const ctx: SeminarSessionTxContext = {
    panelistSlots: 1,
    existingRoster: {
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: null,
      panelists: [
        {
          id: "spk-existing",
          name: "Ada",
          designation: "Dean",
          organization: "Org A",
          contact: "9886010001",
          seatIndex: 0,
          status: "Invited",
        },
      ],
      topicBrief: "",
      notes: "",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    partners: [],
  };

  const baseSpeaker: SeminarSpeaker = {
    id: "spk-new",
    name: "Bo",
    designation: "Lead",
    organization: "Org B",
    contact: "9886010002",
    seatIndex: 0,
    status: "Invited",
  };

  it("rejects a concurrent claim on an occupied seat", () => {
    expect(() =>
      planPanelistSeatSave(ctx, {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 0,
        speaker: baseSpeaker,
      })
    ).toThrow(SeminarSessionWriteConflict);
    try {
      planPanelistSeatSave(ctx, {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 0,
        speaker: baseSpeaker,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(SeminarSessionWriteConflict);
      expect((error as SeminarSessionWriteConflict).status).toBe(409);
      expect((error as SeminarSessionWriteConflict).message).toBe(
        SEMINAR_SEAT_CONFLICT
      );
    }
  });

  it("allows assigning a speaker on a partner-reserved seat with no persisted panelist", () => {
    const partnerCtx: SeminarSessionTxContext = {
      panelistSlots: 2,
      existingRoster: null,
      partners: [
        {
          id: "partner-1",
          name: "Partner One",
          city: "Bengaluru",
          state: "Karnataka",
          primaryContact: {
            name: "Ada",
            designation: "Dean",
            phone: "9886010003",
            email: "ada@example.com",
          },
          secondaryContact: {
            name: "Bo",
            designation: "Lead",
            phone: "9886010004",
            email: "bo@example.com",
          },
          eventIds: ["evt-1"],
          relationshipOwner: {
            organization: "K2",
            managerName: "Riya",
            managerPhone: "9886020001",
            managerEmail: "riya@example.com",
          },
          stage: "Confirmed",
          stageRemarks: [],
          eventPartnerships: [{ eventId: "evt-1", deliverables: [], seminarSlotCount: 1 }],
          seminarSlotAssignments: [
            { eventId: "evt-1", seminarId: "sem-1", slots: 1 },
          ],
          createdAt: "2026-06-01T00:00:00.000Z",
          updatedAt: "2026-06-01T00:00:00.000Z",
        },
      ],
    };
    const roster = planPanelistSeatSave(partnerCtx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker: {
        ...baseSpeaker,
        id: "spk-partner-fill",
        organization: "Partner One",
      },
    }).nextRoster;
    expect(roster.panelists[0]?.id).toBe("spk-partner-fill");
    expect(roster.panelists[0]?.partnerId).toBe("partner-1");
    expect(partnerCtx.partners[0]?.seminarSlotAssignments?.[0]?.slots).toBe(1);
  });

  it("allows editing the same speaker on the same seat", () => {
    const roster = planPanelistSeatSave(ctx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker: {
        ...baseSpeaker,
        id: "spk-existing",
        name: "Ada Updated",
      },
    }).nextRoster;
    expect(roster.panelists[0]?.name).toBe("Ada Updated");
    expect(roster.panelists[0]?.id).toBe("spk-existing");
  });
});