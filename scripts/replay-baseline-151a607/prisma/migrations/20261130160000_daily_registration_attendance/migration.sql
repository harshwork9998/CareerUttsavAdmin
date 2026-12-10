-- Daily registration attendance and gate/food operator roles.
-- Prisma 7.9.1 migrate deploy applies this file statement by statement.
-- ALTER TYPE ... ADD VALUE is committed before later statements and is not
-- used again in this file. Existing registrations.checkInTime values are copied
-- into the IST calendar date of that timestamp. Rows without checkInTime are
-- left unchanged.

ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'gate_operator';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'food_operator';

CREATE TABLE "registration_attendances" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "attendanceDate" DATE NOT NULL,
    "checkedInAt" TIMESTAMP(3) NOT NULL,
    "operatorId" TEXT,

    CONSTRAINT "registration_attendances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "registration_attendances_registrationId_attendanceDate_key"
    ON "registration_attendances"("registrationId", "attendanceDate");

CREATE INDEX "registration_attendances_attendanceDate_idx"
    ON "registration_attendances"("attendanceDate");

ALTER TABLE "registration_attendances"
    ADD CONSTRAINT "registration_attendances_registrationId_fkey"
    FOREIGN KEY ("registrationId") REFERENCES "registrations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "registration_attendances"
    ADD CONSTRAINT "registration_attendances_operatorId_fkey"
    FOREIGN KEY ("operatorId") REFERENCES "admin_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "registration_attendances" (
    "id",
    "registrationId",
    "attendanceDate",
    "checkedInAt",
    "operatorId"
)
SELECT
    'att-' || r.id,
    r.id,
    (r."checkInTime" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date,
    r."checkInTime",
    NULL
FROM "registrations" r
WHERE r."checkInTime" IS NOT NULL
ON CONFLICT ("registrationId", "attendanceDate") DO NOTHING;
