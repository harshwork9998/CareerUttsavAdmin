import { describe, expect, it } from "vitest";

import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { universityCardsFromPartners } from "@/lib/coupons/representatives";
import type { CouponIssuanceView } from "@/lib/coupons/representatives";
import { toPartnerPortalPartnerDto } from "@/lib/server/partner-portal-dto";
import { applyPortalSubmissionMutation } from "@/lib/server/partner-portal-submission-write";
import { applySpeakerInstitutionChoice } from "@/lib/server/seminar-speaker-claim";
import type { Partner } from "@/types";

function partner(): Partner {
  return {
    id: "partner-001",
    name: "Disposable University",
    city: "Bengaluru",
    state: "Karnataka",
    stage: "Confirmed",
    eventIds: [CURRENT_EVENT_ID],
    portalAccessEnabled: true,
    eventPartnerships: [
      {
        eventId: CURRENT_EVENT_ID,
        deliverables: [],
        seminarSlotCount: 1,
        representativeSlotCount: 2,
      },
    ],
    seminarSlotAssignments: [],
    portalDocuments: [],
    portalFasciaName: "",
    portalWebsiteUrl: "",
    portalSmsContent: "",
    portalSeminarSpeakers: [],
    portalRepresentatives: [
      {
        eventId: CURRENT_EVENT_ID,
        count: 1,
        updatedAt: "2026-07-01T00:00:00.000Z",
        representatives: [
          {
            name: "Asha Rao",
            designation: "Leadership / Management",
            phone: "9886010001",
          },
        ],
      },
    ],
    primaryContact: {
      name: "Asha Rao",
      designation: "Dean",
      phone: "9886010001",
      email: "asha@example.edu",
    },
    secondaryContact: { name: "", designation: "", phone: "", email: "" },
    relationshipOwner: {
      organization: "K2",
      managerName: "",
      managerPhone: "",
      managerEmail: "",
    },
    stageRemarks: [],
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}

describe("partner portal can read admin-assisted records", () => {
  it("returns fascia, documents, representatives and the seminar selection", () => {
    const columns = {
      portalDocuments: partner().portalDocuments ?? [],
      portalFasciaName: "",
      portalWebsiteUrl: "",
      portalSmsContent: "",
      portalSeminarSpeakers: [],
      portalRepresentatives: partner().portalRepresentatives ?? [],
    };
    const fascia = applyPortalSubmissionMutation(columns, {
      op: "set_field",
      field: "portalFasciaName",
      value: "Disposable Fascia",
    });
    const website = applyPortalSubmissionMutation(fascia.columns, {
      op: "set_field",
      field: "portalWebsiteUrl",
      value: "https://example.edu",
    });
    const document = applyPortalSubmissionMutation(website.columns, {
      op: "upsert_document",
      document: {
        id: "logo-1",
        kind: "logo",
        label: "University logo",
        fileName: "mark.png",
        mimeType: "image/png",
        url: "",
        fileSizeBytes: 68,
        uploadedAt: "2026-07-02T00:00:00.000Z",
        storageProvider: "supabase",
        storageBucket: "partner-portal-assets",
        storagePath: "partners/partner-001/logo/mark.png",
      },
    });
    const linked = applySpeakerInstitutionChoice({
      partners: [{ ...partner(), ...document.columns }],
      eventId: CURRENT_EVENT_ID,
      seminarId: "sem-1",
      panelistSlots: 2,
      seatIndex: 0,
      requestedPartnerId: "partner-001",
      previousPartnerId: "",
      organization: "",
      speaker: {
        id: "spk-1",
        name: "Asha Rao",
        designation: "Dean",
        organization: "",
        contact: "9886010001",
        status: "Invited",
      },
      now: "2026-07-02T00:00:00.000Z",
    });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    const saved = linked.partnerDrafts?.get("partner-001");
    expect(saved).toBeTruthy();
    const dto = toPartnerPortalPartnerDto({ ...partner(), ...document.columns, ...saved });
    expect(dto.portalFasciaName).toBe("Disposable Fascia");
    expect(dto.portalWebsiteUrl).toBe("https://example.edu");
    expect(dto.portalDocuments?.[0]?.storagePath).toBe("partners/partner-001/logo/mark.png");
    expect(dto.portalRepresentatives?.[0]?.representatives[0]?.name).toBe("Asha Rao");
    expect(dto.seminarSlotAssignments).toEqual([
      expect.objectContaining({
        eventId: CURRENT_EVENT_ID,
        seminarId: "sem-1",
        slots: 1,
      }),
    ]);
    expect(dto.portalSeminarSpeakers?.[0]?.speakers[0]?.name).toBe("Asha Rao");
  });
});

describe("representative edits leave issued food coupons in place", () => {
  it("keeps the issued pair and redemption history when the submitted name changes", () => {
    const issued: CouponIssuanceView = {
      recipientName: "Asha Rao",
      designation: "Leadership / Management",
      institution: "Disposable University",
      lunchStatus: "DELIVERED",
      snacksStatus: "DELIVERED",
      lunchDispatch: "2026-07-01T00:00:00.000Z",
      snacksDispatch: "2026-07-01T00:00:00.000Z",
      lunchRedeemedToday: true,
      snacksRedeemedToday: false,
      refreshmentMorningRedeemedToday: false,
      refreshmentAfternoonRedeemedToday: false,
      redemptions: [
        {
          meal: "LUNCH",
          servingLabel: "Lunch",
          redemptionDate: "2026-07-02",
          redeemedAt: "2026-07-02T08:00:00.000Z",
          operatorName: "Gate",
          redemptionZone: "ZONE_1",
          redemptionZoneLabel: "Zone 1",
        },
      ],
    };
    const source = partner();
    const representatives = source.portalRepresentatives;
    expect(representatives).toBeDefined();
    if (!representatives) return;
    const before = universityCardsFromPartners(
      [{ id: source.id, name: source.name, portalRepresentatives: representatives }],
      new Map([["9886010001", issued]])
    );
    const edited = applyPortalSubmissionMutation(
      {
        portalDocuments: [],
        portalFasciaName: "",
        portalWebsiteUrl: "",
        portalSmsContent: "",
        portalSeminarSpeakers: [],
        portalRepresentatives: source.portalRepresentatives ?? [],
      },
      {
        op: "upsert_representatives",
        row: {
          eventId: CURRENT_EVENT_ID,
          count: 1,
          updatedAt: "2026-07-03T00:00:00.000Z",
          representatives: [
            {
              name: "Asha Edited",
              designation: "Leadership / Management",
              phone: "9886010001",
            },
          ],
        },
      }
    );
    const after = universityCardsFromPartners(
      [{ ...source, portalRepresentatives: edited.columns.portalRepresentatives }],
      new Map([["9886010001", issued]])
    );
    const beforeRow = before.cards[0]?.representatives[0];
    const afterRow = after.cards[0]?.representatives[0];
    expect(afterRow?.name).toBe("Asha Edited");
    expect(afterRow?.issuance).toBe(beforeRow?.issuance);
    expect(afterRow?.issuance?.redemptions).toEqual(issued.redemptions);
    expect(afterRow?.snapshotDiffers).toBe(true);
    expect(JSON.stringify(edited.columns.portalRepresentatives)).not.toContain("token");
  });
});
