-- Pre-migration read-only duplicate assessment.
-- Uses original contact columns and the same normalization as
-- prisma/migrations/20261130120000_registration_management_batch1/migration.sql
-- (REGEXP_REPLACE non-digits, RIGHT 10, only when resulting length is exactly 10).
-- Safe to run inside: BEGIN; SET TRANSACTION READ ONLY; ... ROLLBACK;

WITH normalized AS (
  SELECT
    r.id,
    r."eventId",
    r.kind::text AS category,
    CASE
      WHEN r.kind = 'school'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."schoolContactNumber", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN RIGHT(
        REGEXP_REPLACE(COALESCE(r."schoolContactNumber", ''), '[^0-9]', '', 'g'),
        10
      )
      WHEN r.kind = 'partner_registration'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."partnerRegContactNumber", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN RIGHT(
        REGEXP_REPLACE(COALESCE(r."partnerRegContactNumber", ''), '[^0-9]', '', 'g'),
        10
      )
      WHEN r.kind = 'student_ambassador'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."ambassadorPhone", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN RIGHT(
        REGEXP_REPLACE(COALESCE(r."ambassadorPhone", ''), '[^0-9]', '', 'g'),
        10
      )
      ELSE NULL
    END AS phone_last10
  FROM "registrations" r
  WHERE r.kind IN ('school', 'partner_registration', 'student_ambassador')
),
duplicate_groups AS (
  SELECT
    category,
    "eventId",
    phone_last10,
    COUNT(*)::bigint AS rows_in_group
  FROM normalized
  WHERE phone_last10 IS NOT NULL
  GROUP BY category, "eventId", phone_last10
  HAVING COUNT(*) > 1
)
SELECT
  category,
  COUNT(*)::bigint AS duplicate_groups,
  COALESCE(SUM(rows_in_group), 0)::bigint AS affected_registration_rows
FROM duplicate_groups
GROUP BY category
ORDER BY category;

-- Rows with a contact field present but normalization yields no usable last-10 (review separately; no PII).
WITH normalized AS (
  SELECT
    r.kind::text AS category,
    CASE
      WHEN r.kind = 'school' THEN NULLIF(TRIM(COALESCE(r."schoolContactNumber", '')), '')
      WHEN r.kind = 'partner_registration' THEN NULLIF(TRIM(COALESCE(r."partnerRegContactNumber", '')), '')
      WHEN r.kind = 'student_ambassador' THEN NULLIF(TRIM(COALESCE(r."ambassadorPhone", '')), '')
      ELSE NULL
    END AS raw_contact,
    CASE
      WHEN r.kind = 'school'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."schoolContactNumber", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN 1
      WHEN r.kind = 'partner_registration'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."partnerRegContactNumber", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN 1
      WHEN r.kind = 'student_ambassador'
        AND LENGTH(
          RIGHT(
            REGEXP_REPLACE(COALESCE(r."ambassadorPhone", ''), '[^0-9]', '', 'g'),
            10
          )
        ) = 10
      THEN 1
      ELSE 0
    END AS normalized_ok
  FROM "registrations" r
  WHERE r.kind IN ('school', 'partner_registration', 'student_ambassador')
)
SELECT
  category,
  COUNT(*)::bigint AS rows_with_contact_but_no_valid_last10
FROM normalized
WHERE raw_contact IS NOT NULL AND normalized_ok = 0
GROUP BY category
ORDER BY category;