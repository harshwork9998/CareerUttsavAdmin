/**
 * Read-only food coupon release preflight (aggregate counts only).
 *
 * On EC2:
 *   cd /var/www/careeruttsav/admin
 *   ./node_modules/.bin/tsx scripts/production-coupon-release-preflight.ts
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseEnvFile } from "dotenv";
import pg from "pg";

import {
  loadPendingMigrationChecksums,
  runCouponReleasePreflightDiagnostics,
  sanitizeDiagnosticError,
} from "@/lib/server/coupons/coupon-release-preflight";
import { assertCareerUttsavProductionDatabaseUrl } from "@/lib/server/production-database-guard";

const STATEMENT_TIMEOUT_MS = 120_000;
const LOCK_TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 15_000;

async function main(): Promise<void> {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found — run from Admin production tree");
  }
  const connectionString = parseEnvFile(fs.readFileSync(envPath)).DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL missing in .env.local");
  }

  const parsed = assertCareerUttsavProductionDatabaseUrl(connectionString);
  const fileChecksums = loadPendingMigrationChecksums();

  console.log("career_uttsav_coupon_release_preflight=starting");
  console.log(
    JSON.stringify({
      hostname: parsed.hostname,
      port: parsed.port,
      database: parsed.database,
      supabaseProjectFingerprintVerified: true,
      pendingMigrationFileChecksums: fileChecksums,
    })
  );

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });

  try {
    await client.connect();
    const sessionDb = await client.query<{ database_name: string }>(
      `SELECT current_database() AS database_name`
    );
    const connectedAs = sessionDb.rows[0]?.database_name;
    if (connectedAs !== parsed.database) {
      throw new Error(
        `Database session mismatch: expected ${parsed.database}, connected as ${connectedAs ?? "?"}`
      );
    }
    console.log(JSON.stringify({ section: "post_connect_database_verified", database: connectedAs }));

    await client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
    await client.query(`SET lock_timeout = ${LOCK_TIMEOUT_MS}`);

    await runCouponReleasePreflightDiagnostics(client, { fileChecksums });
    console.log("\ncareer_uttsav_coupon_release_preflight=complete (rolled back, read-only)");
  } catch (error) {
    console.error(sanitizeDiagnosticError(error, connectionString));
    process.exit(1);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});