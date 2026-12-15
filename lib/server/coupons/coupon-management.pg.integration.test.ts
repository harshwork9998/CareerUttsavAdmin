/**
 * PostgreSQL integration for coupon identity.
 * Uses CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL when it points at the disposable
 * local database career_uttsav_batch1_test. Skips when that variable is unset.
 */
import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function assertDisposableDatabase(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname;
  const database = parsed.pathname.replace(/^\//, "");
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Coupon PostgreSQL tests refuse a non-local database host");
  }
  if (database !== "career_uttsav_batch1_test") {
    throw new Error("Coupon PostgreSQL tests refuse a database other than career_uttsav_batch1_test");
  }
}

if (testUrl) assertDisposableDatabase(testUrl);
const describePg = testUrl ? describe : describe.skip;

const migrationSql = fs.readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261130180000_coupon_management/migration.sql"),
  "utf8"
);

describePg("coupon management (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  async function tablesExist(): Promise<boolean> {
    const result = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'coupon_recipients'
      ) AS exists`
    );
    return Boolean(result.rows[0]?.exists);
  }

  async function insertPartner(id: string): Promise<void> {
    const representatives = [
      {
        eventId: "evt-001",
        count: 2,
        updatedAt: "2026-11-01T00:00:00.000Z",
        representatives: [
          { name: "Asha Rao", designation: "Dean", phone: "+91 9876543210" },
          { name: "Bala", designation: "Rep", phone: "9876543210" },
        ],
      },
    ];
    await client.query(
      `INSERT INTO partners (
        id, name, stage, "primaryContact", "secondaryContact",
        "stageRemarks", meetings, "createdAt", "updatedAt", "portalRepresentatives"
      ) VALUES (
        $1, 'Coupon College', 'Qualified', '{}'::jsonb, '{}'::jsonb,
        '[]'::jsonb, '[]'::jsonb, NOW(), NOW(), $2::jsonb
      )`,
      [id, JSON.stringify(representatives)]
    );
  }

  it("does not rewrite representative submissions when the coupon tables are created", async () => {
    expect(migrationSql.toLowerCase()).not.toContain("portalrepresentatives");
    const ddlOnly = migrationSql.replace(/ON UPDATE CASCADE/gi, "");
    expect(ddlOnly).not.toMatch(/^\s*UPDATE\b/im);
    expect(ddlOnly).not.toMatch(/^\s*DELETE\b/im);
    const id = `coupon-premig-${Date.now()}`;
    const beforeTables = await tablesExist();
    await insertPartner(id);
    try {
      if (!beforeTables) {
        await client.query(migrationSql);
      }
      const row = await client.query<{ reps: { representatives: { name: string }[] }[] }>(
        `SELECT "portalRepresentatives" AS reps FROM partners WHERE id = $1`,
        [id]
      );
      expect(row.rows[0]?.reps[0]?.representatives.map((person) => person.name)).toEqual([
        "Asha Rao",
        "Bala",
      ]);
      expect(await tablesExist()).toBe(true);
    } finally {
      await client.query(`DELETE FROM partners WHERE id = $1`, [id]);
    }
  });

  it("allows one recipient and one coupon per meal, and one redemption per IST date", async () => {
    const mobile = `9${String(Date.now()).slice(-9)}`;
    const recipientId = `coupon-recipient-${mobile}`;
    await client.query("BEGIN");
    try {
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Asha', 'River College', 'representative', 'ZONE_1')`,
        [recipientId, mobile]
      );
      await client.query(
        `INSERT INTO coupons (id, "recipientId", "mealType", token)
         VALUES ($1, $2, 'LUNCH', $3), ($4, $2, 'SNACKS', $5)`,
        [`lunch-${mobile}`, recipientId, `lunch-token-${mobile}`, `snacks-${mobile}`, `snacks-token-${mobile}`]
      );
      await client.query("SAVEPOINT duplicate_recipient");
      await expect(
        client.query(
          `INSERT INTO coupon_recipients (
            id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
          ) VALUES ($1, 'evt-001', $2, 'Other', 'Hill University', 'employee', 'ZONE_2')`,
          [`other-${mobile}`, mobile]
        )
      ).rejects.toMatchObject({ code: "23505" });
      await client.query("ROLLBACK TO SAVEPOINT duplicate_recipient");
      await client.query("SAVEPOINT duplicate_coupon");
      await expect(
        client.query(
          `INSERT INTO coupons (id, "recipientId", "mealType", token)
           VALUES ($1, $2, 'LUNCH', $3)`,
          [`lunch-again-${mobile}`, recipientId, `lunch-again-token-${mobile}`]
        )
      ).rejects.toMatchObject({ code: "23505" });
      await client.query("ROLLBACK TO SAVEPOINT duplicate_coupon");
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
         VALUES ($1, $2, DATE '2026-12-19', NOW(), 'LUNCH')`,
        [`redeem-${mobile}`, `lunch-${mobile}`]
      );
      await client.query("SAVEPOINT duplicate_redemption");
      await expect(
        client.query(
          `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
           VALUES ($1, $2, DATE '2026-12-19', NOW(), 'LUNCH')`,
          [`redeem-again-${mobile}`, `lunch-${mobile}`]
        )
      ).rejects.toMatchObject({ code: "23505" });
      await client.query("ROLLBACK TO SAVEPOINT duplicate_redemption");
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
         VALUES ($1, $2, DATE '2026-12-20', NOW(), 'LUNCH')`,
        [`redeem-next-${mobile}`, `lunch-${mobile}`]
      );
      const status = await client.query<{ deliveryStatus: string }>(
        `SELECT "deliveryStatus"::text AS "deliveryStatus" FROM coupons WHERE id = $1`,
        [`lunch-${mobile}`]
      );
      expect(status.rows[0]?.deliveryStatus).toBe("NOT_SENT");
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("lets exactly one of two concurrent recipient inserts succeed", async () => {
    const mobile = `8${String(Date.now()).slice(-9)}`;
    const other = new Client({ connectionString: testUrl });
    await other.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Asha', 'River College', 'representative', 'ZONE_1')`,
        [`winner-${mobile}`, mobile]
      );
      const competing = other.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Bala', 'Hill University', 'employee', 'ZONE_2')`,
        [`loser-${mobile}`, mobile]
      );
      await client.query("COMMIT");
      await expect(competing).rejects.toMatchObject({ code: "23505" });
      const count = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM coupon_recipients WHERE "mobileLast10" = $1`,
        [mobile]
      );
      expect(count.rows[0]?.count).toBe("1");
      const winner = await client.query<{ name: string }>(
        `SELECT "recipientName" AS name FROM coupon_recipients WHERE "mobileLast10" = $1`,
        [mobile]
      );
      expect(winner.rows[0]?.name).toBe("Asha");
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      await client.query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [mobile]);
      await other.end();
    }
  });

  it("does not move a coupon pair when an employee mobile number changes", async () => {
    const original = `7${String(Date.now()).slice(-9)}`;
    const next = `6${String(original).slice(-9)}`;
    const employeeId = `employee-${original}`;
    const recipientId = `recipient-${original}`;
    await client.query(
      `INSERT INTO coupon_employees (
        id, "eventId", name, designation, institution, "mobileNumber", "mobileLast10", "updatedAt"
      ) VALUES ($1, 'evt-001', 'Asha', 'Dean', 'River College', $2, $2, NOW())`,
      [employeeId, original]
    );
    await client.query(
      `INSERT INTO coupon_recipients (
        id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "sourceEmployeeId", "foodZone"
      ) VALUES ($1, 'evt-001', $2, 'Asha', 'River College', 'employee', $3, 'ZONE_2')`,
      [recipientId, original, employeeId]
    );
    await client.query(
      `INSERT INTO coupons (id, "recipientId", "mealType", token)
       VALUES ($1, $2, 'LUNCH', $3), ($4, $2, 'SNACKS', $5)`,
      [
        `lunch-${original}`,
        recipientId,
        `token-lunch-${original}`,
        `snacks-${original}`,
        `token-snacks-${original}`,
      ]
    );
    await client.query(
      `UPDATE coupon_employees
       SET "mobileNumber" = $2, "mobileLast10" = $2, name = 'Asha Edited'
       WHERE id = $1`,
      [employeeId, next]
    );
    const recipient = await client.query<{ mobile: string; token: string }>(
      `SELECT r."mobileLast10" AS mobile, c.token
       FROM coupon_recipients r
       JOIN coupons c ON c."recipientId" = r.id AND c."mealType" = 'LUNCH'
       WHERE r.id = $1`,
      [recipientId]
    );
    expect(recipient.rows[0]).toEqual({ mobile: original, token: `token-lunch-${original}` });
    const moved = await client.query(
      `SELECT id FROM coupon_recipients WHERE "mobileLast10" = $1`,
      [next]
    );
    expect(moved.rowCount).toBe(0);
    await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
    await client.query(`DELETE FROM coupon_employees WHERE id = $1`, [employeeId]);
  });
});
