#!/usr/bin/env node
/**
 * Seed synthetic coupon history on replay DB at baseline 151a607 schema (before release trio).
 * Fixed IDs prefix replay-fixture- for post-migration verification.
 */
import { Client } from "pg";

const FIXTURE = {
  employeeId: "replay-fixture-employee-001",
  recipientId: "replay-fixture-recipient-001",
  partnerRecipientId: "replay-fixture-recipient-rep-001",
  lunchCouponId: "replay-fixture-coupon-lunch-001",
  snacksCouponId: "replay-fixture-coupon-snacks-001",
  repLunchCouponId: "replay-fixture-coupon-rep-lunch-001",
  lunchToken: "replayFixtureLunchTokenABCDEFGHIJK",
  snacksToken: "replayFixtureSnacksTokenABCDEFGH",
  repLunchToken: "replayFixtureRepLunchTokenABCDEFG",
  mobile: "9000000001",
  repMobile: "9000000002",
  redemptionIds: {
    lunch: "replay-fixture-redemption-lunch-001",
    snacksMorning: "replay-fixture-redemption-snacks-am-001",
    snacksAmbiguous: "replay-fixture-redemption-snacks-ambig-001",
    snacksAfternoon: "replay-fixture-redemption-snacks-pm-001",
  },
};

export { FIXTURE };

export async function seedCouponMigrationReplayFixtures(client) {
  const now = new Date("2026-12-10T12:00:00.000Z");
  await client.query("BEGIN");
  try {
    await client.query(
      `INSERT INTO coupon_employees (
        id, "eventId", name, designation, institution, "mobileNumber", "mobileLast10", "createdAt", "updatedAt"
      ) VALUES ($1, 'evt-001', 'Replay Fixture', 'Staff', 'CU Org', $2, $2, $3, $3)
      ON CONFLICT (id) DO NOTHING`,
      [FIXTURE.employeeId, FIXTURE.mobile, now]
    );
    await client.query(
      `INSERT INTO coupon_recipients (
        id, "eventId", "mobileLast10", "recipientName", designation, institution,
        "sourceKind", "sourceEmployeeId", "issuedAt"
      ) VALUES ($1, 'evt-001', $2, 'Replay Fixture', 'Staff', 'CU Org', 'employee', $3, $4)
      ON CONFLICT (id) DO NOTHING`,
      [FIXTURE.recipientId, FIXTURE.mobile, FIXTURE.employeeId, now]
    );
    await client.query(
      `INSERT INTO coupon_recipients (
        id, "eventId", "mobileLast10", "recipientName", institution,
        "sourceKind", "sourcePartnerId", "issuedAt"
      ) VALUES ($1, 'evt-001', $2, 'Replay Rep', 'Partner U', 'representative', 'replay-partner-001', $3)
      ON CONFLICT (id) DO NOTHING`,
      [FIXTURE.partnerRecipientId, FIXTURE.repMobile, now]
    );
    await client.query(
      `INSERT INTO coupons (id, "recipientId", "mealType", token, "issuedAt")
       VALUES ($1, $2, 'LUNCH', $3, $4),
              ($5, $2, 'SNACKS', $6, $4),
              ($7, $8, 'LUNCH', $9, $4)
       ON CONFLICT (id) DO NOTHING`,
      [
        FIXTURE.lunchCouponId,
        FIXTURE.recipientId,
        FIXTURE.lunchToken,
        now,
        FIXTURE.snacksCouponId,
        FIXTURE.snacksToken,
        FIXTURE.repLunchCouponId,
        FIXTURE.partnerRecipientId,
        FIXTURE.repLunchToken,
      ]
    );
  const redemptions = [
      {
        id: FIXTURE.redemptionIds.lunch,
        couponId: FIXTURE.lunchCouponId,
        on: "2026-12-19",
        at: "2026-12-19T06:00:00.000Z",
      },
      {
        id: FIXTURE.redemptionIds.snacksMorning,
        couponId: FIXTURE.snacksCouponId,
        on: "2026-12-19",
        at: "2026-12-19T06:00:00.000Z",
      },
      {
        id: FIXTURE.redemptionIds.snacksAmbiguous,
        couponId: FIXTURE.snacksCouponId,
        on: "2026-12-20",
        at: "2026-12-19T08:30:00.000Z",
      },
      {
        id: FIXTURE.redemptionIds.snacksAfternoon,
        couponId: FIXTURE.snacksCouponId,
        on: "2026-12-21",
        at: "2026-12-19T11:30:00.000Z",
      },
    ];
    for (const row of redemptions) {
      await client.query(
        `INSERT INTO coupon_redemptions (id, "couponId", "redeemedOn", "redeemedAt")
         VALUES ($1, $2, $3::date, $4)
         ON CONFLICT (id) DO NOTHING`,
        [row.id, row.couponId, row.on, row.at]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  return FIXTURE;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  const url = process.env.CAREER_UTTSAV_COUPON_REPLAY_PG_URL?.trim();
  if (!url) {
    console.error("CAREER_UTTSAV_COUPON_REPLAY_PG_URL required");
    process.exit(1);
  }
  const client = new Client({ connectionString: url });
  await client.connect();
  const db = await client.query(`SELECT current_database() AS n`);
  if (db.rows[0]?.n !== "career_uttsav_coupon_migrate_replay") {
    throw new Error("Refusing seed on non-replay database");
  }
  await seedCouponMigrationReplayFixtures(client);
  console.log("replay_fixtures_seeded=true");
  await client.end();
}