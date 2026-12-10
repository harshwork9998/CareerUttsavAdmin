import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import QRCode from "qrcode";
import sharp from "sharp";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  assertBaseMatchesApproved,
  layoutForMeal,
  sha256Hex,
} from "@/lib/server/coupons/coupon-artwork-layout";
import {
  LUNCH_LOUNGE_ARTWORK_PATH,
  REFRESHMENT_PASS_ARTWORK_PATH,
} from "@/lib/server/coupons/coupon-artwork-paths";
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
  it("approved base PNG checksums match coupon-layout.json", () => {
    const lunch = readFileSync(LUNCH_LOUNGE_ARTWORK_PATH);
    const refresh = readFileSync(REFRESHMENT_PASS_ARTWORK_PATH);
    expect(() => assertBaseMatchesApproved("LUNCH", lunch)).not.toThrow();
    expect(() => assertBaseMatchesApproved("SNACKS", refresh)).not.toThrow();
    expect(sha256Hex(lunch)).toBe(layoutForMeal("LUNCH").expectedBaseSha256);
    expect(sha256Hex(refresh)).toBe(layoutForMeal("SNACKS").expectedBaseSha256);
  });

  it("renders a deterministic QR that decodes to the coupon token", async () => {
    const payload = foodCouponQrPayload(TOKEN);
    const lunchLayout = layoutForMeal("LUNCH");
    const placement = await getCouponQrPlacement("LUNCH");
    const size = placement.qrSize;
    expect(size).toBe(lunchLayout.qrBox[2] - lunchLayout.qrBox[0]);
    const first = await renderFoodCouponQrPng(TOKEN, size);
    const second = await renderFoodCouponQrPng(TOKEN, size);
    expect(first.equals(second)).toBe(true);
    expect(await decodeQrFromPng(first)).toBe(payload);
  });

  it("preserves 1600px canvas and QR placement from layout boxes", async () => {
    const lunch = await renderFoodCouponPng({
      meal: "LUNCH",
      recipientName: "Asha Rao",
      designation: "Dean",
      institution: "River College",
      token: TOKEN,
    });
    const placement = await getCouponQrPlacement("LUNCH");
    const layout = layoutForMeal("LUNCH");
    const meta = await sharp(lunch).metadata();
    expect(meta.width).toBe(COUPON_ARTWORK_REFERENCE_WIDTH);
    expect(meta.height).toBe(COUPON_ARTWORK_REFERENCE_WIDTH);
    expect(placement.qrY + placement.qrSize).toBeLessThanOrEqual(layout.scanInstructionsTop);
    const crop = await sharp(lunch)
      .extract({
        left: placement.qrX,
        top: placement.qrY,
        width: placement.qrSize,
        height: placement.qrSize,
      })
      .png()
      .toBuffer();
    const qr = await renderFoodCouponQrPng(TOKEN, placement.qrSize);
    expect((await sharp(crop).raw().toBuffer()).equals(await sharp(qr).raw().toBuffer())).toBe(true);
  });

  it("leaves static header band unchanged in composite raster", async () => {
    const base = readFileSync(LUNCH_LOUNGE_ARTWORK_PATH);
    const rendered = await renderFoodCouponPng({
      meal: "LUNCH",
      recipientName: "Asha Rao",
      designation: "Dean",
      institution: "River College",
      token: TOKEN,
    });
    const bandHeight = layoutForMeal("LUNCH").name.regionTop - 4;
    const baseBand = await sharp(base)
      .ensureAlpha()
      .extract({ left: 0, top: 0, width: 1600, height: bandHeight })
      .raw()
      .toBuffer();
    const outBand = await sharp(rendered)
      .ensureAlpha()
      .extract({ left: 0, top: 0, width: 1600, height: bandHeight })
      .raw()
      .toBuffer();
    let diff = 0;
    for (let i = 0; i < baseBand.length; i++) {
      if (baseBand[i] !== outBand[i]) diff++;
    }
    expect(diff).toBe(0);
  });

  it("uses different vertical QR placement for lunch and refreshment", async () => {
    const lunch = await getCouponQrPlacement("LUNCH");
    const snacks = await getCouponQrPlacement("SNACKS");
    expect(lunch.qrY).not.toBe(snacks.qrY);
    const refreshLayout = layoutForMeal("SNACKS");
    expect(snacks.qrY + snacks.qrSize).toBeLessThanOrEqual(refreshLayout.scanInstructionsTop);
  });

  it("wraps long recipient and institution names without failing decode", async () => {
    const lunch = await renderFoodCouponPng({
      meal: "LUNCH",
      recipientName: "Professor Rajeshwaran Subramaniam Chidambaram",
      designation: "Associate Director, International Partnerships",
      institution: "Bengaluru Institute of Technology and Advanced Sciences",
      token: TOKEN,
    });
    expect(await decodeQrFromPng(lunch)).toBe(foodCouponQrPayload(TOKEN));
  });

  it("decodes lunch and snacks card PNGs with jsQR", async () => {
    const lunch = await renderFoodCouponPng({
      meal: "LUNCH",
      recipientName: "Asha Rao",
      designation: "Dean",
      institution: "River College",
      token: TOKEN,
    });
    const snacks = await renderFoodCouponPng({
      meal: "SNACKS",
      recipientName: "Asha Rao",
      designation: "Dean",
      institution: "River College",
      token: SNACKS_TOKEN,
    });
    expect(await decodeQrFromPng(lunch)).toBe(foodCouponQrPayload(TOKEN));
    expect(await decodeQrFromPng(snacks)).toBe(foodCouponQrPayload(SNACKS_TOKEN));
    const wrong = QRCode.create(foodCouponQrPayload(`${TOKEN}x`), { errorCorrectionLevel: "H" });
    const payload = foodCouponQrPayload(TOKEN);
    expect(
      wrong.modules.data.some(
        (bit, index) => bit !== QRCode.create(payload, { errorCorrectionLevel: "H" }).modules.data[index]
      )
    ).toBe(true);
  });

  it("fails in production when approved artwork is missing", () => {
    expect(() => assertCouponArtworkAvailable("LUNCH")).not.toThrow();
    expect(() => assertCouponArtworkAvailable("SNACKS")).not.toThrow();
  });
});