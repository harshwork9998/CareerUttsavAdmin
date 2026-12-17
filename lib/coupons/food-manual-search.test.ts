import { describe, expect, it } from "vitest";

import { COUPON_REDEMPTION_SERVING_SLOT } from "@/lib/coupons/redemption-serving";
import {
  buildFoodSearchResults,
  foodManualNextRecipient,
  foodSearchQueryAccepted,
  rankFoodSearchCandidates,
  type FoodSearchCandidate,
  type FoodSearchCoupon,
} from "@/lib/coupons/food-manual-search";

const morning = new Date("2026-12-19T06:59:59.000Z");
const blocked = new Date("2026-12-19T07:00:00.000Z");
const afternoon = new Date("2026-12-19T09:30:00.000Z");

function candidate(partial: Partial<FoodSearchCandidate> & Pick<FoodSearchCandidate, "name" | "mobileLast10">): FoodSearchCandidate {
  return {
    designation: "Dean",
    institution: "River College",
    source: "employee",
    groupName: null,
    mobileNumber: partial.mobileLast10,
    ...partial,
  };
}

function issued(meal: "LUNCH" | "SNACKS", redemptions: FoodSearchCoupon["redemptions"] = []): FoodSearchCoupon {
  return { mealType: meal, revoked: false, redemptions };
}

describe("food manual search ranking", () => {
  const people = [
    candidate({ name: "Ananya Rao", mobileLast10: "9876543210", source: "employee", groupName: "Hosts" }),
    candidate({ name: "Ananya Rao", mobileLast10: "9123456780", source: "representative", institution: "North University" }),
    candidate({ name: "Bala", mobileLast10: "9988776655", groupName: null }),
  ];

  it("accepts names and bounded mobile fragments, and rejects short numeric queries", () => {
    expect(foodSearchQueryAccepted("An")).toBe(true);
    expect(foodSearchQueryAccepted("+91 98765 43210")).toBe(true);
    expect(foodSearchQueryAccepted("9876")).toBe(true);
    expect(foodSearchQueryAccepted("987")).toBe(false);
    expect(foodSearchQueryAccepted("A")).toBe(false);
  });

  it("ranks an exact mobile above a name and keeps a stable order", () => {
    const ranked = rankFoodSearchCandidates("Ananya", people);
    expect(ranked.map((row) => row.mobileLast10)).toEqual(["9123456780", "9876543210"]);
    const byMobile = rankFoodSearchCandidates("9876543210", people);
    expect(byMobile[0]?.mobileLast10).toBe("9876543210");
    expect(byMobile[0]?.name).toBe("Ananya Rao");
  });

  it("keeps only the operator zone, including a reassigned employee and an unissued representative", () => {
    const results = buildFoodSearchResults({
      query: "Ananya",
      operatorZone: "ZONE_1",
      now: morning,
      candidates: people,
      recipientZoneByMobile: new Map([["9876543210", "ZONE_1"]]),
      couponsByMobile: new Map([["9876543210", [issued("LUNCH"), issued("SNACKS")]]]),
    });
    expect(results.map((row) => row.mobileLast10).sort()).toEqual(["9123456780", "9876543210"]);
    expect(results.find((row) => row.mobileLast10 === "9123456780")?.lunch.label).toBe("Not issued");
    expect(JSON.stringify(results)).not.toMatch(/token|qrPayload|storage/i);
    const zone2 = buildFoodSearchResults({
      query: "Ananya",
      operatorZone: "ZONE_2",
      now: morning,
      candidates: people,
      recipientZoneByMobile: new Map([["9876543210", "ZONE_1"]]),
      couponsByMobile: new Map(),
    });
    expect(zone2).toEqual([]);
  });

  it("describes lunch, refreshment windows, revocation, organizer cooldown and legacy blocks", () => {
    const base = {
      query: "Ananya",
      operatorZone: "ZONE_2" as const,
      candidates: [candidate({ name: "Ananya Rao", mobileLast10: "9876543210", designation: "Teacher" })],
      recipientZoneByMobile: new Map([["9876543210", "ZONE_2" as const]]),
    };
    const open = buildFoodSearchResults({
      ...base,
      now: morning,
      couponsByMobile: new Map([["9876543210", [issued("LUNCH"), issued("SNACKS")]]]),
    })[0];
    expect(open?.lunch).toMatchObject({ issued: true, eligible: true, label: "Eligible" });
    expect(open?.refreshments.label).toBe("Eligible");

    const atCutoff = buildFoodSearchResults({
      ...base,
      now: blocked,
      couponsByMobile: new Map([["9876543210", [issued("SNACKS")]]]),
    })[0];
    expect(atCutoff?.refreshments.label).toBe("Not served now");

    const later = buildFoodSearchResults({
      ...base,
      now: afternoon,
      couponsByMobile: new Map([
        [
          "9876543210",
          [
            issued("LUNCH", [
              {
                servingSlot: "LUNCH",
                redeemedAt: morning.toISOString(),
                redeemedOn: "2026-12-19",
              },
            ]),
            issued("SNACKS", [
              {
                servingSlot: COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING,
                redeemedAt: morning.toISOString(),
                redeemedOn: "2026-12-19",
              },
            ]),
          ],
        ],
      ]),
    })[0];
    expect(later?.lunch.label).toBe("Already redeemed");
    expect(later?.refreshments.label).toBe("Eligible");

    const organizer = buildFoodSearchResults({
      ...base,
      now: new Date(morning.getTime() + 10_000),
      candidates: [candidate({ name: "Ananya Rao", mobileLast10: "9876543210", designation: "Organizer" })],
      couponsByMobile: new Map([
        [
          "9876543210",
          [
            issued("LUNCH", [
              { servingSlot: "LUNCH", redeemedAt: morning.toISOString(), redeemedOn: "2026-12-19" },
            ]),
          ],
        ],
      ]),
    })[0];
    expect(organizer?.lunch.label).toBe("Wait 20 seconds");

    const legacy = buildFoodSearchResults({
      ...base,
      now: afternoon,
      couponsByMobile: new Map([
        [
          "9876543210",
          [
            issued("SNACKS", [
              {
                servingSlot: COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS,
                redeemedAt: morning.toISOString(),
                redeemedOn: "2026-12-19",
              },
            ]),
          ],
        ],
      ]),
    })[0];
    expect(legacy?.refreshments.label).toBe("Already redeemed");

    const revoked = buildFoodSearchResults({
      ...base,
      now: morning,
      couponsByMobile: new Map([["9876543210", [{ mealType: "LUNCH", revoked: true, redemptions: [] }]]]),
    })[0];
    expect(revoked?.lunch).toMatchObject({ revoked: true, eligible: false, label: "Revoked" });
  });

  it("clears manual search state for the next recipient", () => {
    const next = foodManualNextRecipient();
    expect(next).toMatchObject({
      query: "",
      results: [],
      selectedMobile: null,
      pendingMeal: null,
      result: null,
      focusSearch: true,
      mode: "search",
    });
  });
});
