import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type pg from "pg";

export const PENDING_RELEASE_MIGRATIONS = [
  "20261210180000_coupon_refreshment_serving_slots",
  "20261211100000_coupon_employee_soft_delete",
  "20261211100100_coupon_serving_slot_ist_correction",
] as const;

const BASELINE_MIGRATIONS_DIR = path.join(
  process.cwd(),
  "scripts/replay-baseline-151a607/prisma/migrations"
);

export function prismaMigrationChecksum(sql: string): string {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

export function loadPendingMigrationChecksums(): Array<{ name: string; fileChecksum: string }> {
  return PENDING_RELEASE_MIGRATIONS.map((name) => {
    const file = path.join(process.cwd(), "prisma/migrations", name, "migration.sql");
    const sql = fs.readFileSync(file, "utf8");
    return { name, fileChecksum: prismaMigrationChecksum(sql) };
  });
}

export function loadProductionBaselineMigrationNames(): string[] {
  if (!fs.existsSync(BASELINE_MIGRATIONS_DIR)) {
    throw new Error(
      "Missing scripts/replay-baseline-151a607/prisma/migrations (required for baseline ledger comparison)"
    );
  }
  return fs
    .readdirSync(BASELINE_MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

export function requireReadOnlyTransaction(
  rows: Array<{ transaction_read_only: string }>
): void {
  const flag = rows[0]?.transaction_read_only?.toLowerCase();
  if (flag !== "on") {
    throw new Error(`Expected READ ONLY transaction (transaction_read_only=${flag ?? "?"})`);
  }
}

export function requireRepeatableRead(rows: Array<{ transaction_isolation: string }>): void {
  const iso = rows[0]?.transaction_isolation?.toLowerCase() ?? "";
  if (!iso.includes("repeatable read")) {
    throw new Error(`Expected REPEATABLE READ isolation (transaction_isolation=${iso || "?"})`);
  }
}

export function sanitizeDiagnosticError(error: unknown, connectionString?: string): string {
  let message = error instanceof Error ? error.message : String(error);
  message = message.replace(/postgresql:\/\/\S+/gi, "postgresql://[redacted]");
  if (connectionString) {
    try {
      const url = new URL(connectionString);
      if (url.password) {
        message = message.split(url.password).join("[redacted]");
      }
      const userinfo = url.username ? `${url.username}${url.password ? `:${url.password}` : ""}@` : "";
      if (userinfo) {
        message = message.split(userinfo).join("[redacted]@");
      }
    } catch {
      // ignore parse errors
    }
  }
  return message;
}

async function printQuery(
  client: pg.Client,
  title: string,
  sql: string,
  params?: unknown[]
): Promise<void> {
  console.log(`\n=== ${title} ===`);
  const result = await client.query(sql, params);
  for (const row of result.rows) {
    console.log(JSON.stringify(row));
  }
}

export async function runCouponReleasePreflightDiagnostics(
  client: pg.Client,
  options: { fileChecksums: Array<{ name: string; fileChecksum: string }> }
): Promise<void> {
  const baselineNames = loadProductionBaselineMigrationNames();

  await client.query("BEGIN");
  await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");

  requireReadOnlyTransaction((await client.query("SHOW transaction_read_only")).rows);
  requireRepeatableRead((await client.query("SHOW transaction_isolation")).rows);

  await printQuery(
    client,
    "session_identity",
    `SELECT current_database() AS database_name,
            inet_server_port() AS server_port,
            version() AS pg_version`
  );

  await printQuery(
    client,
    "coupon_redemptions_timestamp_column_types",
    `SELECT column_name, data_type, udt_name, datetime_precision
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'coupon_redemptions'
       AND column_name IN ('redeemedAt', 'redeemedOn')
     ORDER BY column_name`
  );

  await printQuery(
    client,
    "coupon_redemptions_other_column_types",
    `SELECT column_name, data_type, datetime_precision
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'coupon_redemptions'
       AND column_name = 'servingSlot'`
  );

  await printQuery(
    client,
    "schema_columns_presence",
    `SELECT table_name, column_name, is_nullable, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND (
         (table_name = 'coupon_employees' AND column_name IN ('deletedAt', 'eventId', 'mobileLast10'))
         OR (table_name = 'coupons' AND column_name IN ('revokedAt', 'recipientId', 'mealType', 'token'))
         OR (table_name = 'coupon_redemptions' AND column_name IN ('servingSlot', 'couponId', 'redeemedOn', 'redeemedAt'))
       )
     ORDER BY table_name, column_name`
  );

  await printQuery(
    client,
    "coupon_related_index_definitions",
    `SELECT tablename, indexname, indexdef
     FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename IN ('coupon_employees', 'coupons', 'coupon_recipients', 'coupon_redemptions')
     ORDER BY tablename, indexname`
  );

  await printQuery(
    client,
    "migration_ledger_complete",
    `SELECT migration_name,
            started_at,
            finished_at,
            rolled_back_at,
            finished_at IS NOT NULL AS applied,
            rolled_back_at IS NOT NULL AS rolled_back,
            (finished_at IS NULL) AS failed_or_incomplete,
            applied_steps_count,
            checksum
     FROM _prisma_migrations
     ORDER BY migration_name`
  );

  await printQuery(
    client,
    "migration_ledger_failed_or_rolled_back",
    `SELECT migration_name, finished_at, rolled_back_at, applied_steps_count, checksum
     FROM _prisma_migrations
     WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL
     ORDER BY migration_name`
  );

  const baselineApplied = await client.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM _prisma_migrations
     WHERE migration_name = ANY($1::text[]) AND finished_at IS NOT NULL`,
    [baselineNames]
  );
  console.log(
    JSON.stringify({
      section: "production_baseline_migration_expectation",
      baseline_commit: "151a60766de37966f2c992dfc2a3956450a063e4",
      expected_baseline_migration_count: baselineNames.length,
      ledger_applied_baseline_count: baselineApplied.rows[0]?.n ?? 0,
    })
  );

  await printQuery(
    client,
    "pending_release_migrations_presence",
    `SELECT migration_name,
            finished_at IS NOT NULL AS applied,
            rolled_back_at IS NOT NULL AS rolled_back
     FROM _prisma_migrations
     WHERE migration_name = ANY($1::text[])
     ORDER BY migration_name`,
    [[...PENDING_RELEASE_MIGRATIONS]]
  );

  console.log(
    JSON.stringify({
      section: "pre_deploy_release_migration_expectation",
      note: "Before production migrate deploy, all three should have applied=false",
    })
  );

  for (const entry of options.fileChecksums) {
    console.log(
      JSON.stringify({
        section: "pending_migration_file_checksum",
        migration_name: entry.name,
        file_checksum: entry.fileChecksum,
      })
    );
  }

  await printQuery(
    client,
    "coupon_employees_all_events",
    `SELECT "eventId", COUNT(*)::bigint AS employee_rows
     FROM coupon_employees
     GROUP BY "eventId"
     ORDER BY "eventId"`
  );

  await printQuery(
    client,
    "coupon_recipients_all_events",
    `SELECT "eventId", COUNT(*)::bigint AS recipient_rows
     FROM coupon_recipients
     GROUP BY "eventId"
     ORDER BY "eventId"`
  );

  await printQuery(
    client,
    "coupons_by_meal_all_events",
    `SELECT r."eventId", c."mealType"::text AS meal_type, COUNT(*)::bigint AS coupon_rows
     FROM coupons c
     JOIN coupon_recipients r ON r.id = c."recipientId"
     GROUP BY r."eventId", c."mealType"
     ORDER BY r."eventId", meal_type`
  );

  await printQuery(
    client,
    "redemptions_by_meal_all_events",
    `SELECT r."eventId", c."mealType"::text AS meal_type, COUNT(*)::bigint AS redemption_rows
     FROM coupon_redemptions cr
     JOIN coupons c ON c.id = cr."couponId"
     JOIN coupon_recipients r ON r.id = c."recipientId"
     GROUP BY r."eventId", c."mealType"
     ORDER BY r."eventId", meal_type`
  );

  await printQuery(
    client,
    "all_events_redeemed_on_vs_date_utc_to_ist",
    `SELECT r."eventId", COUNT(*)::bigint AS mismatch_rows
     FROM coupon_redemptions cr
     JOIN coupons c ON c.id = cr."couponId"
     JOIN coupon_recipients r ON r.id = c."recipientId"
     WHERE cr."redeemedOn" <>
       (((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date)
     GROUP BY r."eventId"
     ORDER BY r."eventId"`
  );

  await printQuery(
    client,
    "all_events_redeemed_on_vs_date_ist_wall_clock",
    `SELECT r."eventId", COUNT(*)::bigint AS mismatch_rows
     FROM coupon_redemptions cr
     JOIN coupons c ON c.id = cr."couponId"
     JOIN coupon_recipients r ON r.id = c."recipientId"
     WHERE cr."redeemedOn" <> (cr."redeemedAt"::date)
     GROUP BY r."eventId"
     ORDER BY r."eventId"`
  );

  const servingSlotPresent = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'coupon_redemptions'
         AND column_name = 'servingSlot'
     ) AS present`
  );
  const hasServingSlot = Boolean(servingSlotPresent.rows[0]?.present);
  console.log(JSON.stringify({ section: "serving_slot_column_present", value: hasServingSlot }));

  if (hasServingSlot) {
    await printQuery(
      client,
      "all_events_serving_slot_distribution",
      `SELECT r."eventId", cr."servingSlot"::text AS slot, COUNT(*)::bigint AS rows
       FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       JOIN coupon_recipients r ON r.id = c."recipientId"
       GROUP BY r."eventId", cr."servingSlot"
       ORDER BY r."eventId", slot`
    );
  }

  await printQuery(
    client,
    "evt001_coupon_employees",
    `SELECT COUNT(*)::bigint AS employee_rows FROM coupon_employees WHERE "eventId" = 'evt-001'`
  );

  await printQuery(
    client,
    "evt001_snacks_utc_stored_ist_hours",
    `SELECT
       COUNT(*) FILTER (
         WHERE EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 13
       )::bigint AS morning,
       COUNT(*) FILTER (
         WHERE EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 13
           AND EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 15
       )::bigint AS blocked_interval,
       COUNT(*) FILTER (
         WHERE EXTRACT(HOUR FROM ((cr."redeemedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 15
       )::bigint AS afternoon,
       COUNT(*)::bigint AS total_snacks_redemptions
     FROM coupon_redemptions cr
     JOIN coupons c ON c.id = cr."couponId"
     JOIN coupon_recipients r ON r.id = c."recipientId"
     WHERE r."eventId" = 'evt-001' AND c."mealType" = 'SNACKS'`
  );

  await printQuery(
    client,
    "evt001_snacks_ist_stored_wall_clock_hours",
    `SELECT
       COUNT(*) FILTER (WHERE EXTRACT(HOUR FROM cr."redeemedAt") < 13)::bigint AS morning,
       COUNT(*) FILTER (
         WHERE EXTRACT(HOUR FROM cr."redeemedAt") >= 13 AND EXTRACT(HOUR FROM cr."redeemedAt") < 15
       )::bigint AS blocked_interval,
       COUNT(*) FILTER (WHERE EXTRACT(HOUR FROM cr."redeemedAt") >= 15)::bigint AS afternoon,
       COUNT(*)::bigint AS total_snacks_redemptions
     FROM coupon_redemptions cr
     JOIN coupons c ON c.id = cr."couponId"
     JOIN coupon_recipients r ON r.id = c."recipientId"
     WHERE r."eventId" = 'evt-001' AND c."mealType" = 'SNACKS'`
  );

  await printQuery(
    client,
    "global_snack_duplicate_coupon_day_legacy",
    `SELECT COUNT(*)::bigint AS duplicate_coupon_day_groups
     FROM (
       SELECT cr."couponId", cr."redeemedOn", COUNT(*) AS n
       FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       WHERE c."mealType" = 'SNACKS'
       GROUP BY cr."couponId", cr."redeemedOn"
       HAVING COUNT(*) > 1
     ) d`
  );

  if (hasServingSlot) {
    await printQuery(
      client,
      "global_duplicate_coupon_day_slot",
      `SELECT COUNT(*)::bigint AS violation_groups
       FROM (
         SELECT cr."couponId", cr."redeemedOn", cr."servingSlot", COUNT(*) AS n
         FROM coupon_redemptions cr
         GROUP BY cr."couponId", cr."redeemedOn", cr."servingSlot"
         HAVING COUNT(*) > 1
       ) d`
    );

    await printQuery(
      client,
      "evt001_legacy_ambiguous_policy_impact",
      `SELECT COUNT(*)::bigint AS snack_redemptions_in_legacy_ambiguous_slots
       FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."eventId" = 'evt-001' AND c."mealType" = 'SNACKS'
         AND cr."servingSlot" IN ('REFRESHMENT_HISTORICAL_AMBIGUOUS', 'REFRESHMENT_DAILY_LEGACY')`
    );
  }

  await printQuery(
    client,
    "orphan_coupon_recipient_links",
    `SELECT COUNT(*)::bigint AS coupons_without_recipient
     FROM coupons c
     LEFT JOIN coupon_recipients r ON r.id = c."recipientId"
     WHERE r.id IS NULL`
  );

  await printQuery(
    client,
    "orphan_redemption_coupon_links",
    `SELECT COUNT(*)::bigint AS redemptions_without_coupon
     FROM coupon_redemptions cr
     LEFT JOIN coupons c ON c.id = cr."couponId"
     WHERE c.id IS NULL`
  );

  console.log(
    JSON.stringify({
      section: "timestamp_interpretation_note",
      message:
        "redeemedAt/redeemedOn column types are listed above before timestamp comparisons. If UTC-stored and IST wall-clock interpretations diverge materially, production data alone may not prove historical semantics.",
    })
  );

  await client.query("ROLLBACK");
}