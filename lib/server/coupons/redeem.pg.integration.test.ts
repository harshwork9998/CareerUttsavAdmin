/**
 * Concurrent redemption against the disposable database when
 * CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL points at career_uttsav_batch1_test.
 * Skips when that variable is unset. Does not read K2Fi or Supabase settings.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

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
      }>(
        `SELECT c.id, c."mealType", r."recipientName", r.designation, r.institution
         FROM coupons c
         JOIN coupon_recipients r ON r.id = c."recipientId"
         WHERE c.token = $1`,
        [token]
      );
      return row.rows[0] ?? null;
    },
    async insertRedemption(input) {
      try {
        await client.query(
          `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt")
           VALUES ($1, $2, $3::date, $4)`,
          [randomUUID(), input.couponId, input.redemptionDate, input.redeemedAt]
        );
        return { ok: true };
      } catch (error) {
        if (typeof error === "object" && error && "code" in error && error.code === "23505") {
          return { conflict: true };
        }
        throw error;
      }
    },
    async findRedemption(couponId, redemptionDate) {
      const row = await client.query<{ redeemedAt: Date }>(
        `SELECT "redeemedAt" FROM coupon_redemptions
         WHERE "couponId" = $1 AND "redeemedOn" = $2::date`,
        [couponId, redemptionDate]
      );
      return row.rows[0] ?? null;
    },
  };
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
  });

  afterAll(async () => {
    await client?.end();
  });

  it("lets the redemption service accept exactly one of two simultaneous scans", async () => {
    const token = `pg-token-${randomUUID().replace(/-/g, "")}`;
    const recipientId = randomUUID();
    const couponId = randomUUID();
    const other = new Client({ connectionString: testUrl });
    await other.connect();
    try {
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind"
        ) VALUES ($1, 'evt-001', $2, 'Asha', 'River College', 'representative')`,
        [recipientId, `9${String(Date.now()).slice(-9)}`]
      );
      await client.query(
        `INSERT INTO coupons (id, "recipientId", "mealType", token)
         VALUES ($1, $2, 'LUNCH', $3)`,
        [couponId, recipientId, token]
      );
      const now = new Date("2026-12-19T04:00:00.000Z");
      const payload = `cu-food-coupon:${token}`;
      const [left, right] = await Promise.all([
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, pgStore(client)),
        redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, pgStore(other)),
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
});
