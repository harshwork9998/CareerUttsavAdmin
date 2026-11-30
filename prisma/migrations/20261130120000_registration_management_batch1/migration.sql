-- Registration management batch 1.
-- Category phone normalization, partial remarks/dismissals, approved legacy duplicate
-- pairs (cap 2), partial unique indexes for non-legacy rows, serialized capacity triggers.
--
-- Atomicity (Prisma 7.9.1): `prisma migrate deploy` applies PostgreSQL migrations
-- statement-by-statement (regression since Prisma 7.4.0; see prisma/orm#30640). Explicit
-- BEGIN/COMMIT in this file does not make deploy all-or-nothing. This migration avoids
-- CREATE INDEX CONCURRENTLY and temp tables with ON COMMIT DROP. For a fully atomic
-- apply on a disposable database, run the file once via psql inside a single transaction,
-- or use Prisma CLI 7.3.x / `prisma db migrate` (v8) where all-or-nothing applies.

ALTER TABLE "registrations"
  ADD COLUMN IF NOT EXISTS "schoolContactPhoneLast10" TEXT,
  ADD COLUMN IF NOT EXISTS "partnerRegContactPhoneLast10" TEXT,
  ADD COLUMN IF NOT EXISTS "ambassadorPhoneLast10" TEXT,
  ADD COLUMN IF NOT EXISTS "legacyCategoryPhoneDuplicateGroupId" TEXT;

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

CREATE TABLE IF NOT EXISTS "registration_category_phone_duplicate_allowances" (
  "eventId" TEXT NOT NULL,
  "kind" "RegistrationKind" NOT NULL,
  "phoneLast10" TEXT NOT NULL,
  "maxRows" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "registration_category_phone_duplicate_allowances_pkey"
    PRIMARY KEY ("eventId", "kind", "phoneLast10")
);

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

CREATE INDEX IF NOT EXISTS "registrations_legacyCategoryPhoneDuplicateGroupId_idx"
  ON "registrations"("legacyCategoryPhoneDuplicateGroupId");

-- ─── Legacy duplicate helpers (approved pairs only) ─────────────────────────
-- Partial unique indexes are created AFTER approved legacy allowances and group ids
-- are seeded (existing production duplicate pairs must be exempt first).

CREATE OR REPLACE FUNCTION registration_approved_legacy_ids(
  p_kind "RegistrationKind"
) RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_kind
    WHEN 'partner_registration'::"RegistrationKind"
      THEN ARRAY['reg-15ji4y9nz', 'reg-hivqvh5nz']::TEXT[]
    WHEN 'student_ambassador'::"RegistrationKind"
      THEN ARRAY['reg-hurdxnjh2', 'reg-q5zacukx5']::TEXT[]
    ELSE ARRAY[]::TEXT[]
  END;
$$;

CREATE OR REPLACE FUNCTION registration_is_exact_approved_legacy_pair(
  p_kind "RegistrationKind",
  p_ids TEXT[]
) RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  approved TEXT[];
BEGIN
  approved := registration_approved_legacy_ids(p_kind);
  IF COALESCE(array_length(p_ids, 1), 0) <> 2
     OR COALESCE(array_length(approved, 1), 0) <> 2 THEN
    RETURN FALSE;
  END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM unnest(approved) AS a(id) WHERE NOT (a.id = ANY (p_ids))
  );
END;
$$;

CREATE OR REPLACE FUNCTION registration_category_phone_last10_from_row(
  p_kind "RegistrationKind",
  p_school TEXT,
  p_partner TEXT,
  p_ambassador TEXT
) RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_kind
    WHEN 'school' THEN p_school
    WHEN 'partner_registration' THEN p_partner
    WHEN 'student_ambassador' THEN p_ambassador
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION registration_legacy_group_id_for_key(
  p_kind "RegistrationKind",
  p_event_id TEXT,
  p_phone_last10 TEXT
) RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CONCAT('legacy:', p_kind::text, ':', p_event_id, ':', p_phone_last10);
$$;

CREATE OR REPLACE FUNCTION registration_category_phone_xact_lock(
  p_event_id TEXT,
  p_kind "RegistrationKind",
  p_phone_last10 TEXT
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_phone_last10 IS NULL OR LENGTH(p_phone_last10) < 10 THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtext(
      'reg_cat_phone:' || p_event_id || ':' || p_kind::text || ':' || p_phone_last10
    )
  );
END;
$$;

WITH legacy_rows AS (
  SELECT r.*
  FROM "registrations" r
  WHERE r.id = ANY(
    ARRAY[
      'reg-15ji4y9nz',
      'reg-hivqvh5nz',
      'reg-hurdxnjh2',
      'reg-q5zacukx5'
    ]::TEXT[]
  )
),
grouped AS (
  SELECT
    lr."eventId",
    lr.kind,
    registration_category_phone_last10_from_row(
      lr.kind,
      lr."schoolContactPhoneLast10",
      lr."partnerRegContactPhoneLast10",
      lr."ambassadorPhoneLast10"
    ) AS phone_last10,
    array_agg(lr.id ORDER BY lr.id) AS ids
  FROM legacy_rows lr
  WHERE registration_category_phone_last10_from_row(
    lr.kind,
    lr."schoolContactPhoneLast10",
    lr."partnerRegContactPhoneLast10",
    lr."ambassadorPhoneLast10"
  ) IS NOT NULL
  GROUP BY lr."eventId", lr.kind,
    registration_category_phone_last10_from_row(
      lr.kind,
      lr."schoolContactPhoneLast10",
      lr."partnerRegContactPhoneLast10",
      lr."ambassadorPhoneLast10"
    )
  HAVING COUNT(*) = 2
    AND registration_is_exact_approved_legacy_pair(
      kind,
      array_agg(lr.id ORDER BY lr.id)
    )
)
INSERT INTO "registration_category_phone_duplicate_allowances" (
  "eventId", "kind", "phoneLast10", "maxRows", "updatedAt"
)
SELECT
  g."eventId",
  g.kind,
  g.phone_last10,
  2,
  CURRENT_TIMESTAMP
FROM grouped g;

WITH legacy_rows AS (
  SELECT r.*
  FROM "registrations" r
  WHERE r.id = ANY(
    ARRAY[
      'reg-15ji4y9nz',
      'reg-hivqvh5nz',
      'reg-hurdxnjh2',
      'reg-q5zacukx5'
    ]::TEXT[]
  )
),
grouped AS (
  SELECT
    lr."eventId",
    lr.kind,
    registration_category_phone_last10_from_row(
      lr.kind,
      lr."schoolContactPhoneLast10",
      lr."partnerRegContactPhoneLast10",
      lr."ambassadorPhoneLast10"
    ) AS phone_last10,
    array_agg(lr.id ORDER BY lr.id) AS ids
  FROM legacy_rows lr
  WHERE registration_category_phone_last10_from_row(
    lr.kind,
    lr."schoolContactPhoneLast10",
    lr."partnerRegContactPhoneLast10",
    lr."ambassadorPhoneLast10"
  ) IS NOT NULL
  GROUP BY lr."eventId", lr.kind,
    registration_category_phone_last10_from_row(
      lr.kind,
      lr."schoolContactPhoneLast10",
      lr."partnerRegContactPhoneLast10",
      lr."ambassadorPhoneLast10"
    )
  HAVING COUNT(*) = 2
    AND registration_is_exact_approved_legacy_pair(
      kind,
      array_agg(lr.id ORDER BY lr.id)
    )
)
UPDATE "registrations" r
SET "legacyCategoryPhoneDuplicateGroupId" =
  registration_legacy_group_id_for_key(r.kind, r."eventId",
    registration_category_phone_last10_from_row(
      r.kind,
      r."schoolContactPhoneLast10",
      r."partnerRegContactPhoneLast10",
      r."ambassadorPhoneLast10"
    ))
FROM grouped g
WHERE r."eventId" = g."eventId"
  AND r.kind = g.kind
  AND registration_category_phone_last10_from_row(
    r.kind,
    r."schoolContactPhoneLast10",
    r."partnerRegContactPhoneLast10",
    r."ambassadorPhoneLast10"
  ) = g.phone_last10
  AND r.id = ANY (g.ids);

CREATE UNIQUE INDEX IF NOT EXISTS "registrations_school_phone_per_event_key"
  ON "registrations"("eventId", "schoolContactPhoneLast10")
  WHERE "kind" = 'school' AND "schoolContactPhoneLast10" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "registrations_partner_reg_phone_per_event_key"
  ON "registrations"("eventId", "partnerRegContactPhoneLast10")
  WHERE "kind" = 'partner_registration'
    AND "partnerRegContactPhoneLast10" IS NOT NULL
    AND "legacyCategoryPhoneDuplicateGroupId" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "registrations_ambassador_phone_per_event_key"
  ON "registrations"("eventId", "ambassadorPhoneLast10")
  WHERE "kind" = 'student_ambassador'
    AND "ambassadorPhoneLast10" IS NOT NULL
    AND "legacyCategoryPhoneDuplicateGroupId" IS NULL;

-- ─── Capacity enforcement (serialized per event/kind/phone key) ───────────────

CREATE OR REPLACE FUNCTION reconcile_registration_category_phone_key(
  p_event_id TEXT,
  p_kind "RegistrationKind",
  p_phone_last10 TEXT
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  remaining INTEGER;
  row_ids TEXT[];
  survivor_id TEXT;
  group_id TEXT;
BEGIN
  IF p_kind NOT IN ('partner_registration', 'student_ambassador') THEN
    RETURN;
  END IF;
  IF p_phone_last10 IS NULL OR LENGTH(p_phone_last10) < 10 THEN
    RETURN;
  END IF;

  PERFORM registration_category_phone_xact_lock(p_event_id, p_kind, p_phone_last10);

  SELECT
    COUNT(*)::INTEGER,
    array_agg(r.id ORDER BY r.id),
    MIN(r.id)
  INTO remaining, row_ids, survivor_id
  FROM "registrations" r
  WHERE r."eventId" = p_event_id
    AND r.kind = p_kind
    AND registration_category_phone_last10_from_row(
      r.kind,
      r."schoolContactPhoneLast10",
      r."partnerRegContactPhoneLast10",
      r."ambassadorPhoneLast10"
    ) = p_phone_last10;

  IF remaining = 0 THEN
    DELETE FROM "registration_category_phone_duplicate_allowances"
    WHERE "eventId" = p_event_id
      AND kind = p_kind
      AND "phoneLast10" = p_phone_last10;
    RETURN;
  END IF;

  IF remaining = 1 THEN
    UPDATE "registrations"
    SET "legacyCategoryPhoneDuplicateGroupId" = NULL
    WHERE id = survivor_id;

    DELETE FROM "registration_category_phone_duplicate_allowances"
    WHERE "eventId" = p_event_id
      AND kind = p_kind
      AND "phoneLast10" = p_phone_last10;
    RETURN;
  END IF;

  IF remaining = 2
     AND registration_is_exact_approved_legacy_pair(p_kind, row_ids) THEN
    group_id := registration_legacy_group_id_for_key(
      p_kind,
      p_event_id,
      p_phone_last10
    );
    INSERT INTO "registration_category_phone_duplicate_allowances" (
      "eventId", "kind", "phoneLast10", "maxRows", "updatedAt"
    )
    VALUES (p_event_id, p_kind, p_phone_last10, 2, CURRENT_TIMESTAMP)
    ON CONFLICT ("eventId", "kind", "phoneLast10")
    DO UPDATE SET "maxRows" = 2, "updatedAt" = CURRENT_TIMESTAMP;

    UPDATE "registrations"
    SET "legacyCategoryPhoneDuplicateGroupId" = group_id
    WHERE id = ANY (row_ids);
    RETURN;
  END IF;

  UPDATE "registrations" r
  SET "legacyCategoryPhoneDuplicateGroupId" = NULL
  WHERE r."eventId" = p_event_id
    AND r.kind = p_kind
    AND registration_category_phone_last10_from_row(
      r.kind,
      r."schoolContactPhoneLast10",
      r."partnerRegContactPhoneLast10",
      r."ambassadorPhoneLast10"
    ) = p_phone_last10;

  DELETE FROM "registration_category_phone_duplicate_allowances"
  WHERE "eventId" = p_event_id
    AND kind = p_kind
    AND "phoneLast10" = p_phone_last10;
END;
$$;

CREATE OR REPLACE FUNCTION enforce_registration_category_phone_capacity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  old_phone_last10 TEXT;
  new_phone_last10 TEXT;
  row_count INTEGER;
  max_rows INTEGER;
BEGIN
  IF NEW.kind NOT IN ('school', 'partner_registration', 'student_ambassador') THEN
    RETURN NEW;
  END IF;

  new_phone_last10 := registration_category_phone_last10_from_row(
    NEW.kind,
    NEW."schoolContactPhoneLast10",
    NEW."partnerRegContactPhoneLast10",
    NEW."ambassadorPhoneLast10"
  );

  IF TG_OP = 'UPDATE' THEN
    old_phone_last10 := registration_category_phone_last10_from_row(
      OLD.kind,
      OLD."schoolContactPhoneLast10",
      OLD."partnerRegContactPhoneLast10",
      OLD."ambassadorPhoneLast10"
    );
    IF OLD."eventId" IS DISTINCT FROM NEW."eventId"
       OR OLD.kind IS DISTINCT FROM NEW.kind
       OR old_phone_last10 IS DISTINCT FROM new_phone_last10 THEN
      IF old_phone_last10 IS NOT NULL AND LENGTH(old_phone_last10) >= 10 THEN
        PERFORM registration_category_phone_xact_lock(
          OLD."eventId",
          OLD.kind,
          old_phone_last10
        );
      END IF;
      IF OLD."legacyCategoryPhoneDuplicateGroupId" IS NOT NULL THEN
        NEW."legacyCategoryPhoneDuplicateGroupId" := NULL;
      END IF;
    END IF;
  END IF;

  IF new_phone_last10 IS NULL OR LENGTH(new_phone_last10) < 10 THEN
    RETURN NEW;
  END IF;

  PERFORM registration_category_phone_xact_lock(
    NEW."eventId",
    NEW.kind,
    new_phone_last10
  );

  SELECT a."maxRows"
  INTO max_rows
  FROM "registration_category_phone_duplicate_allowances" a
  WHERE a."eventId" = NEW."eventId"
    AND a.kind = NEW.kind
    AND a."phoneLast10" = new_phone_last10
  FOR UPDATE;

  IF NOT FOUND THEN
    max_rows := 1;
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO row_count
  FROM "registrations" r
  WHERE r."eventId" = NEW."eventId"
    AND r.kind = NEW.kind
    AND registration_category_phone_last10_from_row(
      r.kind,
      r."schoolContactPhoneLast10",
      r."partnerRegContactPhoneLast10",
      r."ambassadorPhoneLast10"
    ) = new_phone_last10
    AND (TG_OP = 'INSERT' OR r.id <> NEW.id);

  IF row_count >= max_rows THEN
    RAISE EXCEPTION 'duplicate_category_phone';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION reconcile_registration_category_phone_allowance()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  phone_last10 TEXT;
BEGIN
  phone_last10 := registration_category_phone_last10_from_row(
    OLD.kind,
    OLD."schoolContactPhoneLast10",
    OLD."partnerRegContactPhoneLast10",
    OLD."ambassadorPhoneLast10"
  );
  PERFORM reconcile_registration_category_phone_key(
    OLD."eventId",
    OLD.kind,
    phone_last10
  );
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION reconcile_registration_category_phone_after_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  old_phone_last10 TEXT;
  new_phone_last10 TEXT;
BEGIN
  old_phone_last10 := registration_category_phone_last10_from_row(
    OLD.kind,
    OLD."schoolContactPhoneLast10",
    OLD."partnerRegContactPhoneLast10",
    OLD."ambassadorPhoneLast10"
  );
  new_phone_last10 := registration_category_phone_last10_from_row(
    NEW.kind,
    NEW."schoolContactPhoneLast10",
    NEW."partnerRegContactPhoneLast10",
    NEW."ambassadorPhoneLast10"
  );

  IF OLD."eventId" IS DISTINCT FROM NEW."eventId"
     OR OLD.kind IS DISTINCT FROM NEW.kind
     OR old_phone_last10 IS DISTINCT FROM new_phone_last10 THEN
    PERFORM reconcile_registration_category_phone_key(
      OLD."eventId",
      OLD.kind,
      old_phone_last10
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS registration_category_phone_capacity_insert ON "registrations";
DROP TRIGGER IF EXISTS registration_category_phone_capacity_update ON "registrations";
DROP TRIGGER IF EXISTS registration_category_phone_allowance_delete ON "registrations";
DROP TRIGGER IF EXISTS registration_category_phone_allowance_update ON "registrations";

CREATE TRIGGER registration_category_phone_capacity_insert
  BEFORE INSERT ON "registrations"
  FOR EACH ROW
  EXECUTE FUNCTION enforce_registration_category_phone_capacity();

CREATE TRIGGER registration_category_phone_capacity_update
  BEFORE UPDATE ON "registrations"
  FOR EACH ROW
  EXECUTE FUNCTION enforce_registration_category_phone_capacity();

CREATE TRIGGER registration_category_phone_allowance_delete
  AFTER DELETE ON "registrations"
  FOR EACH ROW
  EXECUTE FUNCTION reconcile_registration_category_phone_allowance();

CREATE TRIGGER registration_category_phone_allowance_update
  AFTER UPDATE ON "registrations"
  FOR EACH ROW
  EXECUTE FUNCTION reconcile_registration_category_phone_after_update();