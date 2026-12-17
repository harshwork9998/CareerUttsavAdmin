import { describe, expect, it } from "vitest";

import {
  listSpeakerInstitutionOptions,
  speakerInstitutionOptionLabel,
} from "@/lib/seminar-speaker-institutions";
import { SPEAKER_INSTITUTION_INELIGIBLE } from "@/lib/server/seminar-speaker-claim";
import { applySpeakerInstitutionChoice } from "@/lib/server/seminar-speaker-claim";
import { planPanelistSeatSave } from "@/lib/server/seminar-panelist-seat-service";
import type { Partner, SeminarSpeaker } from "@/types";

function partner(partial: Partial<Partner> & Pick<Partner, "id" | "name">): Partner {
  return {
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
    eventPartnerships: [
      { eventId: "evt-1", deliverables: [], seminarSlotCount: 1 },
    ],
    seminarSlotAssignments: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...partial,
  };
}

const speaker: SeminarSpeaker = {
  id: "spk-1",
  name: "Ada Lovelace",
  designation: "Dean",
  organization: "",
  contact: "9886010001",
  status: "Invited",
};

describe("speaker institution options", () => {
  const eligible = partner({ id: "p-open", name: "Open University" });
  const full = partner({
    id: "p-full",
    name: "Full University",
    seminarSlotAssignments: [
      { eventId: "evt-1", seminarId: "sem-other", slots: 1 },
    ],
  });
  const holding = partner({
    id: "p-here",
    name: "Already Here",
    eventPartnerships: [
      { eventId: "evt-1", deliverables: [], seminarSlotCount: 2 },
    ],
    seminarSlotAssignments: [{ eventId: "evt-1", seminarId: "sem-1", slots: 1 }],
  });
  const prospect = partner({
    id: "p-new",
    name: "Prospect College",
    stage: "New",
  });

  it("lists confirmed partners with remaining entitlement and seminar room", () => {
    const options = listSpeakerInstitutionOptions({
      partners: [eligible, full, holding, prospect],
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 2,
    });
    expect(options.map((row) => row.partnerId)).toEqual(["p-open"]);
    expect(options[0]?.remaining).toBe(1);
  });

  it("keeps the current institution when its allocation is used up", () => {
    const current = partner({
      id: "p-full",
      name: "Full University",
      seminarSlotAssignments: [{ eventId: "evt-1", seminarId: "sem-1", slots: 1 }],
    });
    const options = listSpeakerInstitutionOptions({
      partners: [eligible, current],
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 1,
      currentPartnerId: "p-full",
    });
    expect(options.map((row) => row.partnerId)).toEqual(["p-full"]);
    expect(options[0]?.remaining).toBe(0);
  });

  it("labels the current institution even when it has no remaining allocation", () => {
    const current = {
      partnerId: "p-icfai",
      name: "ICFAI University",
      remaining: 0,
    };
    expect(speakerInstitutionOptionLabel(current, "p-icfai")).toBe(
      "ICFAI University — Current assignment"
    );
    expect(
      speakerInstitutionOptionLabel(
        { partnerId: "p-open", name: "Open University", remaining: 2 },
        "p-icfai"
      )
    ).toBe("Open University · 2 left");
    const options = listSpeakerInstitutionOptions({
      partners: [
        partner({
          id: "p-icfai",
          name: "ICFAI University",
          seminarSlotAssignments: [
            { eventId: "evt-1", seminarId: "sem-1", slots: 1 },
          ],
        }),
        partner({
          id: "p-full",
          name: "Full University",
          seminarSlotAssignments: [
            { eventId: "evt-1", seminarId: "sem-other", slots: 1 },
          ],
        }),
      ],
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 4,
      currentPartnerId: "p-icfai",
    });
    expect(options.map((option) => option.partnerId)).toEqual(["p-icfai"]);
    expect(options[0]?.remaining).toBe(0);
  });

  it("shows each eligible institution with its remaining allocation", () => {
    const alpha = partner({
      id: "p-alpha",
      name: "Alpha Institute",
      eventPartnerships: [
        { eventId: "evt-1", deliverables: [], seminarSlotCount: 2 },
      ],
    });
    const beta = partner({
      id: "p-beta",
      name: "Beta College",
      eventPartnerships: [
        { eventId: "evt-1", deliverables: [], seminarSlotCount: 1 },
      ],
    });
    const options = listSpeakerInstitutionOptions({
      partners: [beta, alpha, prospect],
      eventId: "evt-1",
      seminarId: "sem-open",
      panelistSlots: 3,
    });
    expect(options).toEqual([
      { partnerId: "p-alpha", name: "Alpha Institute", remaining: 2 },
      { partnerId: "p-beta", name: "Beta College", remaining: 1 },
    ]);
  });
});

describe("speaker institution claims", () => {
  it("selects, saves, edits, and removes a partner with remaining entitlement", () => {
    const alpha = partner({
      id: "p-alpha",
      name: "Alpha Institute",
      eventPartnerships: [
        { eventId: "evt-1", deliverables: [], seminarSlotCount: 2 },
      ],
    });
    const before = listSpeakerInstitutionOptions({
      partners: [alpha],
      eventId: "evt-1",
      seminarId: "sem-open",
      panelistSlots: 2,
    });
    expect(before[0]?.remaining).toBe(2);

    const saved = planPanelistSeatSave(
      { panelistSlots: 2, existingRoster: null, partners: [alpha] },
      {
        eventId: "evt-1",
        seminarId: "sem-open",
        seatIndex: 0,
        speaker: { ...speaker, partnerId: "p-alpha" },
        now: "2026-07-01T00:00:00.000Z",
      }
    );
    const held = saved.partnerDrafts?.get("p-alpha");
    expect(saved.nextRoster.panelists[0]?.organization).toBe("Alpha Institute");
    expect(held?.seminarSlotAssignments).toEqual([
      expect.objectContaining({ seminarId: "sem-open", slots: 1 }),
    ]);
    expect(
      listSpeakerInstitutionOptions({
        partners: held ? [held] : [],
        eventId: "evt-1",
        seminarId: "sem-open",
        panelistSlots: 2,
        currentPartnerId: "p-alpha",
      })[0]?.remaining
    ).toBe(1);

    const edited = planPanelistSeatSave(
      {
        panelistSlots: 2,
        existingRoster: saved.nextRoster,
        partners: held ? [held] : [],
      },
      {
        eventId: "evt-1",
        seminarId: "sem-open",
        seatIndex: 0,
        speaker: {
          ...speaker,
          partnerId: "p-alpha",
          name: "Ada Edited",
        },
        now: "2026-07-02T00:00:00.000Z",
      }
    );
    expect(edited.nextRoster.panelists[0]?.name).toBe("Ada Edited");
    expect(edited.partnerDrafts?.get("p-alpha")?.seminarSlotAssignments).toHaveLength(1);
    expect(edited.partnerDrafts?.get("p-alpha")?.seminarSlotAssignments?.[0]?.slots).toBe(1);

    const removed = planPanelistSeatSave(
      {
        panelistSlots: 2,
        existingRoster: edited.nextRoster,
        partners: [edited.partnerDrafts!.get("p-alpha")!],
      },
      {
        eventId: "evt-1",
        seminarId: "sem-open",
        seatIndex: 0,
        speaker: { ...speaker, partnerId: "", organization: "Visiting faculty" },
        now: "2026-07-03T00:00:00.000Z",
      }
    );
    expect(removed.nextRoster.panelists[0]?.partnerId).toBeUndefined();
    expect(removed.partnerDrafts?.get("p-alpha")?.seminarSlotAssignments ?? []).toHaveLength(0);
    expect(
      listSpeakerInstitutionOptions({
        partners: [removed.partnerDrafts!.get("p-alpha")!],
        eventId: "evt-1",
        seminarId: "sem-open",
        panelistSlots: 2,
      })[0]?.remaining
    ).toBe(2);
  });

  it("consumes one allocation and does not consume another on edit", () => {
    const first = applySpeakerInstitutionChoice({
      partners: [partner({ id: "p-open", name: "Open University" })],
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 2,
      seatIndex: 0,
      requestedPartnerId: "p-open",
      previousPartnerId: "",
      organization: "",
      speaker,
      now: "2026-07-01T00:00:00.000Z",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.partnerDrafts?.get("p-open")?.seminarSlotAssignments).toEqual([
      expect.objectContaining({ seminarId: "sem-1", slots: 1 }),
    ]);

    const second = applySpeakerInstitutionChoice({
      partners: first.partners,
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 2,
      seatIndex: first.seatIndex,
      requestedPartnerId: "p-open",
      previousPartnerId: "p-open",
      organization: "Open University",
      speaker: { ...speaker, name: "Ada Updated" },
      now: "2026-07-02T00:00:00.000Z",
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.partnerDrafts?.get("p-open")?.seminarSlotAssignments).toHaveLength(1);
    expect(second.partnerDrafts?.get("p-open")?.seminarSlotAssignments?.[0]?.slots).toBe(1);
    expect(
      second.partnerDrafts?.get("p-open")?.portalSeminarSpeakers?.[0]?.speakers[0]?.name
    ).toBe("Ada Updated");
  });

  it("rejects a second partner when the seminar has no remaining seat", () => {
    const first = applySpeakerInstitutionChoice({
      partners: [
        partner({ id: "p-a", name: "Alpha" }),
        partner({ id: "p-b", name: "Beta" }),
      ],
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 1,
      seatIndex: 0,
      requestedPartnerId: "p-a",
      previousPartnerId: "",
      organization: "",
      speaker,
      now: "2026-07-01T00:00:00.000Z",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applySpeakerInstitutionChoice({
      partners: first.partners,
      eventId: "evt-1",
      seminarId: "sem-1",
      panelistSlots: 1,
      seatIndex: 0,
      requestedPartnerId: "p-b",
      previousPartnerId: "",
      organization: "",
      speaker: { ...speaker, id: "spk-2", name: "Grace Hopper" },
      now: "2026-07-01T00:00:01.000Z",
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toBe(SPEAKER_INSTITUTION_INELIGIBLE);
  });

  it("releases the previous allocation when the speaker is removed from that partner", () => {
    const linked = planPanelistSeatSave(
      {
        panelistSlots: 1,
        existingRoster: null,
        partners: [partner({ id: "p-open", name: "Open University" })],
      },
      {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 0,
        speaker: { ...speaker, partnerId: "p-open" },
        now: "2026-07-01T00:00:00.000Z",
      }
    );
    const held = linked.partnerDrafts?.get("p-open");
    expect(held?.seminarSlotAssignments).toHaveLength(1);

    const released = planPanelistSeatSave(
      {
        panelistSlots: 1,
        existingRoster: linked.nextRoster,
        partners: held ? [held] : [],
      },
      {
        eventId: "evt-1",
        seminarId: "sem-1",
        seatIndex: 0,
        speaker: {
          ...speaker,
          partnerId: "",
          organization: "Independent",
        },
        now: "2026-07-02T00:00:00.000Z",
      }
    );
    expect(released.nextRoster.panelists[0]?.partnerId).toBeUndefined();
    expect(released.nextRoster.panelists[0]?.organization).toBe("Independent");
    expect(
      released.partnerDrafts?.get("p-open")?.seminarSlotAssignments ?? []
    ).toHaveLength(0);
  });
});
