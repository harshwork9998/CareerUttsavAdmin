import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "prisma/migrations/20261210180000_coupon_refreshment_serving_slots/migration.sql"
  ),
  "utf8"
);

describe("coupon refreshment serving migration", () => {
  it("adds servingSlot and replaces the daily unique index", () => {
    expect(MIGRATION).toContain("CouponRedemptionServingSlot");
    expect(MIGRATION).toContain("REFRESHMENT_HISTORICAL_AMBIGUOUS");
    expect(MIGRATION).toContain("coupon_redemptions_couponId_redeemedOn_servingSlot_key");
    expect(MIGRATION).toContain('DROP INDEX IF EXISTS "coupon_redemptions_couponId_redeemedOn_key"');
    expect(MIGRATION).not.toContain("DROP TABLE");
    expect(MIGRATION).toContain("(cr.\"redeemedAt\" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'");
  });
});