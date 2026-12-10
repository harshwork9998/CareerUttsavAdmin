#!/usr/bin/env node
/**
 * Clean coupon migration replay — career_uttsav_coupon_migrate_replay (loopback only).
 * Does not touch career_uttsav_batch1_test.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";

import { seedCouponMigrationReplayFixtures } from "./coupon-migration-replay-seed-fixtures.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const adminRoot = path.join(__dirname, "..");
const REPLAY_DB = "career_uttsav_coupon_migrate_replay";
const BATCH1_DB = "career_uttsav_batch1_test";
const BASELINE_COMMIT = "151a60766de37966f2c992dfc2a3956450a063e4";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);
const BASELINE_CONFIG = path.join(adminRoot, "prisma.config.replay-baseline.ts");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function loadLoopbackBaseUrl() {
  const pgTest = path.join(adminRoot, ".env.pg.test.local");
  if (!fs.existsSync(pgTest)) {
    fail(".env.pg.test.local missing — need loopback credentials template");
  }
  loadEnv({ path: pgTest });
  const base =
    process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim() ||
    process.env.DATABASE_URL?.trim();
  if (!base) fail("No loopback URL in .env.pg.test.local");
  if (base.includes("supabase") || base.includes("pooler.supabase")) {
    fail("Refusing Supabase URL");
  }
  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    fail("Cannot parse loopback URL");
  }
  if (!LOOPBACK.has(parsed.hostname.toLowerCase())) {
    fail("Refusing non-loopback PostgreSQL host");
  }
  if (parsed.pathname.replace(/^\//, "").toLowerCase() === BATCH1_DB) {
    // expected source template
  }
  return parsed;
}

function replayUrl(parsed) {
  const url = new URL(parsed);
  url.pathname = `/${REPLAY_DB}`;
  url.search = "";
  return url.toString();
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: options.cwd ?? adminRoot,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    fail(`Command failed: ${cmd} ${args.join(" ")}`);
  }
  return result.stdout;
}

async function ensureEmptyReplayDatabase(maintenanceUrl, replayConnectionString) {
  const pool = new pg.Pool({ connectionString: maintenanceUrl, connectionTimeoutMillis: 10_000 });
  const exists = await pool.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [REPLAY_DB]);
  if (exists.rowCount === 0) {
    await pool.query(`CREATE DATABASE ${REPLAY_DB}`);
    console.log(JSON.stringify({ created_database: REPLAY_DB }));
  } else {
    const probe = new pg.Client({ connectionString: replayConnectionString });
    await probe.connect();
    const tables = await probe.query(`
      SELECT COUNT(*)::int AS n FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const migrations = await probe.query(`SELECT COUNT(*)::int AS n FROM _prisma_migrations`).catch(
      () => ({ rows: [{ n: 0 }] })
    );
    const fixtureRows = await probe
      .query(`SELECT COUNT(*)::int AS n FROM coupon_employees WHERE id LIKE 'replay-fixture-%'`)
      .catch(() => ({ rows: [{ n: 0 }] }));
    const publicTables = tables.rows[0]?.n ?? 0;
    const migCount = migrations.rows[0]?.n ?? 0;
    const fixtures = fixtureRows.rows[0]?.n ?? 0;
    await probe.end();

    if (publicTables > 0 && migCount > 0 && fixtures === 0) {
      fail(
        `Refusing: database ${REPLAY_DB} exists with ${publicTables} tables and ${migCount} migrations but no replay-fixture rows (possible unrelated data)`
      );
    }
    if (publicTables === 0 && migCount === 0) {
      console.log(JSON.stringify({ existing_empty_replay_database: true }));
    } else {
      console.log(
        JSON.stringify({ existing_replay_database: true, publicTables, migrations: migCount, fixtures })
      );
    }
  }
  await pool.end();
}

async function countMigrations(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const row = await client.query(
    `SELECT COUNT(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL`
  );
  const name = await client.query(`SELECT current_database() AS n`);
  await client.end();
  return { count: row.rows[0]?.n ?? 0, database: name.rows[0]?.n };
}

async function main() {
  const parsed = loadLoopbackBaseUrl();
  const maintenance = new URL(parsed);
  maintenance.pathname = "/postgres";
  const replay = replayUrl(parsed);

  console.log(
    JSON.stringify({
      isolation: {
        host: parsed.hostname,
        port: parsed.port || "5432",
        database: REPLAY_DB,
        loopback: true,
        batch1_untouched: true,
      },
    })
  );

  await ensureEmptyReplayDatabase(maintenance.toString(), replay);

  const baselineMigrationsDir = path.join(adminRoot, "scripts/replay-baseline-151a607/prisma/migrations");
  if (!fs.existsSync(baselineMigrationsDir)) {
    fail(
      "Missing scripts/replay-baseline-151a607 — run: git archive -o scripts/replay-baseline-151a607.zip 151a607 prisma && expand archive"
    );
  }

  const baselineBefore = await countMigrations(replay).catch(() => ({ count: 0, database: REPLAY_DB }));
  if (baselineBefore.count < 31) {
    run("npx", ["prisma", "migrate", "deploy", "--config", BASELINE_CONFIG], {
      cwd: adminRoot,
      env: { DATABASE_URL: replay, PATH: process.env.PATH },
    });
  }

  const afterBaseline = await countMigrations(replay);
  console.log(JSON.stringify({ baseline_migrations_applied: afterBaseline.count }));
  if (afterBaseline.count !== 31) {
    fail(`Expected 31 baseline migrations, got ${afterBaseline.count}`);
  }

  const seedClient = new pg.Client({ connectionString: replay });
  await seedClient.connect();
  const col = await seedClient.query(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'coupon_redemptions' AND column_name = 'servingSlot'
    ) AS exists
  `);
  if (col.rows[0]?.exists) {
    fail("servingSlot already present before fixture seed — replay DB state unexpected");
  }
  await seedCouponMigrationReplayFixtures(seedClient);
  const fixtureCount = await seedClient.query(
    `SELECT COUNT(*)::int AS n FROM coupon_redemptions WHERE id LIKE 'replay-fixture-%'`
  );
  await seedClient.end();
  console.log(JSON.stringify({ fixture_redemption_rows: fixtureCount.rows[0]?.n }));

  run("npx", ["prisma", "migrate", "deploy"], {
    cwd: adminRoot,
    env: { DATABASE_URL: replay, PATH: process.env.PATH },
  });

  const afterAll = await countMigrations(replay);
  console.log(JSON.stringify({ final_migrations_applied: afterAll.count }));
  if (afterAll.count !== 34) {
    fail(`Expected 34 migrations, got ${afterAll.count}`);
  }

  run("node", ["scripts/verify-migration-ledger-checksums.mjs"], {
    cwd: adminRoot,
    env: { CAREER_UTTSAV_COUPON_REPLAY_PG_URL: replay, PATH: process.env.PATH },
  });

  run("npx", ["prisma", "validate"], { cwd: adminRoot, env: { DATABASE_URL: replay } });

  const envLocal = path.join(adminRoot, ".env.pg.test.local");
  const prior = fs.readFileSync(envLocal, "utf8");
  const line = `CAREER_UTTSAV_COUPON_REPLAY_PG_URL=${replay}`;
  if (!prior.includes("CAREER_UTTSAV_COUPON_REPLAY_PG_URL=")) {
    fs.appendFileSync(envLocal, `\n${line}\n`);
  }
  console.log("replay_complete=true");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});