/**
 * Exercises production preflight diagnostic SQL on authorised replay DB only.
 */
import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import {
  loadPendingMigrationChecksums,
  loadProductionBaselineMigrationNames,
  runCouponReleasePreflightDiagnostics,
} from "@/lib/server/coupons/coupon-release-preflight";

const replayUrl = process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim();
const describeReplay = replayUrl ? describe : describe.skip;

describeReplay("coupon release preflight diagnostics (replay PostgreSQL)", () => {
  let client: Client;

  beforeAll(() => {
    const pgEnv = path.join(process.cwd(), ".env.pg.test.local");
    if (fs.existsSync(pgEnv)) loadEnv({ path: pgEnv });
    const url = process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim();
    if (!url) throw new Error("CAREER_UTTSAV_COUPON_REPLAY_PG_URL required");
    const parsed = new URL(url);
    expect(["localhost", "127.0.0.1"]).toContain(parsed.hostname.toLowerCase());
    expect(parsed.pathname.replace(/^\//, "")).toBe("career_uttsav_coupon_migrate_replay");
  });

  beforeAll(async () => {
    client = new Client({ connectionString: replayUrl });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  it("runs full diagnostic transaction without error on replay DB", async () => {
    await expect(
      runCouponReleasePreflightDiagnostics(client, {
        fileChecksums: loadPendingMigrationChecksums(),
      })
    ).resolves.toBeUndefined();
  });

  it("reports 34 baseline+release migrations on replay (post-replay state)", async () => {
    const baseline = loadProductionBaselineMigrationNames();
    expect(baseline.length).toBe(31);
    const applied = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL`
    );
    expect(applied.rows[0]?.n).toBe(34);
  });
});