-- Food coupon zones: recipient allocation, operator assignment, redemption snapshot.

CREATE TYPE "FoodZone" AS ENUM ('ZONE_1', 'ZONE_2');

ALTER TABLE "admin_users" ADD COLUMN "foodOperatorZone" "FoodZone";

ALTER TABLE "coupon_recipients" ADD COLUMN "foodZone" "FoodZone";

ALTER TABLE "coupon_redemptions" ADD COLUMN "redeemedAtOperatorZone" "FoodZone";

-- Backfill recipient zones from sourceKind (fail migration on unexpected kinds).
UPDATE "coupon_recipients"
SET "foodZone" = 'ZONE_1'::"FoodZone"
WHERE "sourceKind" = 'representative'
  AND "foodZone" IS NULL;

UPDATE "coupon_recipients"
SET "foodZone" = 'ZONE_2'::"FoodZone"
WHERE "sourceKind" = 'employee'
  AND "foodZone" IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "coupon_recipients" WHERE "foodZone" IS NULL) THEN
    RAISE EXCEPTION 'coupon_recipients backfill incomplete: unknown sourceKind without foodZone';
  END IF;
END $$;

ALTER TABLE "coupon_recipients" ALTER COLUMN "foodZone" SET NOT NULL;

-- Historical redemptions: redeemedAtOperatorZone stays NULL (unknown pre-zone era).