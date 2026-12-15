/**
 * Concurrent redemption against the disposable database when
 * CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL points at career_uttsav_batch1_test.
 * Skips when that variable is unset. Does not read K2Fi or Supabase settings.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import type { CouponRedemptionServingSlot } from "@/lib/coupons/redemption-serving";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { attendanceDateForStorage } from "@/lib/registration-attendance";
import { redeemFoodCoupon, type FoodRedemptionStore } from "@/lib/server/coupons/redeem";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, "");
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Food redemption tests refuse a non-local database host");
  }
  if (database !== "career_uttsav_batch1_test") {
    throw new Error("Food redemption tests refuse a database other than career_uttsav_batch1_test");
  }
}

if (testUrl) assertDisposable(testUrl);
const describePg = testUrl ? describe : describe.skip;

function pgStore(client: Client): FoodRedemptionStore {
  return {
    async findByToken(token) {
      const row = await client.query<{
        id: string;
        mealType: "LUNCH" | "SNACKS";
        recipientName: string;
        designation: string | null;
        institution: string;
        recipientZone: "ZONE_1" | "ZONE_2";
      }>(
        `SELECT c.id, c."mealType", r."recipientName", r.designation, r.institution,
                r."foodZone"::text AS "recipientZone"
         FROM coupons c
         JOIN coupon_recipients r ON r.id = c."recipientId"
         WHERE c.token = $1`,
        [token]
      );
      const found = row.rows[0];
      if (!found) return null;
      return {
        ...found,
        recipientZone: found.recipientZone,
      };
    },
    async insertRedemption(input) {
      try {
        await client.query(
          `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
           VALUES ($1, $2, $3::date, $4, $5)`,
          [
            randomUUID(),
            input.couponId,
            input.redemptionDate,
            input.redeemedAt,
            input.servingSlot,
          ]
        );
        return { ok: true };
      } catch (error) {
        if (typeof error === "object" && error && "code" in error && error.code === "23505") {
          return { conflict: true };
        }
        throw error;
      }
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

async function seedCoupon(
  client: Client,
  mealType: "LUNCH" | "SNACKS",
  token: string
): Promise<{ recipientId: string; couponId: string }> {
  const recipientId = randomUUID();
  const couponId = randomUUID();
  await client.query(
    `INSERT INTO coupon_recipients (
      id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "foodZone"
    ) VALUES ($1, 'evt-001', $2, 'Asha', 'River College', 'representative', 'ZONE_1')`,
    [recipientId, `9${String(Date.now()).slice(-9)}${Math.floor(Math.random() * 9)}`]
  );
  await client.query(
    `INSERT INTO coupons (id, "recipientId", "mealType", token)
     VALUES ($1, $2, $3, $4)`,
    [couponId, recipientId, mealType, token]
  );
  return { recipientId, couponId };
}

describePg("food coupon redemption (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const table = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'coupon_redemptions'
      ) AS exists`
    );
    if (!table.rows[0]?.exists) {
      throw new Error("coupon_redemptions is missing on the disposable database");
    }
    const column = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'coupon_redemptions' AND column_name = 'servingSlot'
      ) AS exists`
    );
    if (!column.rows[0]?.exists) {
      throw new Error(
        "servingSlot column is missing — apply migration 20261210180000_coupon_refreshment_serving_slots on career_uttsav_batch1_test"
      );
    }
    const db = await client.query<{ name: string }>(`SELECT current_database() AS name`);
    expect(db.rows[0]?.name).toBe("career_uttsav_batch1_test");
  });

  afterAll(async () => {
    await client?.end();
  });

  it("lets the redemption service accept exactly one of two simultaneous lunch scans", async () => {
    const token = `pg-lunch-${randomUUID().replace(/-/g, "")}`;
    const { recipientId, couponId } = await seedCoupon(client, "LUNCH", token);
    const other = new Client({ connectionString: testUrl });
    await other.connect();
    try {
      const now = new Date("2026-12-19T04:00:00.000Z");
      const payload = foodCouponQrPayload(token);
      const [left, right] = await Promise.all([
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, pgStore(client), "ZONE_1"),
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, pgStore(other), "ZONE_1"),
      ]);
      const outcomes = [left.outcome, right.outcome].sort();
      expect(outcomes).toEqual(["already_redeemed", "redeemed"]);
      const count = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM coupon_redemptions WHERE "couponId" = $1`,
        [couponId]
      );
      expect(count.rows[0]?.count).toBe("1");
      expect(attendanceDateForStorage("2026-12-19")).toBeInstanceOf(Date);
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
      await other.end();
    }
  });

  it("lets exactly one of two simultaneous morning refreshment scans succeed", async () => {
    const token = `pg-snacks-am-${randomUUID().replace(/-/g, "")}`;
    const { recipientId, couponId } = await seedCoupon(client, "SNACKS", token);
    const other = new Client({ connectionString: testUrl });
    await other.connect();
    try {
      const now = new Date("2026-12-19T06:00:00.000Z");
      const payload = foodCouponQrPayload(token);
      const [left, right] = await Promise.all([
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, pgStore(client), "ZONE_1"),
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, pgStore(other), "ZONE_1"),
      ]);
      const outcomes = [left.outcome, right.outcome].sort();
      expect(outcomes).toEqual(["already_redeemed", "redeemed"]);
      const count = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM coupon_redemptions WHERE "couponId" = $1`,
        [couponId]
      );
      expect(count.rows[0]?.count).toBe("1");
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
      await other.end();
    }
  });

  it("allows separate morning and afternoon refreshment redemptions on the same IST day", async () => {
    const token = `pg-snacks-both-${randomUUID().replace(/-/g, "")}`;
    const { recipientId } = await seedCoupon(client, "SNACKS", token);
    try {
      const morning = await redeemFoodCoupon(
        {
          qrPayload: foodCouponQrPayload(token),
          operatorId: "op-1",
          now: new Date("2026-12-19T06:00:00.000Z"),
        },
        pgStore(client),
        "ZONE_1"
      );
      const afternoon = await redeemFoodCoupon(
        {
          qrPayload: foodCouponQrPayload(token),
          operatorId: "op-1",
          now: new Date("2026-12-19T10:30:00.000Z"),
        },
        pgStore(client),
        "ZONE_1"
      );
      expect(morning.outcome).toBe("redeemed");
      expect(afternoon.outcome).toBe("redeemed");
      if (morning.outcome === "redeemed" && afternoon.outcome === "redeemed") {
        expect(morning.serving).toBe("REFRESHMENT_FIRST");
        expect(afternoon.serving).toBe("REFRESHMENT_SECOND");
      }
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE id = $1`, [recipientId]);
    }
  });
});