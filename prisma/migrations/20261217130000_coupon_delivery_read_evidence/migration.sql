-- READ is additional delivery evidence. Existing ACCEPTED rows stay ACCEPTED.
-- ALTER TYPE ... ADD VALUE is not used again in this migration.
ALTER TYPE "CouponDeliveryStatus" ADD VALUE IF NOT EXISTS 'READ';

ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(3);
ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "metaErrorCode" TEXT;

ALTER TABLE "coupon_delivery_attempts" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "coupon_delivery_attempts" ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(3);
ALTER TABLE "coupon_delivery_attempts" ADD COLUMN IF NOT EXISTS "metaErrorCode" TEXT;
