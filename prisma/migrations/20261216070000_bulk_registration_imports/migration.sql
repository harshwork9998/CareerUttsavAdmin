-- Bulk student registration history. Student email, gender, board and city
-- are already nullable, so blank optional values need no further column change.

DO $$ BEGIN
  CREATE TYPE "BulkRegistrationImportStatus" AS ENUM ('IMPORTING', 'COMPLETED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BulkRegistrationImportRowStatus" AS ENUM ('PENDING', 'PROCESSING', 'IMPORTED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "bulk_registration_imports" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "fileFingerprint" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "sendEmail" BOOLEAN NOT NULL DEFAULT false,
  "status" "BulkRegistrationImportStatus" NOT NULL,
  "totalRows" INTEGER NOT NULL,
  "successCount" INTEGER NOT NULL DEFAULT 0,
  "rejectedCount" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "batchDefaults" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "bulk_registration_imports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "bulk_registration_imports_eventId_fileFingerprint_key"
  ON "bulk_registration_imports"("eventId", "fileFingerprint");
CREATE INDEX IF NOT EXISTS "bulk_registration_imports_createdAt_idx"
  ON "bulk_registration_imports"("createdAt");

DO $$ BEGIN
  ALTER TABLE "bulk_registration_imports"
    ADD CONSTRAINT "bulk_registration_imports_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "bulk_registration_imports"
    ADD CONSTRAINT "bulk_registration_imports_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "bulk_registration_import_rows" (
  "id" TEXT NOT NULL,
  "importId" TEXT NOT NULL,
  "excelRowNumber" INTEGER NOT NULL,
  "status" "BulkRegistrationImportRowStatus" NOT NULL,
  "rejectionCode" TEXT,
  "rejectionReason" TEXT,
  "registrationId" TEXT,
  "registrationNumber" TEXT,
  "phoneLast10" TEXT,
  "emailNormalized" TEXT,
  "originalCells" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bulk_registration_import_rows_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "bulk_registration_import_rows_importId_excelRowNumber_key"
  ON "bulk_registration_import_rows"("importId", "excelRowNumber");
CREATE INDEX IF NOT EXISTS "bulk_registration_import_rows_importId_status_idx"
  ON "bulk_registration_import_rows"("importId", "status");

DO $$ BEGIN
  ALTER TABLE "bulk_registration_import_rows"
    ADD CONSTRAINT "bulk_registration_import_rows_importId_fkey"
    FOREIGN KEY ("importId") REFERENCES "bulk_registration_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "bulkImportId" TEXT;
CREATE INDEX IF NOT EXISTS "registrations_bulkImportId_idx" ON "registrations"("bulkImportId");

DO $$ BEGIN
  ALTER TABLE "registrations"
    ADD CONSTRAINT "registrations_bulkImportId_fkey"
    FOREIGN KEY ("bulkImportId") REFERENCES "bulk_registration_imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
