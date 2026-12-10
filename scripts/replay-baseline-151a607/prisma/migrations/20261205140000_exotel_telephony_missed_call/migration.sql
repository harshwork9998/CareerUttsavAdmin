-- Exotel missed-call telephony: enum values and CallSid idempotency receipts.
-- Apply via migrate deploy or psql --single-transaction on disposable DB first.

ALTER TYPE "RegistrationSource" ADD VALUE IF NOT EXISTS 'TELEPHONY';
ALTER TYPE "RegistrationAttemptSource" ADD VALUE IF NOT EXISTS 'TELEPHONY';

CREATE TABLE IF NOT EXISTS "exotel_missed_call_receipts" (
  "callSid" TEXT NOT NULL,
  "phoneLast10" TEXT,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exotel_missed_call_receipts_pkey" PRIMARY KEY ("callSid")
);