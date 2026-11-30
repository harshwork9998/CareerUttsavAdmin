-- Pre-migration duplicate groups with registration ids (no phone / PII).
-- Uses the same normalization as assess-registration-phone-duplicates.sql.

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
)
SELECT
  category,
  "eventId",
  ARRAY_AGG(id ORDER BY id) AS registration_ids,
  COUNT(*)::bigint AS rows_in_group
FROM normalized
WHERE phone_last10 IS NOT NULL
GROUP BY category, "eventId", phone_last10
HAVING COUNT(*) > 1
ORDER BY category, "eventId";