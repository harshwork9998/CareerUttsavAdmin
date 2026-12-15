/**
 * Phase 7 service-level acceptance on career_uttsav_batch1_test only.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { issueCouponPairs } from "@/lib/server/coupons/issue";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";
import { checkInRegistrationForApi } from "@/lib/server/registration-check-in";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, "");
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Phase 7 tests refuse a non-local database host");
  }
  if (database !== "career_uttsav_batch1_test") {
    throw new Error("Phase 7 tests refuse a database other than career_uttsav_batch1_test");
  }
}

const describePg = testUrl ? describe : describe.skip;

if (testUrl) assertDisposable(testUrl);

describePg("Batch 2 Phase 7 acceptance (PostgreSQL)", () => {
  let client: Client;
  let operatorId: string;
  const stamp = Date.now().toString().slice(-7);
  const mobile = `9${stamp}10`.slice(0, 10);

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const db = (await client.query("SELECT current_database() AS d")).rows[0]?.d;
    expect(db).toBe("career_uttsav_batch1_test");
    operatorId = `phase7-food-${randomUUID()}`;
    const now = new Date();
    await client.query(
      `INSERT INTO admin_users (
        id, name, email, role, "roleId", status, "passwordHash", "createdAt", "updatedAt", "foodOperatorZone"
      ) VALUES ($1, 'Phase7 Food Op', $2, 'food_operator', 'role-food-operator', 'Active', 'test', $3, $3, 'ZONE_2')`,
      [operatorId, `phase7-food-${stamp}@acceptance.local`, now],
    );
  });

  afterAll(async () => {
    await client
      .query(
        `DELETE FROM coupon_redemptions WHERE "couponId" IN (
          SELECT c.id FROM coupons c
          JOIN coupon_recipients r ON r.id = c."recipientId"
          WHERE r."mobileLast10" = $1
        )`,
        [mobile]
      )
      .catch(() => {});
    await client
      .query(`DELETE FROM coupons WHERE "recipientId" IN (
        SELECT id FROM coupon_recipients WHERE "mobileLast10" = $1
      )`, [mobile])
      .catch(() => {});
    await client
      .query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [mobile])
      .catch(() => {});
    await client.query(`DELETE FROM admin_users WHERE id = $1`, [operatorId]).catch(() => {});
    await client.end();
  });

  it("has Batch 2 delivery and redemption columns applied", async () => {
    const deliveryCols = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'coupons'
        AND column_name IN ('metaMessageId', 'dispatchKind', 'sendClaimedAt')
    `);
    expect(deliveryCols.rowCount).toBe(3);
    const redemptionOp = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'coupon_redemptions'
        AND column_name = 'operatorId'
    `);
    expect(redemptionOp.rowCount).toBe(1);
  });

  it("issues lunch and snacks with QR payloads matching stored tokens", async () => {
    const issued = await issueCouponPairs(CURRENT_EVENT_ID, [
      {
        name: "Phase7 Tester",
        designation: "Coordinator",
        institution: "Acceptance College",
        phone: mobile,
        sourceKind: "employee",
      },
    ]);
    expect(issued.failed).toHaveLength(0);
    expect(issued.issued).toHaveLength(1);
    const pair = issued.issued[0]!;
    expect(pair.created).toBe(true);
    expect(pair.recipientName).toBe("Phase7 Tester");
    expect(pair.designation).toBe("Coordinator");
    expect(pair.institution).toBe("Acceptance College");
    expect(foodCouponQrPayload(pair.lunchToken)).toMatch(/^cu-food-coupon:/);
    expect(foodCouponQrPayload(pair.snacksToken)).toMatch(/^cu-food-coupon:/);
    const dup = await issueCouponPairs(CURRENT_EVENT_ID, [
      {
        name: "Other Name",
        institution: "Other",
        phone: mobile,
        sourceKind: "employee",
      },
    ]);
    expect(dup.issued[0]?.reused).toBe(true);
    expect(dup.issued[0]?.recipientName).toBe("Phase7 Tester");
  });

  it("redeems meals, rejects duplicate scan and registration QR at gate", async () => {
    const row = await client.query<{ lunch: string; snacks: string }>(
      `SELECT
         MAX(CASE WHEN c."mealType" = 'LUNCH' THEN c.token END) AS lunch,
         MAX(CASE WHEN c."mealType" = 'SNACKS' THEN c.token END) AS snacks
       FROM coupons c
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."mobileLast10" = $1`,
      [mobile]
    );
    const lunchToken = row.rows[0]?.lunch;
    const snacksToken = row.rows[0]?.snacks;
    expect(lunchToken && snacksToken).toBeTruthy();

    const now = new Date("2026-12-19T06:30:00.000Z");
    const lunch = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(lunchToken!), operatorId, now },
    );
    expect(lunch.outcome).toBe("redeemed");
    if (lunch.outcome === "redeemed") {
      expect(lunch.meal).toBe("LUNCH");
      expect(lunch.recipientName).toBe("Phase7 Tester");
      expect(lunch.institution).toBe("Acceptance College");
      expect(lunch.redemptionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const dupLunch = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(lunchToken!), operatorId, now },
    );
    expect(dupLunch.outcome).toBe("already_redeemed");
    const snacks = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(snacksToken!), operatorId, now },
    );
    expect(snacks.outcome).toBe("redeemed");

    const unknown = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(randomBytes(18).toString("base64url")),
      operatorId,
      now,
    });
    expect(unknown.outcome).toBe("unknown");

    const gate = await checkInRegistrationForApi(
      {
        eventId: CURRENT_EVENT_ID,
        qrPayload: foodCouponQrPayload(lunchToken!),
      },
      { role: "gate_operator", id: "phase7-gate-op", now },
    );
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.code).toBe("invalid_registration");
      expect(gate.message).toContain("food coupon");
    }
  });
});