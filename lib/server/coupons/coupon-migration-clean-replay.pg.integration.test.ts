/**
 * Clean migration replay verification on career_uttsav_coupon_migrate_replay only.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const replayUrl = process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim();
const describeReplay = replayUrl ? describe : describe.skip;

const FIXTURE = {
  employeeId: "replay-fixture-employee-001",
  lunchToken: "replayFixtureLunchTokenABCDEFGHIJK",
  snacksToken: "replayFixtureSnacksTokenABCDEFGH",
  repLunchToken: "replayFixtureRepLunchTokenABCDEFG",
  redemptionIds: {
    lunch: "replay-fixture-redemption-lunch-001",
    snacksMorning: "replay-fixture-redemption-snacks-am-001",
    snacksAmbiguous: "replay-fixture-redemption-snacks-ambig-001",
    snacksAfternoon: "replay-fixture-redemption-snacks-pm-001",
  },
};

function migrationChecksum(sql: string): string {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

function assertReplayDatabase(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Replay tests refuse non-loopback host");
  }
  const db = parsed.pathname.replace(/^\//, "").toLowerCase();
  if (db !== "career_uttsav_coupon_migrate_replay") {
    throw new Error("Replay tests require database career_uttsav_coupon_migrate_replay");
  }
}

describeReplay("coupon migration clean replay (PostgreSQL)", () => {
  let client: Client;

  beforeAll(() => {
    assertReplayDatabase(replayUrl!);
  });

  beforeAll(async () => {
    client = new Client({ connectionString: replayUrl });
    await client.connect();
    const db = await client.query<{ name: string }>(`SELECT current_database() AS name`);
    expect(db.rows[0]?.name).toBe("career_uttsav_coupon_migrate_replay");
  });

  afterAll(async () => {
    await client?.end();
  });

  it("has 38 applied migrations with ledger checksums matching all migration files", async () => {
    const applied = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL`
    );
    expect(applied.rows[0]?.n).toBe(38);

    const dirs = readdirSync(join(process.cwd(), "prisma/migrations"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(dirs.length).toBe(38);

    for (const name of dirs) {
      const sql = readFileSync(join(process.cwd(), "prisma/migrations", name, "migration.sql"), "utf8");
      const expected = migrationChecksum(sql);
      const row = await client.query<{ checksum: string }>(
        `SELECT checksum FROM _prisma_migrations WHERE migration_name = $1`,
        [name]
      );
      expect(row.rows[0]?.checksum, name).toBe(expected);
    }
  });

  it("preserves historical redemption rows, tokens and timestamps after migrations", async () => {
    const tokens = await client.query<{ token: string }>(
      `SELECT token FROM coupons WHERE id LIKE 'replay-fixture-%' ORDER BY token`
    );
    expect(tokens.rows.map((r) => r.token).sort()).toEqual(
      [FIXTURE.lunchToken, FIXTURE.repLunchToken, FIXTURE.snacksToken].sort()
    );

    const redemptionCount = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM coupon_redemptions WHERE id LIKE 'replay-fixture-%'`
    );
    expect(redemptionCount.rows[0]?.n).toBe(4);

    const lunch = await client.query<{ redeemed_at_text: string }>(
      `SELECT to_char("redeemedAt", 'YYYY-MM-DD HH24:MI:SS') AS redeemed_at_text
       FROM coupon_redemptions WHERE id = $1`,
      [FIXTURE.redemptionIds.lunch]
    );
    expect(lunch.rows[0]?.redeemed_at_text).toBe("2026-12-19 06:00:00");
  });

  it("assigns IST serving slots including boundaries and ambiguous historical snacks", async () => {
    const slots = await client.query<{ id: string; slot: string }>(
      `SELECT id, "servingSlot"::text AS slot FROM coupon_redemptions
       WHERE id LIKE 'replay-fixture-redemption-%'
       ORDER BY id`
    );
    const byId = Object.fromEntries(slots.rows.map((r) => [r.id, r.slot]));
    expect(byId[FIXTURE.redemptionIds.lunch]).toBe("LUNCH");
    expect(byId[FIXTURE.redemptionIds.snacksMorning]).toBe("REFRESHMENT_MORNING");
    expect(byId[FIXTURE.redemptionIds.snacksAmbiguous]).toBe("REFRESHMENT_HISTORICAL_AMBIGUOUS");
    expect(byId[FIXTURE.redemptionIds.snacksAfternoon]).toBe("REFRESHMENT_AFTERNOON");

    const boundary = await client.query<{ slot: string }>(
      `SELECT CASE
         WHEN EXTRACT(HOUR FROM (($1::timestamp AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) < 13
           THEN 'REFRESHMENT_MORNING'
         WHEN EXTRACT(HOUR FROM (($1::timestamp AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')) >= 15
           THEN 'REFRESHMENT_AFTERNOON'
         ELSE 'REFRESHMENT_HISTORICAL_AMBIGUOUS'
       END AS slot`,
      ["2026-12-19 09:29:59"]
    );
    expect(boundary.rows[0]?.slot).toBe("REFRESHMENT_HISTORICAL_AMBIGUOUS");
  });

  it("exposes employee soft-delete and coupon revocation schema", async () => {
    const cols = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public'
         AND (
           (table_name = 'coupon_employees' AND column_name = 'deletedAt')
           OR (table_name = 'coupons' AND column_name = 'revokedAt')
         )
       ORDER BY column_name`
    );
    expect(cols.rows.map((r) => r.column_name).sort()).toEqual(["deletedAt", "revokedAt"]);
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = 'coupon_employees_eventId_mobileLast10_active_key'`
    );
    expect(indexes.rows.length).toBe(1);
  });

  it("preserves employee ownership row for fixture employee", async () => {
    const employee = await client.query<{ id: string; deletedAt: Date | null }>(
      `SELECT id, "deletedAt" FROM coupon_employees WHERE id = $1`,
      [FIXTURE.employeeId]
    );
    expect(employee.rows[0]?.id).toBe(FIXTURE.employeeId);
    expect(employee.rows[0]?.deletedAt).toBeNull();
    const rep = await client.query<{ sourceKind: string }>(
      `SELECT "sourceKind" FROM coupon_recipients WHERE id = 'replay-fixture-recipient-rep-001'`
    );
    expect(rep.rows[0]?.sourceKind).toBe("representative");
  });

  it("enforces unique (couponId, redeemedOn, servingSlot)", async () => {
    const recipientId = randomUUID();
    const couponId = randomUUID();
    const mobile = `5${String(Date.now()).slice(-9)}`;
    try {
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Unique', 'CU', 'representative', 'ZONE_1')`,
        [recipientId, mobile]
      );
      await client.query(
        `INSERT INTO coupons (id, "recipientId", "mealType", token)
         VALUES ($1, $2, 'LUNCH', $3)`,
        [couponId, recipientId, `replay-lunch-${randomUUID()}`]
      );
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
         VALUES ($1, $2, '2026-12-19', NOW(), 'LUNCH')`,
        [randomUUID(), couponId]
      );
      await expect(
        client.query(
          `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
           VALUES ($1, $2, '2026-12-19', NOW(), 'LUNCH')`,
          [randomUUID(), couponId]
        )
      ).rejects.toThrow();
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
    }
  });
});