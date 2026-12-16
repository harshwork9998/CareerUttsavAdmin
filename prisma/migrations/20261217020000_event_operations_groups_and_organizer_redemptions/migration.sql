-- Event-scoped employee groups, active mobile uniqueness, and Organizer repeat redemptions.
-- Existing rows keep unlimitedRepeat = false, so limited coupons stay one redemption per slot.

DO $$
DECLARE
  duplicate_count integer;
BEGIN
  SELECT COUNT(*) INTO duplicate_count
  FROM (
    SELECT 1
    FROM "coupon_employees"
    WHERE "deletedAt" IS NULL
    GROUP BY "eventId", "mobileLast10"
    HAVING COUNT(*) > 1
  ) conflicts;
  IF duplicate_count > 0 THEN
    RAISE EXCEPTION
      'Active coupon employee mobile duplicates exist (% conflicting mobile groups). Resolve them before applying coupon_employees_active_event_mobile_key. No employee rows were changed.',
      duplicate_count;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "coupon_employee_groups" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "coupon_employee_groups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "coupon_employee_groups_eventId_normalizedName_key"
  ON "coupon_employee_groups"("eventId", "normalizedName");
CREATE INDEX IF NOT EXISTS "coupon_employee_groups_eventId_idx"
  ON "coupon_employee_groups"("eventId");

ALTER TABLE "coupon_employees" ADD COLUMN IF NOT EXISTS "groupId" TEXT;

DO $$ BEGIN
  ALTER TABLE "coupon_employees"
    ADD CONSTRAINT "coupon_employees_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "coupon_employee_groups"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "coupon_employees_groupId_idx"
  ON "coupon_employees"("groupId");

-- Active employee mobiles are already unique per event via
-- coupon_employees_eventId_mobileLast10_active_key. The preflight above
-- stops deployment if that index cannot be trusted because duplicates exist.

ALTER TABLE "coupon_redemptions" ADD COLUMN IF NOT EXISTS "unlimitedRepeat" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "coupon_redemptions" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "coupon_redemptions_idempotencyKey_key"
  ON "coupon_redemptions"("idempotencyKey");

DROP INDEX IF EXISTS "coupon_redemptions_couponId_redeemedOn_servingSlot_key";

CREATE UNIQUE INDEX IF NOT EXISTS "coupon_redemptions_limited_slot_key"
  ON "coupon_redemptions"("couponId", "redeemedOn", "servingSlot")
  WHERE "unlimitedRepeat" = false;

CREATE INDEX IF NOT EXISTS "coupon_redemptions_couponId_redeemedOn_servingSlot_idx"
  ON "coupon_redemptions"("couponId", "redeemedOn", "servingSlot");
