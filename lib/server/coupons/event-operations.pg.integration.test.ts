/**
 * Organizer repeat redemptions and employee groups on disposable PostgreSQL only.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { createEmployeeGroup, deleteEmployeeGroup } from "@/lib/server/coupons/employee-group-store";
import { createCouponEmployee } from "@/lib/server/coupons/employee-store";
import { issueCouponPairs } from "@/lib/server/coupons/issue";
import { redeemFoodCoupon } from "@/lib/server/coupons/redeem";
import { prisma } from "@/lib/server/prisma";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();
const describePg = testUrl ? describe : describe.skip;

function assertDisposableUrl(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Event operations tests refuse non-loopback database");
  }
  if (parsed.pathname.replace(/^\//, "") !== "career_uttsav_batch1_test") {
    throw new Error("Event operations tests refuse a database other than career_uttsav_batch1_test");
  }
}

describePg("event operations enhancements (PostgreSQL)", () => {
  let client: Client;
  let operatorId = "";
  const mobiles: string[] = [];

  beforeAll(async () => {
    assertDisposableUrl(testUrl!);
    client = new Client({ connectionString: testUrl });
    await client.connect();
    operatorId = `ops-food-${randomUUID()}`;
    const now = new Date();
    await client.query(
      `INSERT INTO admin_users (
        id, name, email, role, "roleId", status, "passwordHash", "createdAt", "updatedAt", "foodOperatorZone"
      ) VALUES ($1, 'Ops Food', $2, 'food_operator', 'role-food-operator', 'Active', 'test', $3, $3, 'ZONE_2')`,
      [operatorId, `ops-food-${randomUUID()}@test.local`, now]
    );
  });

  afterAll(async () => {
    for (const mobile of mobiles) {
      await client.query(`DELETE FROM coupon_recipients WHERE "mobileLast10" = $1`, [mobile]).catch(() => {});
      await client.query(`DELETE FROM coupon_employees WHERE "mobileLast10" = $1`, [mobile]).catch(() => {});
    }
    await client?.query(`DELETE FROM admin_users WHERE id = $1`, [operatorId]).catch(() => {});
    await client?.end();
  });

  function mobile(): string {
    const value = `8${String(Date.now() + Math.floor(Math.random() * 1000)).slice(-9)}`;
    mobiles.push(value);
    return value;
  }

  it("keeps the limited redemption index and the active employee mobile index", async () => {
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN (
         'coupon_redemptions_limited_slot_key',
         'coupon_employees_eventId_mobileLast10_active_key',
         'coupon_redemptions_couponId_redeemedOn_servingSlot_key'
       )`
    );
    const names = indexes.rows.map((row) => row.indexname);
    expect(names).toContain("coupon_redemptions_limited_slot_key");
    expect(names).toContain("coupon_employees_eventId_mobileLast10_active_key");
    expect(names).not.toContain("coupon_redemptions_couponId_redeemedOn_servingSlot_key");
  });

  it("redeems an Organizer lunch more than once and then enforces the regular limit", async () => {
    const phone = mobile();
    const created = await createCouponEmployee({
      name: "Ops Organizer",
      designation: "Organizer",
      institution: "Career Uttsav",
      mobileNumber: phone,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const issued = await issueCouponPairs("evt-001", [
      {
        name: "Ops Organizer",
        designation: "Organizer",
        institution: "Career Uttsav",
        phone,
        sourceKind: "employee",
        sourceEmployeeId: created.employee.id,
      },
    ]);
    const token = issued.issued[0]?.lunchToken;
    expect(token).toBeTruthy();
    const now = new Date("2026-12-19T04:00:00.000Z");
    const first = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now,
      idempotencyKey: `ops-${phone}-1`,
    });
    const cooldown = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now: new Date(now.getTime() + 5_000),
      idempotencyKey: `ops-${phone}-2`,
    });
    const second = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now: new Date(now.getTime() + 21_000),
      idempotencyKey: `ops-${phone}-2`,
    });
    const replay = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now: new Date(now.getTime() + 50_000),
      idempotencyKey: `ops-${phone}-2`,
    });
    expect(first.outcome).toBe("redeemed");
    expect(cooldown.outcome).toBe("organizer_cooldown");
    expect(second.outcome).toBe("redeemed");
    expect(replay.outcome).toBe("redeemed");
    await prisma.couponEmployee.update({
      where: { id: created.employee.id },
      data: { designation: "Volunteer" },
    });
    const after = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now: new Date(now.getTime() + 60_000),
      idempotencyKey: `ops-${phone}-3`,
    });
    expect(after.outcome).toBe("already_redeemed");
    const count = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM coupon_redemptions cr
       JOIN coupons c ON c.id = cr."couponId"
       WHERE c.token = $1`,
      [token]
    );
    expect(count.rows[0]?.count).toBe("2");
  });

  it("blocks organizer refreshment at 12:30:00 IST", async () => {
    const phone = mobile();
    const created = await createCouponEmployee({
      name: "Ops Snacks",
      designation: "organizer",
      institution: "Career Uttsav",
      mobileNumber: phone,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const issued = await issueCouponPairs("evt-001", [
      {
        name: "Ops Snacks",
        designation: "organizer",
        institution: "Career Uttsav",
        phone,
        sourceKind: "employee",
        sourceEmployeeId: created.employee.id,
      },
    ]);
    const token = issued.issued[0]?.snacksToken;
    const blocked = await redeemFoodCoupon({
      qrPayload: foodCouponQrPayload(token!),
      operatorId,
      now: new Date("2026-12-19T07:00:00.000Z"),
      idempotencyKey: `ops-snack-${phone}`,
    });
    expect(blocked.outcome).toBe("refreshment_blocked_hours");
  });

  it("keeps group membership optional and event-scoped", async () => {
    const created = await createEmployeeGroup(`Ops ${randomUUID().slice(0, 8)}`);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const duplicate = await createEmployeeGroup(created.group.name.toUpperCase());
    expect(duplicate.ok).toBe(false);
    const phone = mobile();
    const employee = await createCouponEmployee({
      name: "Grouped",
      designation: "Interns / Volunteers",
      institution: "Career Uttsav",
      mobileNumber: phone,
      groupId: created.group.id,
    });
    expect(employee.ok).toBe(true);
    const again = await createCouponEmployee({
      name: "Duplicate",
      designation: "Volunteer",
      institution: "Career Uttsav",
      mobileNumber: phone,
    });
    expect(again.ok).toBe(false);
    const removed = await deleteEmployeeGroup(created.group.id);
    expect(removed.ok).toBe(true);
    if (employee.ok) {
      const row = await prisma.couponEmployee.findUnique({ where: { id: employee.employee.id } });
      expect(row?.groupId).toBeNull();
      expect(row?.id).toBe(employee.employee.id);
    }
  });
});
