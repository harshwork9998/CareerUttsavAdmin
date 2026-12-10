-- Optional operator on each food-coupon redemption.
-- Prisma 7.9.1 migrate deploy applies this file statement by statement.

ALTER TABLE "coupon_redemptions" ADD COLUMN "operatorId" TEXT;

ALTER TABLE "coupon_redemptions"
    ADD CONSTRAINT "coupon_redemptions_operatorId_fkey"
    FOREIGN KEY ("operatorId") REFERENCES "admin_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
