-- Food coupon employees, one recipient per mobile, lunch and snacks coupons,
-- and one redemption row per coupon per calendar date.
-- This file does not read or rewrite partner representative submissions.
-- Prisma 7.9.1 migrate deploy applies this file statement by statement.

CREATE TYPE "CouponMealType" AS ENUM ('LUNCH', 'SNACKS');

CREATE TYPE "CouponDeliveryStatus" AS ENUM ('NOT_SENT', 'SENT');

CREATE TABLE "coupon_employees" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "mobileNumber" TEXT NOT NULL,
    "mobileLast10" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupon_employees_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupon_employees_eventId_mobileLast10_key"
    ON "coupon_employees"("eventId", "mobileLast10");

CREATE INDEX "coupon_employees_eventId_idx"
    ON "coupon_employees"("eventId");

CREATE TABLE "coupon_recipients" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "mobileLast10" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "designation" TEXT,
    "institution" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourcePartnerId" TEXT,
    "sourceEmployeeId" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_recipients_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupon_recipients_eventId_mobileLast10_key"
    ON "coupon_recipients"("eventId", "mobileLast10");

CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "mealType" "CouponMealType" NOT NULL,
    "token" TEXT NOT NULL,
    "deliveryStatus" "CouponDeliveryStatus" NOT NULL DEFAULT 'NOT_SENT',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupons_token_key" ON "coupons"("token");

CREATE UNIQUE INDEX "coupons_recipientId_mealType_key"
    ON "coupons"("recipientId", "mealType");

CREATE TABLE "coupon_redemptions" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "redeemedOn" DATE NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupon_redemptions_couponId_redeemedOn_key"
    ON "coupon_redemptions"("couponId", "redeemedOn");

CREATE INDEX "coupon_redemptions_redeemedOn_idx"
    ON "coupon_redemptions"("redeemedOn");

ALTER TABLE "coupons"
    ADD CONSTRAINT "coupons_recipientId_fkey"
    FOREIGN KEY ("recipientId") REFERENCES "coupon_recipients"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "coupon_redemptions"
    ADD CONSTRAINT "coupon_redemptions_couponId_fkey"
    FOREIGN KEY ("couponId") REFERENCES "coupons"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
