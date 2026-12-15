import fs from "node:fs";
import path from "node:path";

import jsQR from "jsqr";
import sharp from "sharp";

import type { FoodZone } from "@/lib/coupons/food-zone";
import { renderFoodCouponPng } from "@/lib/server/coupons/coupon-image";

const sampleDir = path.join(process.cwd(), "public", "coupons", "samples");

async function decodeQr(pngBuffer: Buffer): Promise<string | null> {
  const { data, info } = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const result = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  return result?.data ?? null;
}

async function main() {
  fs.mkdirSync(sampleDir, { recursive: true });

  const zoneCases: Array<{
    file: string;
    meal: "LUNCH" | "SNACKS";
    zone: FoodZone;
    token: string;
    long?: boolean;
  }> = [
    { file: "sample-zone1-lunch.png", meal: "LUNCH", zone: "ZONE_1", token: "sampleZ1LunchTokenabcdefghijklmnop" },
    { file: "sample-zone2-lunch.png", meal: "LUNCH", zone: "ZONE_2", token: "sampleZ2LunchTokenabcdefghijklmnop" },
    {
      file: "sample-zone1-refreshment.png",
      meal: "SNACKS",
      zone: "ZONE_1",
      token: "sampleZ1RefreshTokenabcdefghijklm",
    },
    {
      file: "sample-zone2-refreshment.png",
      meal: "SNACKS",
      zone: "ZONE_2",
      token: "sampleZ2RefreshTokenabcdefghijklm",
    },
    {
      file: "sample-zone2-lunch-long-name-stress.png",
      meal: "LUNCH",
      zone: "ZONE_2",
      token: "sampleLongNameStressTokenabcdefghij",
      long: true,
    },
  ];

  for (const row of zoneCases) {
    const input = {
      meal: row.meal,
      foodZone: row.zone,
      recipientName: row.long
        ? "Professor Rajeshwaran Subramaniam Chidambaram"
        : "Asha Rao",
      designation: row.long
        ? "Associate Director, International Partnerships"
        : "Dean",
      institution: row.long
        ? "Bengaluru Institute of Technology and Advanced Sciences"
        : "River College",
      token: row.token,
    };
    const png = await renderFoodCouponPng(input);
    const outPath = path.join(sampleDir, row.file);
    fs.writeFileSync(outPath, png);
    const decoded = await decodeQr(png);
    const expected = `cu-food-coupon:${row.token}`;
    if (decoded !== expected) {
      throw new Error(`QR decode mismatch for ${row.file}: got ${decoded}`);
    }
    console.log(outPath);
    console.log(`  qr ok: ${decoded}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});