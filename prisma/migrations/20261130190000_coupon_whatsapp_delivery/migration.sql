-- Per-meal WhatsApp delivery for food coupons.
-- Prisma 7.9.1 migrate deploy applies this file statement by statement.
-- New enum values are added before they are used.

ALTER TYPE "CouponDeliveryStatus" ADD VALUE IF NOT EXISTS 'SENDING';
ALTER TYPE "CouponDeliveryStatus" ADD VALUE IF NOT EXISTS 'ACCEPTED';
ALTER TYPE "CouponDeliveryStatus" ADD VALUE IF NOT EXISTS 'DELIVERED';
ALTER TYPE "CouponDeliveryStatus" ADD VALUE IF NOT EXISTS 'FAILED';

ALTER TABLE "coupons" ADD COLUMN "metaMessageId" TEXT;
ALTER TABLE "coupons" ADD COLUMN "dispatchKind" TEXT;
ALTER TABLE "coupons" ADD COLUMN "sendClaimedAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN "acceptedAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN "deliveredAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN "failedAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN "lastError" TEXT;

CREATE UNIQUE INDEX "coupons_metaMessageId_key" ON "coupons"("metaMessageId");
