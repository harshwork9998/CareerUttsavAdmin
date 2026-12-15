import { describe, expect, it } from "vitest";

import { defaultFoodZoneForSourceKind, wrongZoneMessage } from "@/lib/coupons/food-zone";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  WHATSAPP_ZONE_LUNCH_TEMPLATES,
  WHATSAPP_ZONE_REFRESHMENT_TEMPLATES,
} from "@/lib/coupons/whatsapp-zone-templates";
import { couponTemplateMessageForDispatch } from "@/lib/coupons/template";
import {
  assertBaseMatchesApproved,
  layoutForMealAndZone,
  listApprovedArtworkVariants,
} from "@/lib/server/coupons/coupon-artwork-layout";
import { readFileSync } from "node:fs";
import { redeemFoodCoupon, type FoodRedemptionStore } from "@/lib/server/coupons/redeem";
import { parseRecipientZoneTargets } from "@/lib/server/coupons/recipient-food-zone";

describe("food coupon zone regression", () => {
  it("backfill defaults by source kind", () => {
    expect(defaultFoodZoneForSourceKind("representative")).toBe("ZONE_1");
    expect(defaultFoodZoneForSourceKind("employee")).toBe("ZONE_2");
    expect(defaultFoodZoneForSourceKind("vendor")).toBeNull();
  });

  it("maps four WhatsApp marketing templates", () => {
    expect(WHATSAPP_ZONE_LUNCH_TEMPLATES.ZONE_1).toBe("cu_zone1_lunch");
    expect(WHATSAPP_ZONE_LUNCH_TEMPLATES.ZONE_2).toBe("cu_zone2_lunch");
    expect(WHATSAPP_ZONE_REFRESHMENT_TEMPLATES.ZONE_1).toBe("cu_zone1_refreshments");
    expect(WHATSAPP_ZONE_REFRESHMENT_TEMPLATES.ZONE_2).toBe("cu_zone2_refreshments");
    const lunch = couponTemplateMessageForDispatch({
      to: "919999999999",
      couponType: "lunch",
      zone: "ZONE_2",
      mediaId: "media-1",
    });
    expect(lunch.templateName).toBe("cu_zone2_lunch");
  });

  it("validates four approved artwork bases against layout checksums", () => {
    for (const variant of listApprovedArtworkVariants()) {
      const base = readFileSync(variant.path);
      expect(() =>
        assertBaseMatchesApproved({ meal: variant.meal, zone: variant.zone, base })
      ).not.toThrow();
      const layout = layoutForMealAndZone(variant.meal, variant.zone);
      expect(layout.canvasWidth).toBe(1254);
    }
  });

  it("rejects wrong-zone redemption without consuming allowance", async () => {
    const token = "zone-mismatch-token-abcdefghijklmnopqrst";
    let inserts = 0;
    const store: FoodRedemptionStore = {
      async findByToken() {
        return {
          id: "c1",
          mealType: "LUNCH",
          recipientName: "Test",
          designation: null,
          institution: "Inst",
          recipientZone: "ZONE_2",
        };
      },
      async insertRedemption() {
        inserts += 1;
        return { ok: true };
      },
      async listRedemptionsForDate() {
        return [];
      },
    };
    const result = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(token), operatorId: "op" },
      store,
      "ZONE_1"
    );
    expect(result.outcome).toBe("wrong_zone");
    if (result.outcome === "wrong_zone") {
      expect(result.recipientZone).toBe("ZONE_2");
      expect(result.message).toBe(wrongZoneMessage("ZONE_2"));
    }
    expect(inserts).toBe(0);
  });

  it("parses recipient zone assignment payloads for pre-issuance stubs", () => {
    const parsed = parseRecipientZoneTargets({
      recipients: [
        {
          phone: "9876543210",
          foodZone: "ZONE_1",
          name: "Rep",
          institution: "College",
          sourceKind: "representative",
        },
      ],
    });
    expect(Array.isArray(parsed)).toBe(true);
    if (Array.isArray(parsed)) {
      expect(parsed[0]?.foodZone).toBe("ZONE_1");
    }
  });
});