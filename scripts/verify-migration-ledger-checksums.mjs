#!/usr/bin/env node
/**
 * Compare all prisma/migrations/*.sql checksums to _prisma_migrations ledger.
 * Usage: node scripts/verify-migration-ledger-checksums.mjs
 * Env: DATABASE_URL or CAREER_UTTSAV_COUPON_REPLAY_PG_URL (loopback replay DB only when using replay var).
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);
const REPLAY_DB = "career_uttsav_coupon_migrate_replay";
const BATCH1_DB = "career_uttsav_batch1_test";

function prismaChecksum(sql) {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

function migrationDirs(root) {
  return readdirSync(join(root, "prisma/migrations"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

const replayMode = Boolean(process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim());
const url = (
  replayMode ? process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL : process.env.DATABASE_URL
)?.trim();

if (!url) {
  console.error("DATABASE_URL or CAREER_UTTSAV_COUPON_REPLAY_PG_URL required");
  process.exit(1);
}

const parsed = new URL(url);
const host = parsed.hostname.toLowerCase();
if (!LOOPBACK.has(host)) {
  console.error("Refusing non-loopback host");
  process.exit(1);
}
const dbName = parsed.pathname.replace(/^\//, "").toLowerCase();
if (replayMode && dbName !== REPLAY_DB) {
  console.error(`Replay mode requires database ${REPLAY_DB}`);
  process.exit(1);
}
if (!replayMode && dbName === BATCH1_DB) {
  // allowed for batch1 script compatibility
}

const client = new Client({ connectionString: url });
await client.connect();
const db = await client.query(`SELECT current_database() AS name`);
console.log(
  JSON.stringify({
    database: db.rows[0]?.name,
    host: parsed.hostname,
    port: parsed.port || "5432",
  })
);

const dirs = migrationDirs(process.cwd());
let mismatches = 0;
let missingLedger = 0;

for (const dir of dirs) {
  const sql = readFileSync(join(process.cwd(), "prisma/migrations", dir, "migration.sql"), "utf8");
  const fileChecksum = prismaChecksum(sql);
  const row = await client.query(
    `SELECT checksum, finished_at IS NOT NULL AS applied FROM _prisma_migrations WHERE migration_name = $1`,
    [dir]
  );
  const ledger = row.rows[0];
  const match = ledger?.checksum === fileChecksum;
  if (!ledger) missingLedger += 1;
  if (!match) mismatches += 1;
  console.log(
    JSON.stringify({
      migration_name: dir,
      fileChecksum,
      ledgerChecksum: ledger?.checksum ?? null,
      applied: ledger?.applied ?? false,
      match,
    })
  );
}

await client.end();
console.log(
  JSON.stringify({
    migration_file_count: dirs.length,
    mismatches,
    missing_ledger_entries: missingLedger,
    ok: mismatches === 0 && missingLedger === 0,
  })
);
process.exit(mismatches === 0 && missingLedger === 0 ? 0 : 1);