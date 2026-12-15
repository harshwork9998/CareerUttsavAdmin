/**
 * Employee soft-delete and coupon revoke on disposable PG.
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

describePg("coupon employee delete (PostgreSQL)", () => {
  let client: Client;
  const mobile = `9${String(Date.now()).slice(-9)}`;
  let employeeId = "";
  let operatorZone1 = "";
  let operatorZone2 = "";

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const db = await client.query<{ name: string }>(`SELECT current_database() AS name`);
    expect(db.rows[0]?.name).toBe("career_uttsav_batch1_test");
    const col = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'coupon_employees' AND column_name = 'deletedAt'
      ) AS exists`
    );
    if (!col.rows[0]?.exists) {
      throw new Error("Apply migration 20261211100000_coupon_employee_soft_delete on disposable DB");
    }
    employeeId = randomUUID();
    operatorZone1 = `emp-del-z1-${randomUUID()}`;
    operatorZone2 = `emp-del-z2-${randomUUID()}`;
    const now = new Date();
    await client.query(
      `INSERT INTO admin_users (
        id, name, email, role, "roleId", status, "passwordHash", "createdAt", "updatedAt", "foodOperatorZone"
      ) VALUES
        ($1, 'Emp Delete Z1', $2, 'user', 'role-user', 'Active', 'test', $4, $4, 'ZONE_1'),
        ($5, 'Emp Delete Z2', $3, 'superuser', 'role-superuser', 'Active', 'test', $4, $4, 'ZONE_2')`,
      [
        operatorZone1,
        `emp-del-z1-${randomUUID()}@test.local`,
        `emp-del-z2-${randomUUID()}@test.local`,
        now,
        operatorZone2,
      ]
    );
    await client.query(
      `INSERT INTO coupon_employees (
        id, "eventId", "name", designation, institution, "mobileNumber", "mobileLast10", "updatedAt"
      ) VALUES ($1, 'evt-001', 'Emp', 'Staff', 'CU', $2, $2, NOW())`,
      [employeeId, mobile]
    );
  });

  afterAll(async () => {
    await client.query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [mobile]);
    await client.query(`DELETE FROM coupon_employees WHERE "mobileLast10" = $1`, [mobile]);
    await client.query(`DELETE FROM admin_users WHERE id = ANY($1::text[])`, [[operatorZone1, operatorZone2]]).catch(() => {});
    await client?.end();
  });

  it("revokes employee coupons without deleting redemption history", async () => {
    const issued = await issueCouponPairs("evt-001", [
      {
        name: "Emp",
        designation: "Staff",
        institution: "CU",
        phone: mobile,
        sourceKind: "employee",
        sourceEmployeeId: employeeId,
      },
    ]);
    expect(issued.issued.length).toBe(1);
    const lunchToken = issued.issued[0]?.lunchToken;
    expect(lunchToken).toBeTruthy();

    const before = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."mobileLast10" = $1`,
      [mobile]
    );

    const deleted = await softDeleteCouponEmployee(employeeId);
    expect(deleted.ok).toBe(true);

    const revoked = await client.query<{ revoked: number }>(
      `SELECT COUNT(*)::int AS revoked FROM coupons c
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."mobileLast10" = $1 AND c."revokedAt" IS NOT NULL`,
      [mobile]
    );
    expect(revoked.rows[0]?.revoked).toBe(2);

    const redeem = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(lunchToken!),
      operatorId: operatorZone2,
      now: new Date("2026-12-19T06:00:00.000Z"),
    });
    expect(redeem.outcome).toBe("unknown");

    const after = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       JOIN coupon_recipients r ON r.id = c."recipientId"
       WHERE r."mobileLast10" = $1`,
      [mobile]
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);

    const activeList = await client.query(
      `SELECT id FROM coupon_employees WHERE id = $1 AND "deletedAt" IS NULL`,
      [employeeId]
    );
    expect(activeList.rows.length).toBe(0);
  });

  it("keeps representative-issued coupons redeemable when only an employee row is removed", async () => {
    const repMobile = `8${String(Date.now()).slice(-9)}`;
    const recipientId = randomUUID();
    const lunchToken = `rep-lunch-${randomUUID().replace(/-/g, "")}`;
    try {
      await client.query(
        `INSERT INTO coupon_recipients (
          id, "eventId", "mobileLast10", "recipientName", institution, "sourceKind", "sourcePartnerId", "foodZone"
        ) VALUES ($1, 'evt-001', $2, 'Rep', 'Partner U', 'representative', 'partner-1', 'ZONE_1')`,
        [recipientId, repMobile]
      );
      await client.query(
        `INSERT INTO coupons (id, "recipientId", "mealType", token)
         VALUES ($1, $2, 'LUNCH', $3), ($4, $2, 'SNACKS', $5)`,
        [randomUUID(), recipientId, lunchToken, randomUUID(), `${lunchToken}sn`]
      );
      const otherEmployee = randomUUID();
      await client.query(
        `INSERT INTO coupon_employees (
          id, "eventId", "name", designation, institution, "mobileNumber", "mobileLast10", "updatedAt"
        ) VALUES ($1, 'evt-001', 'Gone', 'Staff', 'CU', $2, $2, NOW())`,
        [otherEmployee, repMobile]
      );
      await softDeleteCouponEmployee(otherEmployee);
      const redeem = await redeemFoodCoupon(
        {
          qrPayload: foodCouponQrPayload(lunchToken),
          operatorId: operatorZone1,
          now: new Date("2026-12-19T06:00:00.000Z"),
        },
        {
          async findByToken(token) {
            const row = await client.query(
              `SELECT c.id, c."mealType", c."revokedAt", r."recipientName", r.designation, r.institution,
                      r."sourceKind", r."sourceEmployeeId", r."foodZone"::text AS "foodZone"
               FROM coupons c JOIN coupon_recipients r ON r.id = c."recipientId" WHERE c.token = $1`,
              [token]
            );
            const hit = row.rows[0];
            if (!hit || hit.revokedAt) return null;
            if (hit.sourceKind === "employee" && hit.sourceEmployeeId) {
              const active = await client.query(
                `SELECT id FROM coupon_employees WHERE id = $1 AND "deletedAt" IS NULL`,
                [hit.sourceEmployeeId]
              );
              if (!active.rows[0]) return null;
            }
            return {
              id: hit.id,
              mealType: hit.mealType,
              recipientName: hit.recipientName,
              designation: hit.designation,
              institution: hit.institution,
              recipientZone: hit.foodZone,
            };
          },
          async insertRedemption(input) {
            await client.query(
              `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt", "servingSlot")
               VALUES ($1, $2, $3::date, $4, 'LUNCH')`,
              [randomUUID(), input.couponId, input.redemptionDate, input.redeemedAt]
            );
            return { ok: true };
          },
          async listRedemptionsForDate() {
            return [];
          },
        },
        "ZONE_1"
      );
      expect(redeem.outcome).toBe("redeemed");
    } finally {
      await client.query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [repMobile]);
      await client.query(`DELETE FROM coupon_employees WHERE "mobileLast10" = $1`, [repMobile]);
    }
  });
});