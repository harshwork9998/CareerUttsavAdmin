import fs from "node:fs";
import path from "node:path";

import jsQR from "jsqr";
import sharp from "sharp";

import { renderFoodCouponPng } from "@/lib/server/coupons/coupon-image";

const sampleDir = path.join(process.cwd(), "public", "coupons", "samples");

async function decodeQr(pngBuffer: Buffer): Promise<string | null> {
  const { data, info } = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const result = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  return result?.data ?? null;
}

async function main() {
  fs.mkdirSync(sampleDir, { recursive: true });

  const cases = [
    {
      file: "sample-lunch-normal.png",
      input: {
        meal: "LUNCH" as const,
        recipientName: "Asha Rao",
        designation: "Dean",
        institution: "River College",
        token: "sampleLunchTokenabcdefghijklmnopqrst",
      },
    },
    {
      file: "sample-lunch-long.png",
      input: {
        meal: "LUNCH" as const,
        recipientName: "Professor Rajeshwaran Subramaniam Chidambaram",
        designation: "Associate Director, International Partnerships",
        institution: "Bengaluru Institute of Technology and Advanced Sciences",
        token: "sampleLunchLongTokenabcdefghijklmnop",
      },
    },
    {
      file: "sample-refreshment-normal.png",
      input: {
        meal: "SNACKS" as const,
        recipientName: "Chirag Mehta",
        designation: "Counsellor",
        institution: "North Valley PU College",
        token: "sampleRefreshTokenabcdefghijklmnopqrst",
      },
    },
    {
      file: "sample-refreshment-long.png",
      input: {
        meal: "SNACKS" as const,
        recipientName: "Dr. Lakshminarayanan Venkatasubramanian",
        designation: "Head of Career Guidance and Alumni Relations",
        institution: "National Institute of Science Education and Research Karnataka",
        token: "sampleRefreshLongTokenabcdefghijklmn",
      },
    },
  ];

  for (const { file, input } of cases) {
    const png = await renderFoodCouponPng(input);
    const outPath = path.join(sampleDir, file);
    fs.writeFileSync(outPath, png);
    const decoded = await decodeQr(png);
    const expected = `cu-food-coupon:${input.token}`;
    if (decoded !== expected) {
      throw new Error(`QR decode mismatch for ${file}: got ${decoded}`);
    }
    console.log(outPath);
    console.log(`  qr ok: ${decoded}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});