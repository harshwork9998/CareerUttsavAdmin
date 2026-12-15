import { describe, expect, it } from "vitest";

import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { universityCardsFromPartners } from "@/lib/coupons/representatives";

describe("university coupon cards", () => {
  const partners = [
    {
      id: "partner-current",
      name: "River College",
      portalRepresentatives: [
        {
          eventId: CURRENT_EVENT_ID,
          count: 2,
          updatedAt: "2026-11-01T00:00:00.000Z",
          representatives: [
            { name: "Asha Rao", designation: "Dean", phone: "+91 98765 43210", email: "asha@river.edu" },
            { name: "Bala", designation: "Rep", phone: "09876543210" },
          ],
        },
        {
          eventId: "evt-other",
          count: 1,
          updatedAt: "2026-11-01T00:00:00.000Z",
          representatives: [{ name: "Other", phone: "9123456789" }],
        },
      ],
    },
    {
      id: "partner-second",
      name: "Hill University",
      portalRepresentatives: [
        {
          eventId: CURRENT_EVENT_ID,
          count: 1,
          updatedAt: "2026-11-02T00:00:00.000Z",
          representatives: [{ name: "Chitra", designation: "Director", phone: "919876543210" }],
        },
      ],
    },
  ];

  it("lists only the current event and keeps one card per university", () => {
    const { cards, otherEventRepresentativeCount } = universityCardsFromPartners(partners, new Map());
    expect(otherEventRepresentativeCount).toBe(1);
    expect(cards.map((card) => card.institution)).toEqual(["River College", "Hill University"]);
    expect(cards[0]?.representatives.map((row) => row.mobileLast10)).toEqual([
      "9876543210",
      "9876543210",
    ]);
    expect(cards[0]?.representatives[0]?.extraFields).toEqual([
      { label: "email", value: "asha@river.edu" },
    ]);
    expect(cards[0]?.representatives[0]?.sharedRecordCount).toBe(3);
    expect(cards[1]?.representatives[0]?.sharedRecordCount).toBe(3);
    const withEmployee = universityCardsFromPartners(partners, new Map(), CURRENT_EVENT_ID, [
      { mobileLast10: "9876543210" },
    ]);
    expect(withEmployee.cards[1]?.representatives[0]?.sharedRecordCount).toBe(4);
    expect(cards.every((card) => card.eventId === CURRENT_EVENT_ID)).toBe(true);
  });

  it("shows an existing coupon without treating a matching snapshot as a second identity", () => {
    const issued = new Map([
      [
        "9876543210",
        {
          recipientName: "Asha Rao",
          designation: "Dean",
          institution: "River College",
          lunchStatus: "NOT_SENT" as const,
          snacksStatus: "NOT_SENT" as const,
          lunchDispatch: null,
          snacksDispatch: null,
          lunchRedeemedToday: false,
          snacksRedeemedToday: false,
          refreshmentMorningRedeemedToday: false,
          refreshmentAfternoonRedeemedToday: false,
          redemptions: [],
        },
      ],
    ]);
    const { cards } = universityCardsFromPartners(partners, issued);
    const [first, second] = cards[0]?.representatives ?? [];
    const otherUniversity = cards[1]?.representatives[0];
    expect(first?.issuance?.recipientName).toBe("Asha Rao");
    expect(first?.snapshotDiffers).toBe(false);
    expect(second?.snapshotDiffers).toBe(true);
    expect(otherUniversity?.snapshotDiffers).toBe(true);
    expect(otherUniversity?.issuance?.lunchStatus).toBe("NOT_SENT");
    expect(otherUniversity?.issuance?.snacksStatus).toBe("NOT_SENT");
  });

  it("keeps the same mobiles when representative order changes", () => {
    const reversed = partners.map((partner) => {
      if (partner.id !== "partner-current") return partner;
      const submissions = partner.portalRepresentatives.map((submission) => {
        if (submission.eventId !== CURRENT_EVENT_ID) return submission;
        return { ...submission, representatives: [...submission.representatives].reverse() };
      });
      return { ...partner, portalRepresentatives: submissions };
    });
    const original = universityCardsFromPartners(partners, new Map());
    const reordered = universityCardsFromPartners(reversed, new Map());
    expect(reordered.cards[0]?.representatives.map((row) => row.mobileLast10).sort()).toEqual(
      original.cards[0]?.representatives.map((row) => row.mobileLast10).sort()
    );
  });
});
