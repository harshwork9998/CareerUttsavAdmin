-- Separate each WhatsApp delivery attempt from the coupon's known status.
-- Copies existing coupon evidence into one attempt. Does not invent deliveredAt
-- and does not change coupons.deliveryStatus.

ALTER TABLE "coupons" ADD COLUMN "sendInFlight" BOOLEAN NOT NULL DEFAULT false;

UPDATE "coupons"
SET "sendInFlight" = true
WHERE "deliveryStatus" = 'SENDING';

CREATE TABLE "coupon_delivery_attempts" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "metaMessageId" TEXT,
    "dispatchKind" TEXT,
    "status" "CouponDeliveryStatus" NOT NULL,
    "sendClaimedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_delivery_attempts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupon_delivery_attempts_metaMessageId_key"
ON "coupon_delivery_attempts"("metaMessageId");

CREATE INDEX "coupon_delivery_attempts_couponId_createdAt_idx"
ON "coupon_delivery_attempts"("couponId", "createdAt");

ALTER TABLE "coupon_delivery_attempts"
ADD CONSTRAINT "coupon_delivery_attempts_couponId_fkey"
FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "coupon_delivery_attempts" (
    "id",
    "couponId",
    "metaMessageId",
    "dispatchKind",
    "status",
    "sendClaimedAt",
    "acceptedAt",
    "deliveredAt",
    "failedAt",
    "lastError",
    "createdAt"
)
SELECT
    gen_random_uuid()::text,
    "id",
    "metaMessageId",
    "dispatchKind",
    "deliveryStatus",
    "sendClaimedAt",
    "acceptedAt",
    "deliveredAt",
    "failedAt",
    "lastError",
    COALESCE("acceptedAt", "failedAt", "sendClaimedAt", "issuedAt", CURRENT_TIMESTAMP)
FROM "coupons"
WHERE "deliveryStatus" <> 'NOT_SENT' OR "metaMessageId" IS NOT NULL;
