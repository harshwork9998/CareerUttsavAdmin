import path from "node:path";

/** Approved static artwork bases (no production recipient/QR baked in). */
export const LUNCH_LOUNGE_ARTWORK_PATH = path.join(
  process.cwd(),
  "public",
  "coupons",
  "lunch-lounge-base.png"
);

export const REFRESHMENT_PASS_ARTWORK_PATH = path.join(
  process.cwd(),
  "public",
  "coupons",
  "refreshment-pass-base.png"
);