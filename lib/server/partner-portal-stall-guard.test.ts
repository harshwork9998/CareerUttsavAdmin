import { describe, expect, it } from "vitest";

import { parsePartnerPortalPatch } from "@/lib/server/partner-portal-patch";

describe("partner portal patch guard", () => {
  it("rejects stall allocation fields from partner PATCH", () => {
    const parsed = parsePartnerPortalPatch({
      eventPartnerships: [
        {
          eventId: "evt-001",
          stallAllocations: [{ identifier: "HACK", identifierKey: "hack" }],
        },
      ],
    });
    expect(parsed.ok).toBe(false);
  });

  it("still allows fascia and document submissions", () => {
    const parsed = parsePartnerPortalPatch({
      portalFasciaName: "My Fascia",
    });
    expect(parsed.ok).toBe(true);
  });
});