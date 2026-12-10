-- Refreshment two-serving slots per IST day; lunch unchanged (one LUNCH slot per day).
-- redeemedAt is TIMESTAMP(3) WITHOUT TIME ZONE; application stores UTC wall times (Prisma DateTime).
-- IST local hour: (redeemedAt AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'
-- Historical snacks in 13:00–14:59 IST → REFRESHMENT_HISTORICAL_AMBIGUOUS (operator review).

CREATE TYPE "CouponRedemptionServingSlot" AS ENUM (
  'LUNCH',
  'REFRESHMENT_MORNING',
  'REFRESHMENT_AFTERNOON',
  'REFRESHMENT_DAILY_LEGACY',
  'REFRESHMENT_HISTORICAL_AMBIGUOUS'
);

ALTER TABLE "coupon_redemptions"
  ADD COLUMN "servingSlot" "CouponRedemptionServingSlot";

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'LUNCH'
FROM "coupons" c
WHERE c.id = cr."couponId" AND c."mealType" = 'LUNCH';

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'REFRESHMENT_MORNING'
FROM "coupons" c
WHERE c.id = cr."couponId"
  AND c."mealType" = 'SNACKS'
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 13;

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'REFRESHMENT_AFTERNOON'
FROM "coupons" c
WHERE c.id = cr."couponId"
  AND c."mealType" = 'SNACKS'
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 15;

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'REFRESHMENT_HISTORICAL_AMBIGUOUS'
FROM "coupons" c
WHERE c.id = cr."couponId"
  AND c."mealType" = 'SNACKS'
  AND cr."servingSlot" IS NULL
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 13
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 15;

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'REFRESHMENT_DAILY_LEGACY'
FROM "coupons" c
WHERE c.id = cr."couponId"
  AND c."mealType" = 'SNACKS'
  AND cr."servingSlot" IS NULL;

ALTER TABLE "coupon_redemptions"
  ALTER COLUMN "servingSlot" SET NOT NULL;

DROP INDEX IF EXISTS "coupon_redemptions_couponId_redeemedOn_key";

CREATE UNIQUE INDEX "coupon_redemptions_couponId_redeemedOn_servingSlot_key"
  ON "coupon_redemptions"("couponId", "redeemedOn", "servingSlot");