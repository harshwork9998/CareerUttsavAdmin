-- Soft-delete coupon employees; revoke employee-issued coupon QR without deleting audit history.
-- Active employees remain unique per event + mobile (partial index).

ALTER TABLE "coupon_employees"
  ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "coupons"
  ADD COLUMN "revokedAt" TIMESTAMP(3);

DROP INDEX IF EXISTS "coupon_employees_eventId_mobileLast10_key";

CREATE UNIQUE INDEX "coupon_employees_eventId_mobileLast10_active_key"
  ON "coupon_employees"("eventId", "mobileLast10")
  WHERE "deletedAt" IS NULL;

CREATE INDEX "coupon_employees_deletedAt_idx" ON "coupon_employees"("deletedAt");