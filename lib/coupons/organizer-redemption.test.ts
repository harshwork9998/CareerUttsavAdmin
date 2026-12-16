import { describe, expect, it } from "vitest";

import { isOrganizerDesignation, planSlotRedemption } from "@/lib/coupons/organizer-redemption";

describe("organizer designation", () => {
  it("matches only the exact organizer title", () => {
    expect(isOrganizerDesignation(" Organizer ")).toBe(true);
    expect(isOrganizerDesignation("ORGANIZER")).toBe(true);
    expect(isOrganizerDesignation("Assistant Organizer")).toBe(false);
    expect(isOrganizerDesignation("Event Organizer")).toBe(false);
    expect(isOrganizerDesignation("Interns / Volunteers")).toBe(false);
    expect(isOrganizerDesignation("Volunteer")).toBe(false);
  });
});

describe("repeat redemption plan", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");
  const row = {
    servingSlot: "LUNCH",
    redeemedAt: new Date(now.getTime() - 5_000),
    idempotencyKey: "scan-1",
    unlimitedRepeat: true,
  };

  it("replays the same scan id after the cooldown", () => {
    const plan = planSlotRedemption({
      organizer: true,
      slot: "LUNCH",
      now: new Date(now.getTime() + 60_000),
      idempotencyKey: "scan-1",
      rows: [row],
      legacyBlocksNewRefreshment: false,
    });
    expect(plan.kind).toBe("replay");
  });

  it("blocks a new scan id inside the cooldown", () => {
    const plan = planSlotRedemption({
      organizer: true,
      slot: "LUNCH",
      now,
      idempotencyKey: "scan-2",
      rows: [row],
      legacyBlocksNewRefreshment: false,
    });
    expect(plan.kind).toBe("cooldown");
  });

  it("treats previous organizer servings as the regular limit after demotion", () => {
    const plan = planSlotRedemption({
      organizer: false,
      slot: "LUNCH",
      now: new Date(now.getTime() + 60_000),
      idempotencyKey: "scan-2",
      rows: [row],
      legacyBlocksNewRefreshment: false,
    });
    expect(plan.kind).toBe("already");
  });
});
