-- Reclassify servingSlot using UTC-stored redeemedAt → IST local time.
-- Safe on databases that never had the earlier migration, and corrects disposable backfill.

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
  AND cr."servingSlot" IS DISTINCT FROM 'LUNCH'
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 13
  AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 15;

UPDATE "coupon_redemptions" cr
SET "servingSlot" = 'REFRESHMENT_DAILY_LEGACY'
FROM "coupons" c
WHERE c.id = cr."couponId"
  AND c."mealType" = 'SNACKS'
  AND cr."servingSlot" IS NULL;