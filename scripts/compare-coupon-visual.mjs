/**
 * Compare regenerated samples to approved reference PNGs (pixel diff stats).
 */
import fs from "node:fs";
import path from "node:path";

import sharp from "sharp";

const refDir = process.env.COUPON_REFERENCE_DIR ?? "D:/Work/CouponReferenceAssets";
const sampleDir = path.join(process.cwd(), "public", "coupons", "samples");

const pairs = [
  ["sample-lunch-normal.png", "sample-lunch-normal.png"],
  ["sample-lunch-long.png", "sample-lunch-long.png"],
  ["sample-refreshment-normal.png", "sample-refreshment-normal.png"],
  ["sample-refreshment-long.png", "sample-refreshment-long.png"],
];

async function diffStats(aPath, bPath) {
  const a = await sharp(aPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(bPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
    return { error: `size mismatch ${a.info.width}x${a.info.height} vs ${b.info.width}x${b.info.height}` };
  }
  let diff = 0;
  for (let i = 0; i < a.data.length; i++) {
    if (a.data[i] !== b.data[i]) diff++;
  }
  const channels = a.info.channels ?? 4;
  const pixels = a.data.length / channels;
  return { diffBytes: diff, pixels, pct: ((diff / a.data.length) * 100).toFixed(4) };
}

for (const [gen, ref] of pairs) {
  const g = path.join(sampleDir, gen);
  const r = path.join(refDir, ref);
  if (!fs.existsSync(r)) {
    console.log(ref, "MISSING");
    continue;
  }
  console.log(gen, await diffStats(g, r));
}