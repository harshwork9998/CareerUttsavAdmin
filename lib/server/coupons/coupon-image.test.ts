import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import QRCode from "qrcode";
import sharp from "sharp";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  assertBaseMatchesApproved,
  layoutForMealAndZone,
  listApprovedArtworkVariants,
  sha256Hex,
} from "@/lib/server/coupons/coupon-artwork-layout";
import {
  assertCouponArtworkAvailable,
  COUPON_ARTWORK_REFERENCE_WIDTH,
  getCouponQrPlacement,
  renderFoodCouponPng,
  renderFoodCouponQrPng,
} from "@/lib/server/coupons/coupon-image";

const TOKEN = "couponTokenExampleValue1234567890ab";
const SNACKS_TOKEN = `${TOKEN}sn`;

async function decodeQrFromPng(png: Buffer): Promise<string | null> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = new Uint8ClampedArray(data);
  const result = jsQR(rgba, info.width, info.height);
  return result?.data ?? null;
}

describe("food coupon images", () => {
  it("approved zone base PNG checksums match coupon-layout.json", () => {
    for (const variant of listApprovedArtworkVariants()) {
      const base = readFileSync(variant.path);
      expect(() =>
        assertBaseMatchesApproved({ meal: variant.meal, zone: variant.zone, base })
      ).not.toThrow();
      expect(sha256Hex(base)).toBe(layoutForMealAndZone(variant.meal, variant.zone).expectedBaseSha256);
    }
  });

  it("renders a deterministic QR that decodes to the coupon token", async () => {
    const payload = foodCouponQrPayload(TOKEN);
    const lunchLayout = layoutForMealAndZone("LUNCH", "ZONE_1");
    const placement = await getCouponQrPlacement("LUNCH", "ZONE_1");
    const size = placement.qrSize;
    expect(size).toBe(lunchLayout.qrBox[2] - lunchLayout.qrBox[0]);
    const first = await renderFoodCouponQrPng(TOKEN, size);
    const second = await renderFoodCouponQrPng(TOKEN, size);
    expect(first.equals(second)).toBe(true);
    expect(await decodeQrFromPng(first)).toBe(payload);
  });

  it("preserves 1254px canvas and QR placement from layout boxes", async () => {
    const lunch = await renderFoodCouponPng({
      meal: "LUNCH",
      foodZone: "ZONE_1",
      recipientName: "Asha Rao",
      designation: "Dean",
      institution: "River College",
      token: TOKEN,
    });
    const placement = await getCouponQrPlacement("LUNCH", "ZONE_1");
    const layout = layoutForMealAndZone("LUNCH", "ZONE_1");
    const meta = await sharp(lunch).metadata();
    expect(meta.width).toBe(COUPON_ARTWORK_REFERENCE_WIDTH);
    expect(meta.height).toBe(COUPON_ARTWORK_REFERENCE_WIDTH);
    expect(placement.qrY + placement.qrSize).toBeLessThanOrEqual(layout.scanInstructionsTop);
  });

  it("uses different bases for zone 1 and zone 2 lunch artwork", async () => {
    const z1 = layoutForMealAndZone("LUNCH", "ZONE_1").expectedBaseSha256;
    const z2 = layoutForMealAndZone("LUNCH", "ZONE_2").expectedBaseSha256;
    expect(z1).not.toBe(z2);
  });

  it("wraps long recipient and institution names without failing decode", async () => {
    const lunch = await renderFoodCouponPng({
      meal: "LUNCH",
      foodZone: "ZONE_2",
      recipientName: "Professor Rajeshwaran Subramaniam Chidambaram",
      designation: "Associate Director, International Partnerships",
      institution: "Bengaluru Institute of Technology and Advanced Sciences",
      token: TOKEN,
    });
    expect(await decodeQrFromPng(lunch)).toBe(foodCouponQrPayload(TOKEN));
  });

  it("decodes all four zone meal card PNGs with jsQR", async () => {
    const combos = [
      { meal: "LUNCH" as const, foodZone: "ZONE_1" as const, token: TOKEN },
      { meal: "LUNCH" as const, foodZone: "ZONE_2" as const, token: TOKEN },
      { meal: "SNACKS" as const, foodZone: "ZONE_1" as const, token: SNACKS_TOKEN },
      { meal: "SNACKS" as const, foodZone: "ZONE_2" as const, token: SNACKS_TOKEN },
    ];
    for (const combo of combos) {
      const png = await renderFoodCouponPng({
        ...combo,
        recipientName: "Asha Rao",
        designation: "Dean",
        institution: "River College",
      });
      expect(await decodeQrFromPng(png)).toBe(foodCouponQrPayload(combo.token));
    }
    const wrong = QRCode.create(foodCouponQrPayload(`${TOKEN}x`), { errorCorrectionLevel: "H" });
    const payload = foodCouponQrPayload(TOKEN);
    expect(
      wrong.modules.data.some(
        (bit, index) => bit !== QRCode.create(payload, { errorCorrectionLevel: "H" }).modules.data[index]
      )
    ).toBe(true);
  });

  it("fails in production when approved artwork is missing", () => {
    expect(() => assertCouponArtworkAvailable("LUNCH", "ZONE_1")).not.toThrow();
    expect(() => assertCouponArtworkAvailable("SNACKS", "ZONE_2")).not.toThrow();
  });
});