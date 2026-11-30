-- Registration management batch 1: category phone normalization columns,
-- partial remarks/dismissals, and per-kind partial unique phone indexes.
-- Preflight: run duplicate assessment scripts before applying unique indexes in production.

ALTER TABLE "registrations"
  ADD COLUMN IF NOT EXISTS "schoolContactPhoneLast10" TEXT,
  ADD COLUMN IF NOT EXISTS "partnerRegContactPhoneLast10" TEXT,
  ADD COLUMN IF NOT EXISTS "ambassadorPhoneLast10" TEXT;

UPDATE "registrations"
SET "schoolContactPhoneLast10" = RIGHT(REGEXP_REPLACE(COALESCE("schoolContactNumber", ''), '[^0-9]', '', 'g'), 10)
WHERE "kind" = 'school'
  AND "schoolContactPhoneLast10" IS NULL
  AND LENGTH(RIGHT(REGEXP_REPLACE(COALESCE("schoolContactNumber", ''), '[^0-9]', '', 'g'), 10)) = 10;

UPDATE "registrations"
SET "partnerRegContactPhoneLast10" = RIGHT(REGEXP_REPLACE(COALESCE("partnerRegContactNumber", ''), '[^0-9]', '', 'g'), 10)
WHERE "kind" = 'partner_registration'
  AND "partnerRegContactPhoneLast10" IS NULL
  AND LENGTH(RIGHT(REGEXP_REPLACE(COALESCE("partnerRegContactNumber", ''), '[^0-9]', '', 'g'), 10)) = 10;

UPDATE "registrations"
SET "ambassadorPhoneLast10" = RIGHT(REGEXP_REPLACE(COALESCE("ambassadorPhone", ''), '[^0-9]', '', 'g'), 10)
WHERE "kind" = 'student_ambassador'
  AND "ambassadorPhoneLast10" IS NULL
  AND LENGTH(RIGHT(REGEXP_REPLACE(COALESCE("ambassadorPhone", ''), '[^0-9]', '', 'g'), 10)) = 10;

CREATE TABLE IF NOT EXISTS "partial_registration_remarks" (
  "eventId" TEXT NOT NULL,
  "phoneLast10" TEXT NOT NULL,
  "remarks" TEXT NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "updatedById" TEXT,
  CONSTRAINT "partial_registration_remarks_pkey" PRIMARY KEY ("eventId", "phoneLast10")
);

CREATE TABLE IF NOT EXISTS "partial_registration_dismissals" (
  "eventId" TEXT NOT NULL,
  "phoneLast10" TEXT NOT NULL,
  "dismissedAt" TIMESTAMP(3) NOT NULL,
  "dismissedById" TEXT,
  CONSTRAINT "partial_registration_dismissals_pkey" PRIMARY KEY ("eventId", "phoneLast10")
);

ALTER TABLE "partial_registration_remarks"
  ADD CONSTRAINT "partial_registration_remarks_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "partial_registration_dismissals"
  ADD CONSTRAINT "partial_registration_dismissals_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "registrations_eventId_schoolContactPhoneLast10_idx"
  ON "registrations"("eventId", "schoolContactPhoneLast10");

CREATE INDEX IF NOT EXISTS "registrations_eventId_partnerRegContactPhoneLast10_idx"
  ON "registrations"("eventId", "partnerRegContactPhoneLast10");

CREATE INDEX IF NOT EXISTS "registrations_eventId_ambassadorPhoneLast10_idx"
  ON "registrations"("eventId", "ambassadorPhoneLast10");

-- Per-kind phone uniqueness (requires no duplicate rows for the same event + phone within each kind).
CREATE UNIQUE INDEX IF NOT EXISTS "registrations_school_phone_per_event_key"
  ON "registrations"("eventId", "schoolContactPhoneLast10")
  WHERE "kind" = 'school' AND "schoolContactPhoneLast10" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "registrations_partner_reg_phone_per_event_key"
  ON "registrations"("eventId", "partnerRegContactPhoneLast10")
  WHERE "kind" = 'partner_registration' AND "partnerRegContactPhoneLast10" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "registrations_ambassador_phone_per_event_key"
  ON "registrations"("eventId", "ambassadorPhoneLast10")
  WHERE "kind" = 'student_ambassador' AND "ambassadorPhoneLast10" IS NOT NULL;