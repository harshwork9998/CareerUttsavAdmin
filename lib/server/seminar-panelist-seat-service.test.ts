import { describe, expect, it } from "vitest";

import { SPEAKER_INSTITUTION_INELIGIBLE } from "@/lib/server/seminar-speaker-claim";
import {
  planModeratorSave,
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

  it("keeps, replaces, and clears a partner speaker photograph without changing the allocation", () => {
    const stored = {
      photoUrl: "",
      photoStorageProvider: "supabase" as const,
      photoStorageBucket: "portal",
      photoStoragePath: "partners/partner-1/speaker_photo/spk-photo/old.png",
    };
    const partnerCtx: SeminarSessionTxContext = {
      panelistSlots: 2,
      existingRoster: {
        eventId: "evt-1",
        seminarId: "sem-1",
        moderator: null,
        panelists: [
          {
            id: "spk-photo",
            name: "Ada",
            designation: "Dean",
            organization: "Partner One",
            contact: "9886010001",
            partnerId: "partner-1",
            seatIndex: 0,
            status: "Invited",
            ...stored,
          },
        ],
        topicBrief: "",
        notes: "",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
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
            { eventId: "evt-1", seminarId: "sem-1", slots: 1, confirmedAt: "2026-06-02T00:00:00.000Z" },
          ],
          portalSeminarSpeakers: [
            {
              eventId: "evt-1",
              seminarId: "sem-1",
              updatedAt: "2026-06-01T00:00:00.000Z",
              speakers: [{ id: "spk-photo", name: "Ada", ...stored }],
            },
          ],
          createdAt: "2026-06-01T00:00:00.000Z",
          updatedAt: "2026-06-01T00:00:00.000Z",
        },
      ],
    };
    const speaker = {
      id: "spk-photo",
      name: "Ada",
      designation: "Dean",
      organization: "Partner One",
      contact: "9886010001",
      partnerId: "partner-1",
      seatIndex: 0,
      status: "Invited" as const,
    };
    const kept = planPanelistSeatSave(partnerCtx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker,
    });
    expect(
      kept.partnerDrafts?.get("partner-1")?.portalSeminarSpeakers?.[0]?.speakers[0]
        ?.photoStoragePath
    ).toBe(stored.photoStoragePath);
    expect(
      kept.partnerDrafts?.get("partner-1")?.seminarSlotAssignments?.[0]?.confirmedAt
    ).toBe("2026-06-02T00:00:00.000Z");

    const replaced = planPanelistSeatSave(partnerCtx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker: {
        ...speaker,
        ...stored,
        photoUrl: "",
        photoStoragePath: "seminar-speakers/evt-1/sem-1/spk-photo/new.png",
      },
    });
    expect(
      replaced.partnerDrafts?.get("partner-1")?.portalSeminarSpeakers?.[0]?.speakers[0]
    ).toMatchObject({
      photoUrl: undefined,
      photoStoragePath: "seminar-speakers/evt-1/sem-1/spk-photo/new.png",
    });
    expect(replaced.nextRoster.panelists[0]?.photoStoragePath).toContain("seminar-speakers/");

    const cleared = planPanelistSeatSave(partnerCtx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker: {
        ...speaker,
        photoUrl: "",
        photoStorageBucket: "",
        photoStoragePath: "",
      },
    });
    expect(
      cleared.partnerDrafts?.get("partner-1")?.portalSeminarSpeakers?.[0]?.speakers[0]
        ?.photoStoragePath
    ).toBeUndefined();
    expect(
      cleared.partnerDrafts?.get("partner-1")?.portalSeminarSpeakers?.[0]?.speakers[0]?.photoUrl
    ).toBeUndefined();
    expect(cleared.nextRoster.panelists[0]?.name).toBe("Ada");
    expect(cleared.nextRoster.panelists[0]?.partnerId).toBe("partner-1");
  });

  it("saves an existing panelist when the institution has no remaining allocation", () => {
    const speakerId = "partner-seat-partner-1-0";
    const confirmedAt = "2026-06-02T00:00:00.000Z";
    const partnerCtx: SeminarSessionTxContext = {
      panelistSlots: 2,
      existingRoster: {
        eventId: "evt-1",
        seminarId: "sem-1",
        moderator: null,
        panelists: [
          {
            id: speakerId,
            name: "Dr. Rajashree Patil",
            designation: "Head of Department",
            organization: "ICFAI University",
            contact: "9886010001",
            partnerId: "partner-1",
            seatIndex: 0,
            status: "Invited",
          },
        ],
        topicBrief: "",
        notes: "",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      partners: [
        {
          id: "partner-1",
          name: "ICFAI University",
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
            { eventId: "evt-1", seminarId: "sem-1", slots: 1, confirmedAt },
          ],
          createdAt: "2026-06-01T00:00:00.000Z",
          updatedAt: "2026-06-01T00:00:00.000Z",
        },
        {
          id: "partner-2",
          name: "Full University",
          city: "Bengaluru",
          state: "Karnataka",
          primaryContact: {
            name: "Ada",
            designation: "Dean",
            phone: "9886010005",
            email: "full@example.com",
          },
          secondaryContact: {
            name: "Bo",
            designation: "Lead",
            phone: "9886010006",
            email: "full2@example.com",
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
            { eventId: "evt-1", seminarId: "sem-other", slots: 1 },
          ],
          createdAt: "2026-06-01T00:00:00.000Z",
          updatedAt: "2026-06-01T00:00:00.000Z",
        },
      ],
    };
    const saved = planPanelistSeatSave(partnerCtx, {
      eventId: "evt-1",
      seminarId: "sem-1",
      seatIndex: 0,
      speaker: {
        id: speakerId,
        name: "Dr. Rajashree Patil",
        designation: "Head of Department",
        organization: "ICFAI University",
        contact: "9886010001",
        partnerId: "partner-1",
        seatIndex: 0,
        status: "Confirmed",
        photoUrl: "",
        photoStorageProvider: "supabase",
        photoStorageBucket: "portal",
        photoStoragePath: `seminar-speakers/evt-1/sem-1/${speakerId}/photo.png`,
      },
    });
    expect(saved.nextRoster.panelists[0]).toMatchObject({
      id: speakerId,
      seatIndex: 0,
      partnerId: "partner-1",
      status: "Confirmed",
      photoStoragePath: `seminar-speakers/evt-1/sem-1/${speakerId}/photo.png`,
    });
    expect(saved.partnerDrafts?.get("partner-1")?.seminarSlotAssignments).toEqual([
      { eventId: "evt-1", seminarId: "sem-1", slots: 1, confirmedAt },
    ]);
    expect(() =>
      planPanelistSeatSave(partnerCtx, {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 0,
        speaker: {
          id: "partner-seat-replaced",
          name: "Someone Else",
          designation: "Dean",
          organization: "ICFAI University",
          contact: "9886010099",
          partnerId: "partner-1",
          seatIndex: 0,
          status: "Invited",
        },
      })
    ).toThrow(SEMINAR_SEAT_CONFLICT);
    expect(() =>
      planPanelistSeatSave(partnerCtx, {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 1,
        speaker: {
          id: "spk-new",
          name: "New Panelist",
          designation: "Dean",
          organization: "Full University",
          contact: "9886010088",
          partnerId: "partner-2",
          seatIndex: 1,
          status: "Invited",
        },
      })
    ).toThrow(SPEAKER_INSTITUTION_INELIGIBLE);
  });
});

describe("planModeratorSave", () => {
  const panelist: SeminarSpeaker = {
    id: "spk-panel",
    name: "Panelist",
    designation: "Dean",
    organization: "ICFAI University",
    contact: "9886010001",
    partnerId: "partner-1",
    seatIndex: 0,
    status: "Confirmed",
  };
  const moderator: SeminarSpeaker = {
    id: "mod-1",
    name: "Ananya Rao",
    designation: "Host",
    organization: "Independent Studio",
    contact: "9886012222",
    status: "Invited",
  };
  const existing = {
    eventId: "evt-1",
    seminarId: "sem-1",
    moderator,
    panelists: [panelist],
    topicBrief: "Keep this brief",
    notes: "Keep these notes",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  it("creates a moderator without a partner, photograph, or optional fields", () => {
    const planned = planModeratorSave({
      existingRoster: { ...existing, moderator: null },
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: {
        ...moderator,
        linkedinProfile: "",
        introduction: "",
        photoUrl: "",
      },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.nextRoster.moderator).toMatchObject({
      id: "mod-1",
      name: "Ananya Rao",
      organization: "Independent Studio",
      designation: "Host",
      contact: "9886012222",
    });
    expect(planned.nextRoster.moderator?.partnerId).toBeUndefined();
    expect(planned.nextRoster.moderator?.photoStoragePath).toBeUndefined();
    expect(planned.nextRoster.panelists).toEqual([panelist]);
    expect(planned.nextRoster.topicBrief).toBe("Keep this brief");
  });

  it("edits an existing moderator and keeps that identity when a photograph is saved", () => {
    const planned = planModeratorSave({
      existingRoster: existing,
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: {
        ...moderator,
        status: "Confirmed",
        photoStorageBucket: "career-uttsav",
        photoStoragePath: "seminar-speakers/evt-1/sem-1/mod-1/photo.png",
      },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.nextRoster.moderator?.id).toBe("mod-1");
    expect(planned.nextRoster.moderator?.status).toBe("Confirmed");
    expect(planned.nextRoster.moderator?.photoStoragePath).toBe(
      "seminar-speakers/evt-1/sem-1/mod-1/photo.png"
    );
    expect(planned.nextRoster.panelists[0]?.partnerId).toBe("partner-1");
  });

  it("rejects a moderator that is missing a mandatory field", () => {
    const planned = planModeratorSave({
      existingRoster: null,
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: { ...moderator, organization: "  " },
    });
    expect(planned).toEqual({
      ok: false,
      status: 400,
      error: "Institution is required.",
    });
  });

  it("removes the moderator without changing panelists", () => {
    const planned = planModeratorSave({
      existingRoster: existing,
      eventId: "evt-1",
      seminarId: "sem-1",
      moderator: null,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.nextRoster.moderator).toBeNull();
    expect(planned.nextRoster.panelists).toEqual([panelist]);
  });
});