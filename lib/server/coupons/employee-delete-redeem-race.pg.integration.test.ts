/**
 * Employee delete vs food redemption concurrency on disposable PG only.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";
import { softDeleteCouponEmployee } from "@/lib/server/coupons/employee-store";
import { issueCouponPairs } from "@/lib/server/coupons/issue";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();
const describePg = testUrl ? describe : describe.skip;

function assertDisposableUrl(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Race tests refuse non-loopback database");
  }
  const db = parsed.pathname.replace(/^\//, "");
  if (db !== "career_uttsav_batch1_test") {
    throw new Error("Race tests refuse a database other than career_uttsav_batch1_test");
  }
}

describePg("employee delete vs redemption race (PostgreSQL)", () => {
  let client: Client;
  let operatorId: string;

  beforeAll(() => {
    assertDisposableUrl(testUrl!);
  });

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    operatorId = `race-food-op-${randomUUID()}`;
    const now = new Date();
    await client.query(
      `INSERT INTO admin_users (
        id, name, email, role, "roleId", status, "passwordHash", "createdAt", "updatedAt", "foodOperatorZone"
      ) VALUES ($1, 'Race Food Op', $2, 'food_operator', 'role-food-operator', 'Active', 'test', $3, $3, 'ZONE_2')`,
      [operatorId, `race-food-${randomUUID()}@test.local`, now]
    );
    const col = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'coupon_employees' AND column_name = 'deletedAt'
      ) AS exists`
    );
    if (!col.rows[0]?.exists) {
      throw new Error("Apply migration 20261211100000_coupon_employee_soft_delete on disposable DB");
    }
  });

  afterAll(async () => {
    await client?.query(`DELETE FROM admin_users WHERE id = $1`, [operatorId]).catch(() => {});
    await client?.end();
  });

  async function seedEmployeeWithCoupons(): Promise<{
    employeeId: string;
    mobile: string;
    lunchToken: string;
    lunchCouponId: string;
  }> {
    const employeeId = randomUUID();
    const mobile = `7${String(Date.now() + Math.floor(Math.random() * 1000)).slice(-9)}`;
    await client.query(
      `INSERT INTO coupon_employees (
        id, "eventId", "name", designation, institution, "mobileNumber", "mobileLast10", "updatedAt"
      ) VALUES ($1, 'evt-001', 'Race', 'Staff', 'CU', $2, $2, NOW())`,
      [employeeId, mobile]
    );
    const issued = await issueCouponPairs("evt-001", [
      {
        name: "Race",
        designation: "Staff",
        institution: "CU",
        phone: mobile,
        sourceKind: "employee",
        sourceEmployeeId: employeeId,
      },
    ]);
    const lunchToken = issued.issued[0]?.lunchToken;
    if (!lunchToken) throw new Error("issue failed");
    const couponRow = await client.query<{ id: string }>(
      `SELECT c.id FROM coupons c
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."mobileLast10" = $1 AND c."mealType" = 'LUNCH'`,
      [mobile]
    );
    return { employeeId, mobile, lunchToken, lunchCouponId: couponRow.rows[0]!.id };
  }

  async function cleanup(mobile: string): Promise<void> {
    await client.query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [mobile]);
    await client.query(`DELETE FROM coupon_employees WHERE "mobileLast10" = $1`, [mobile]);
  }

  it("keeps a redemption committed before employee delete", async () => {
    const { employeeId, mobile, lunchToken, lunchCouponId } = await seedEmployeeWithCoupons();
    try {
      const redeem = await redeemFoodCoupon({
        qrPayload: foodCouponQrPayload(lunchToken),
        operatorId,
        now: new Date("2026-12-19T06:00:00.000Z"),
      });
      expect(redeem.outcome).toBe("redeemed");

      const deleted = await softDeleteCouponEmployee(employeeId);
      expect(deleted.ok).toBe(true);

      const rows = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM coupon_redemptions WHERE "couponId" = $1`,
        [lunchCouponId]
      );
      expect(rows.rows[0]?.count).toBe("1");
    } finally {
      await cleanup(mobile);
    }
  });

  it("rejects redemption after employee delete has committed", async () => {
    const { employeeId, mobile, lunchToken, lunchCouponId } = await seedEmployeeWithCoupons();
    try {
      const deleted = await softDeleteCouponEmployee(employeeId);
      expect(deleted.ok).toBe(true);

      const redeem = await redeemFoodCoupon({
        qrPayload: foodCouponQrPayload(lunchToken),
        operatorId,
        now: new Date("2026-12-19T06:00:00.000Z"),
      });
      expect(redeem.outcome).toBe("unknown");

      const rows = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM coupon_redemptions WHERE "couponId" = $1`,
        [lunchCouponId]
      );
      expect(rows.rows[0]?.count).toBe("0");
    } finally {
      await cleanup(mobile);
    }
  });

  it("allows at most one redemption per coupon under concurrent delete pressure", async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const { employeeId, mobile, lunchToken, lunchCouponId } = await seedEmployeeWithCoupons();
      try {
        await Promise.all([
          redeemFoodCoupon({
            qrPayload: foodCouponQrPayload(lunchToken),
            operatorId,
            now: new Date("2026-12-19T06:00:00.000Z"),
          }),
          softDeleteCouponEmployee(employeeId),
        ]);

        const count = await client.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM coupon_redemptions WHERE "couponId" = $1`,
          [lunchCouponId]
        );
        expect(Number(count.rows[0]?.count ?? "0")).toBeLessThanOrEqual(1);

        const deletedAt = (
          await client.query<{ deletedAt: Date | null }>(
            `SELECT "deletedAt" FROM coupon_employees WHERE id = $1`,
            [employeeId]
          )
        ).rows[0]?.deletedAt;
        const redemptionRows = Number(count.rows[0]?.count ?? "0");
        if (deletedAt && redemptionRows === 0) {
          const afterDelete = await redeemFoodCoupon({
            qrPayload: foodCouponQrPayload(lunchToken),
            operatorId,
            now: new Date("2026-12-19T07:00:00.000Z"),
          });
          expect(afterDelete.outcome).toBe("unknown");
        }
      } finally {
        await cleanup(mobile);
      }
    }
  });
});