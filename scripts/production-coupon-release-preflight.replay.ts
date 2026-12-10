/**
 * Test-only entrypoint: run coupon release preflight diagnostics on
 * career_uttsav_coupon_migrate_replay (loopback). Does NOT use production fingerprint guard.
 *
 *   npx tsx scripts/production-coupon-release-preflight.replay.ts
 */
import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

import {
  loadPendingMigrationChecksums,
  runCouponReleasePreflightDiagnostics,
  sanitizeDiagnosticError,
} from "@/lib/server/coupons/coupon-release-preflight";

const REPLAY_DB = "career_uttsav_coupon_migrate_replay";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);

function assertReplayUrl(connectionString: string): void {
  const parsed = new URL(connectionString);
  if (!LOOPBACK.has(parsed.hostname.toLowerCase())) {
    throw new Error("Replay preflight refuses non-loopback host");
  }
  const db = parsed.pathname.replace(/^\//, "").toLowerCase();
  if (db !== REPLAY_DB) {
    throw new Error(`Replay preflight requires database ${REPLAY_DB}`);
  }
}

async function main(): Promise<void> {
  const envPath = path.join(process.cwd(), ".env.pg.test.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.pg.test.local not found");
  }
  loadEnv({ path: envPath });
  const connectionString = process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim();
  if (!connectionString) {
    throw new Error("CAREER_UTTSAV_COUPON_REPLAY_PG_URL missing");
  }
  assertReplayUrl(connectionString);

  const fileChecksums = loadPendingMigrationChecksums();
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  try {
    await client.connect();
    const connectedAs = (
      await client.query<{ database_name: string }>(`SELECT current_database() AS database_name`)
    ).rows[0]?.database_name;
    if (connectedAs !== REPLAY_DB) {
      throw new Error(`Expected database ${REPLAY_DB}, got ${connectedAs ?? "?"}`);
    }
    await client.query("SET statement_timeout = 120000");
    await client.query("SET lock_timeout = 15000");
    await runCouponReleasePreflightDiagnostics(client, { fileChecksums });
    console.log("coupon_release_preflight_replay=complete");
  } catch (error) {
    console.error(sanitizeDiagnosticError(error, connectionString));
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();