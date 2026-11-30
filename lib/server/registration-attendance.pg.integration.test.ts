/**
 * PostgreSQL integration tests for daily attendance.
 * Requires CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL pointing at a disposable
 * Career Uttsav database. Skips when that variable is unset.
 * Each test rolls back or deletes its own rows.
 */
import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();
const describePg = testUrl ? describe : describe.skip;

function backfillSql(): string {
  const migration = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261130160000_daily_registration_attendance/migration.sql"
    ),
    "utf8"
  );
  const start = migration.indexOf('INSERT INTO "registration_attendances"');
  if (start < 0) throw new Error("Attendance backfill SQL was not found");
  return migration.slice(start);
}

describePg("daily registration attendance (PostgreSQL)", () => {
  let client: Client;
  let eventId = "";

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const table = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'registration_attendances'
      ) AS exists`
    );
    if (!table.rows[0]?.exists) {
      throw new Error(
        "CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL is set but registration_attendances is missing. Apply the daily attendance migration on that disposable database first."
      );
    }
    const event = await client.query<{ id: string }>(
      `SELECT id FROM events ORDER BY id LIMIT 1`
    );
    if (!event.rows[0]) {
      throw new Error("Disposable database has no event row for the attendance test");
    }
    eventId = event.rows[0].id;
  });

  afterAll(async () => {
    await client?.end();
  });

  async function insertRegistration(input: {
    id: string;
    checkInTime?: Date | null;
  }): Promise<void> {
    await client.query(
      `INSERT INTO registrations (
        id, "registrationNumber", kind, source, "eventId", "eventTitle",
        status, "paymentStatus", "registeredAt", "updatedAt", "checkInTime"
      ) VALUES (
        $1, $2, 'student', 'UNKNOWN', $3, 'Attendance test',
        'Confirmed', 'Waived', NOW(), NOW(),
        CASE WHEN $4::text IS NULL THEN NULL
             ELSE ($4::timestamptz AT TIME ZONE 'UTC') END
      )`,
      [
        input.id,
        `CU-TST-${input.id}`,
        eventId,
        input.checkInTime ? input.checkInTime.toISOString() : null,
      ]
    );
  }

  it("backfills only registrations that already have checkInTime, on the IST date", async () => {
    const day1Id = `att-backfill-day1-${Date.now()}`;
    const outsideId = `att-backfill-outside-${Date.now()}`;
    const emptyId = `att-backfill-empty-${Date.now()}`;
    await client.query("BEGIN");
    try {
      await insertRegistration({
        id: day1Id,
        checkInTime: new Date("2026-12-18T18:30:00.000Z"),
      });
      await insertRegistration({
        id: outsideId,
        checkInTime: new Date("2026-12-18T18:29:59.000Z"),
      });
      await insertRegistration({ id: emptyId, checkInTime: null });
      await client.query(backfillSql());

      const rows = await client.query<{ id: string; attendanceDate: string }>(
        `SELECT "registrationId" AS id, "attendanceDate"::text AS "attendanceDate"
         FROM registration_attendances
         WHERE "registrationId" = ANY($1::text[])
         ORDER BY "registrationId"`,
        [[day1Id, outsideId, emptyId]]
      );
      const byId = new Map(rows.rows.map((row) => [row.id, row.attendanceDate]));
      expect(byId.get(day1Id)).toBe("2026-12-19");
      expect(byId.get(outsideId)).toBe("2026-12-18");
      expect(byId.has(emptyId)).toBe(false);

      const registration = await client.query<{ checkInTime: string }>(
        `SELECT "checkInTime"::text AS "checkInTime" FROM registrations WHERE id = $1`,
        [day1Id]
      );
      expect(registration.rows[0]?.checkInTime.startsWith("2026-12-18 18:30:00")).toBe(
        true
      );
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("rejects a second attendance row for the same registration and IST date", async () => {
    const id = `att-unique-${Date.now()}`;
    await client.query("BEGIN");
    try {
      await insertRegistration({ id });
      await client.query(
        `INSERT INTO registration_attendances (
          id, "registrationId", "attendanceDate", "checkedInAt"
        ) VALUES ($1, $2, DATE '2026-12-19', NOW())`,
        [`row-${id}-a`, id]
      );
      await expect(
        client.query(
          `INSERT INTO registration_attendances (
            id, "registrationId", "attendanceDate", "checkedInAt"
          ) VALUES ($1, $2, DATE '2026-12-19', NOW())`,
          [`row-${id}-b`, id]
        )
      ).rejects.toMatchObject({ code: "23505" });
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("lets exactly one of two concurrent inserts succeed", async () => {
    const id = `att-race-${Date.now()}`;
    const other = new Client({ connectionString: testUrl });
    await other.connect();
    try {
      await insertRegistration({ id });
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO registration_attendances (
          id, "registrationId", "attendanceDate", "checkedInAt"
        ) VALUES ($1, $2, DATE '2026-12-19', NOW())`,
        [`row-${id}-winner`, id]
      );
      const competing = other.query(
        `INSERT INTO registration_attendances (
          id, "registrationId", "attendanceDate", "checkedInAt"
        ) VALUES ($1, $2, DATE '2026-12-19', NOW())`,
        [`row-${id}-loser`, id]
      );
      await client.query("COMMIT");
      await expect(competing).rejects.toMatchObject({ code: "23505" });
      const count = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM registration_attendances WHERE "registrationId" = $1`,
        [id]
      );
      expect(count.rows[0]?.count).toBe("1");
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      await client.query(`DELETE FROM registrations WHERE id = $1`, [id]);
      await other.end();
    }
  });

  it("removes attendance rows when the registration is deleted", async () => {
    const id = `att-delete-${Date.now()}`;
    await insertRegistration({ id });
    await client.query(
      `INSERT INTO registration_attendances (
        id, "registrationId", "attendanceDate", "checkedInAt"
      ) VALUES ($1, $2, DATE '2026-12-19', NOW())`,
      [`row-${id}`, id]
    );
    await client.query(`DELETE FROM registrations WHERE id = $1`, [id]);
    const remaining = await client.query(
      `SELECT id FROM registration_attendances WHERE "registrationId" = $1`,
      [id]
    );
    expect(remaining.rowCount).toBe(0);
  });
});
