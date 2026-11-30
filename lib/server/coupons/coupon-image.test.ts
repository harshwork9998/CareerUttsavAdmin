import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import QRCode from "qrcode";
import sharp from "sharp";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  COUPON_IMAGE_HEIGHT,
  COUPON_IMAGE_WIDTH,
  COUPON_QR_SIZE,
  COUPON_QR_X,
  COUPON_QR_Y,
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

async function qrMatrixMatches(png: Buffer, payload: string): Promise<void> {
  const created = QRCode.create(payload, { errorCorrectionLevel: "H" });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const modules = created.modules.size;
  const margin = 4;
  const grid = modules + margin * 2;
  const scale = info.width / grid;
  for (let y = 0; y < modules; y += 1) {
    for (let x = 0; x < modules; x += 1) {
      const px = Math.min(info.width - 1, Math.floor((x + margin + 0.5) * scale));
      const py = Math.min(info.height - 1, Math.floor((y + margin + 0.5) * scale));
      const offset = (py * info.width + px) * info.channels;
      const dark = data[offset] < 128;
      expect(dark).toBe(Boolean(created.modules.get(y, x)));
    }
  }
}

describe("food coupon images", () => {
  it("renders a deterministic QR that decodes to the coupon token", async () => {
    const payload = foodCouponQrPayload(TOKEN);
    const first = await renderFoodCouponQrPng(TOKEN);
    const second = await renderFoodCouponQrPng(TOKEN);
    expect(first.equals(second)).toBe(true);
    await qrMatrixMatches(first, payload);
    const wrong = QRCode.create(foodCouponQrPayload(`${TOKEN}x`), { errorCorrectionLevel: "H" });
    expect(wrong.modules.data.some((bit, index) => bit !== QRCode.create(payload, { errorCorrectionLevel: "H" }).modules.data[index])).toBe(true);
  });

  it("places that QR on separate lunch and snacks cards", async () => {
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
      token: `${TOKEN}sn`,
    });
    const lunchMeta = await sharp(lunch).metadata();
    expect(lunchMeta.width).toBe(COUPON_IMAGE_WIDTH);
    expect(lunchMeta.height).toBe(COUPON_IMAGE_HEIGHT);
    expect(lunch.equals(snacks)).toBe(false);
    const crop = await sharp(lunch)
      .extract({ left: COUPON_QR_X, top: COUPON_QR_Y, width: COUPON_QR_SIZE, height: COUPON_QR_SIZE })
      .png()
      .toBuffer();
    const qr = await renderFoodCouponQrPng(TOKEN);
    const cropRaw = await sharp(crop).raw().toBuffer();
    const qrRaw = await sharp(qr).resize(COUPON_QR_SIZE, COUPON_QR_SIZE, { fit: "fill" }).raw().toBuffer();
    expect(cropRaw.equals(qrRaw)).toBe(true);
    await qrMatrixMatches(qr, foodCouponQrPayload(TOKEN));
  });

  it("decodes lunch and snacks card PNGs with jsQR, not the qrcode encoder", async () => {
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
  });
});
