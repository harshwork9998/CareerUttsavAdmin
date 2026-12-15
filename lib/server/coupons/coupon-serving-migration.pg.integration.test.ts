/**
 * Validates migration IST hour extraction and legacy-slot redemption policy on disposable PG.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";
import type { FoodRedemptionStore } from "@/lib/server/coupons/redeem";
import type { CouponRedemptionServingSlot } from "@/lib/coupons/redemption-serving";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();
const describePg = testUrl ? describe : describe.skip;

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, "");
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Migration PG tests refuse a non-local database host");
  }
  if (database !== "career_uttsav_batch1_test") {
    throw new Error("Migration PG tests refuse a database other than career_uttsav_batch1_test");
  }
}
if (testUrl) assertDisposable(testUrl);

function pgStore(client: Client): FoodRedemptionStore {
  return {
    async findByToken(token) {
      const row = await client.query<{
        id: string;
        mealType: "LUNCH" | "SNACKS";
        recipientName: string;
        designation: string | null;
        institution: string;
      }>(
        `SELECT c.id, c."mealType", r."recipientName", r.designation, r.institution,
                r."foodZone"::text AS "recipientZone"
         FROM coupons c
         JOIN coupon_recipients r ON r.id = c."recipientId"
         WHERE c.token = $1`,
        [token]
      );
      const found = row.rows[0] as (typeof row.rows)[0] & { recipientZone?: "ZONE_1" | "ZONE_2" };
      if (!found?.recipientZone) return null;
      return {
        id: found.id,
        mealType: found.mealType,
        recipientName: found.recipientName,
        designation: found.designation,
        institution: found.institution,
        recipientZone: found.recipientZone,
      };
    },
    async insertRedemption(input) {
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
         VALUES ($1, $2, $3::date, $4, $5)`,
        [randomUUID(), input.couponId, input.redemptionDate, input.redeemedAt, input.servingSlot]
      );
      return { ok: true };
    },
    async listRedemptionsForDate(couponId, redemptionDate) {
      const row = await client.query<{ servingSlot: string; redeemedAt: Date }>(
        `SELECT "servingSlot", "redeemedAt" FROM coupon_redemptions
         WHERE "couponId" = $1 AND "redeemedOn" = $2::date`,
        [couponId, redemptionDate]
      );
      return row.rows.map((entry) => ({
        servingSlot: entry.servingSlot as CouponRedemptionServingSlot,
        redeemedAt: entry.redeemedAt,
      }));
    },
  };
}

describePg("coupon serving slot migration (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const db = await client.query<{ name: string }>(`SELECT current_database() AS name`);
    expect(db.rows[0]?.name).toBe("career_uttsav_batch1_test");
    const type = await client.query<{ data_type: string }>(
      `SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'coupon_redemptions' AND column_name = 'redeemedAt'`
    );
    expect(type.rows[0]?.data_type).toBeTruthy();
  });

  afterAll(async () => {
    await client?.end();
  });

  it("classifies IST hours the same way as migration backfill rules", async () => {
    const rows = await client.query<{ label: string; hour: string }>(`
      SELECT label,
        EXTRACT(HOUR FROM ((naive AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'))::text AS hour
      FROM (VALUES
        ('morning', TIMESTAMP '2026-12-19 07:29:00'),
        ('blocked', TIMESTAMP '2026-12-19 07:30:00'),
        ('afternoon', TIMESTAMP '2026-12-19 09:30:00')
      ) AS t(label, naive)
    `);
    const byLabel = Object.fromEntries(rows.rows.map((r) => [r.label, Number(r.hour)]));
    expect(byLabel.morning).toBe(12);
    expect(byLabel.blocked).toBe(13);
    expect(byLabel.afternoon).toBe(15);
  });

  it("blocks new refreshment redemptions when legacy ambiguous slot exists for that IST day", async () => {
    const token = `pg-legacy-${randomUUID().replace(/-/g, "")}`;
    const recipientId = randomUUID();
    const couponId = randomUUID();
    const redemptionDate = "2026-12-20";
    try {
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Legacy', 'River College', 'representative', 'ZONE_1')`,
        [recipientId, `8${String(Date.now()).slice(-9)}`]
      );
      await client.query(
        `INSERT INTO coupons (id, "recipientId", "mealType", token) VALUES ($1, $2, 'SNACKS', $3)`,
        [couponId, recipientId, token]
      );
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
         VALUES ($1, $2, $3::date, $4, 'REFRESHMENT_HISTORICAL_AMBIGUOUS')`,
        [
          randomUUID(),
          couponId,
          redemptionDate,
          new Date("2026-12-20T08:00:00.000Z"),
        ]
      );
      const morning = await redeemFoodCoupon(
        {
          qrPayload: foodCouponQrPayload(token),
          operatorId: "op-1",
          now: new Date("2026-12-20T06:00:00.000Z"),
        },
        pgStore(client),
        "ZONE_1"
      );
      expect(morning.outcome).toBe("already_redeemed");
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
    }
  });
});