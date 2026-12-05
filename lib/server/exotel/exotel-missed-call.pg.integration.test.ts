/**
 * PostgreSQL integration for Exotel missed-call idempotency and partial attempts.
 * Requires EXOTEL_TELEPHONY_PG_TEST_URL pointing at disposable career_uttsav_batch1_test.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

const testUrl = process.env.EXOTEL_TELEPHONY_PG_TEST_URL?.trim();

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname;
  const db = parsed.pathname.replace(/^\//, "");
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Exotel PG tests refuse a non-loopback host");
  }
  if (db !== "career_uttsav_batch1_test") {
    throw new Error("Exotel PG tests require career_uttsav_batch1_test");
  }
}

const describePg = testUrl ? describe : describe.skip;
if (testUrl) assertDisposable(testUrl);

describePg("exotel missed call (PostgreSQL)", () => {
  let client: Client;
  let eventId = "";

  beforeAll(async () => {
    process.env.REGISTRATION_PERSISTENCE = "prisma";
    process.env.DATABASE_URL = testUrl;
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const table = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'exotel_missed_call_receipts'
      ) AS exists`
    );
    if (!table.rows[0]?.exists) {
      throw new Error(
        "Apply migration 20261205140000_exotel_telephony_missed_call on the disposable database first."
      );
    }
    const event = await client.query<{ id: string }>(
      `SELECT id FROM events ORDER BY id LIMIT 1`
    );
    if (!event.rows[0]) {
      throw new Error("Disposable database has no events row");
    }
    eventId = event.rows[0].id;
  });

  afterAll(async () => {
    await client?.end();
  });

  async function cleanup(callSid: string, phoneLast10: string): Promise<void> {
    await client.query(`DELETE FROM exotel_missed_call_receipts WHERE "callSid" = $1`, [
      callSid,
    ]);
    await client.query(
      `DELETE FROM registration_attempts WHERE "phoneLast10" = $1 AND source = 'TELEPHONY'`,
      [phoneLast10]
    );
    await client.query(
      `DELETE FROM registration_attempts WHERE "phoneLast10" = $1 AND source = 'WEBSITE'`,
      [phoneLast10]
    );
    await client.query(
      `DELETE FROM partial_registration_dismissals WHERE "phoneLast10" = $1`,
      [phoneLast10]
    );
  }

  /**
   * Prisma writes JS Date instants as UTC wall clock in timestamp(3) without time zone.
   * node-pg decodes those columns using the host OS timezone, so compare via SQL.
   */
  async function readAttemptTimestampUtcMs(
    phoneLast10: string,
    column: "startedAt" | "lastActivityAt"
  ): Promise<number> {
    const { rows } = await client.query<{ ms: string }>(
      `SELECT EXTRACT(EPOCH FROM ("${column}" AT TIME ZONE 'UTC')) * 1000 AS ms
       FROM registration_attempts
       WHERE "phoneLast10" = $1 AND source = 'TELEPHONY' AND status = 'IN_PROGRESS'
       LIMIT 1`,
      [phoneLast10]
    );
    return Number(rows[0]?.ms ?? Number.NaN);
  }

  async function processCall(input: {
    callSid: string;
    phoneLast10: string;
    callTime: Date;
  }) {
    vi.resetModules();
    const { processExotelMissedCallDurable } = await import(
      "@/lib/server/exotel/exotel-missed-call-service"
    );
    return processExotelMissedCallDurable({
      callSid: input.callSid,
      callerPhoneLast10: input.phoneLast10,
      destinationCanonical: "8046810000",
      direction: "incoming",
      callTime: input.callTime,
      eventId,
    });
  }

  it("creates a telephony attempt and receipt atomically", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSid = `pg-create-${Date.now()}`;
    await cleanup(callSid, phone);
    const outcome = await processCall({
      callSid,
      phoneLast10: phone,
      callTime: new Date("2026-12-05T10:00:00.000Z"),
    });
    expect(outcome).toBe("lead_created");
    const receipt = await client.query(
      `SELECT 1 FROM exotel_missed_call_receipts WHERE "callSid" = $1`,
      [callSid]
    );
    const attempt = await client.query<{ startedAt: Date }>(
      `SELECT "startedAt" FROM registration_attempts
       WHERE "phoneLast10" = $1 AND source = 'TELEPHONY' AND status = 'IN_PROGRESS'`,
      [phone]
    );
    expect(receipt.rowCount).toBe(1);
    expect(attempt.rowCount).toBe(1);
    await cleanup(callSid, phone);
  });

  it("treats duplicate CallSid as duplicate_callback", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSid = `pg-dup-${Date.now()}`;
    await cleanup(callSid, phone);
    expect(
      await processCall({ callSid, phoneLast10: phone, callTime: new Date() })
    ).toBe("lead_created");
    expect(
      await processCall({ callSid, phoneLast10: phone, callTime: new Date() })
    ).toBe("duplicate_callback");
    const attempts = await client.query(
      `SELECT id FROM registration_attempts WHERE "phoneLast10" = $1 AND source = 'TELEPHONY'`,
      [phone]
    );
    expect(attempts.rowCount).toBe(1);
    await cleanup(callSid, phone);
  });

  it("preserves an existing Website partial without creating Telephony", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSid = `pg-web-${Date.now()}`;
    const webId = `rat-web-${Date.now()}`;
    await cleanup(callSid, phone);
    await client.query(
      `INSERT INTO registration_attempts (
        id, "eventId", source, status, phone, "phoneLast10", "lastStep",
        "startedAt", "lastActivityAt", "seminarInterests", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, 'WEBSITE', 'IN_PROGRESS', $3, $3, 'YOU',
        NOW(), NOW(), '{}', NOW(), NOW()
      )`,
      [webId, eventId, phone]
    );
    const outcome = await processCall({
      callSid,
      phoneLast10: phone,
      callTime: new Date(),
    });
    expect(outcome).toBe("lead_preserved_other_source");
    const telephony = await client.query(
      `SELECT id FROM registration_attempts WHERE "phoneLast10" = $1 AND source = 'TELEPHONY'`,
      [phone]
    );
    expect(telephony.rowCount).toBe(0);
    await client.query(`DELETE FROM registration_attempts WHERE id = $1`, [webId]);
    await cleanup(callSid, phone);
  });

  it("preserves startedAt on an ordinary repeated call", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSid1 = `pg-repeat-1-${Date.now()}`;
    const callSid2 = `pg-repeat-2-${Date.now()}`;
    await cleanup(callSid1, phone);
    await cleanup(callSid2, phone);
    const callTime = new Date(Date.now() - 120_000);
    await processCall({ callSid: callSid1, phoneLast10: phone, callTime });
    await processCall({
      callSid: callSid2,
      phoneLast10: phone,
      callTime: new Date(Date.now() - 60_000),
    });
    const startedMs = await readAttemptTimestampUtcMs(phone, "startedAt");
    const lastActivityMs = await readAttemptTimestampUtcMs(phone, "lastActivityAt");
    expect(startedMs).toBe(callTime.getTime());
    expect(lastActivityMs).toBeGreaterThan(startedMs);
    await cleanup(callSid1, phone);
    await cleanup(callSid2, phone);
  });

  it("handles concurrent duplicate CallSid safely", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSid = `pg-concurrent-${Date.now()}`;
    await cleanup(callSid, phone);
    const results = await Promise.all([
      processCall({ callSid, phoneLast10: phone, callTime: new Date() }),
      processCall({ callSid, phoneLast10: phone, callTime: new Date() }),
    ]);
    expect(results.filter((row) => row === "lead_created").length).toBe(1);
    expect(results.filter((row) => row === "duplicate_callback").length).toBe(1);
    await cleanup(callSid, phone);
  });

  it("revives dismissal only when call time is after dismissal", async () => {
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const callSidOld = `pg-dismiss-old-${Date.now()}`;
    const callSidNew = `pg-dismiss-new-${Date.now()}`;
    await cleanup(callSidOld, phone);
    await cleanup(callSidNew, phone);

    const startedAtMs = Date.parse("2026-12-01T10:00:00.000Z");
    const dismissedAtMs = Date.parse("2026-12-03T10:00:00.000Z");
    await client.query(
      `INSERT INTO registration_attempts (
        id, "eventId", source, status, phone, "phoneLast10", "lastStep",
        "startedAt", "lastActivityAt", "seminarInterests", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, 'TELEPHONY', 'IN_PROGRESS', $3, $3, 'WELCOME',
        (to_timestamp($4 / 1000.0) AT TIME ZONE 'UTC'),
        (to_timestamp($4 / 1000.0) AT TIME ZONE 'UTC'),
        '{}',
        (to_timestamp($4 / 1000.0) AT TIME ZONE 'UTC'),
        (to_timestamp($4 / 1000.0) AT TIME ZONE 'UTC')
      )`,
      [`rat-tel-${Date.now()}`, eventId, phone, startedAtMs]
    );
    await client.query(
      `INSERT INTO partial_registration_dismissals (
        "eventId", "phoneLast10", "dismissedAt"
      ) VALUES ($1, $2, to_timestamp($3 / 1000.0) AT TIME ZONE 'UTC')`,
      [eventId, phone, dismissedAtMs]
    );

    await processCall({
      callSid: callSidOld,
      phoneLast10: phone,
      callTime: new Date("2026-12-02T10:00:00.000Z"),
    });
    expect(await readAttemptTimestampUtcMs(phone, "startedAt")).toBe(startedAtMs);

    await processCall({
      callSid: callSidNew,
      phoneLast10: phone,
      callTime: new Date("2026-12-05T10:00:00.000Z"),
    });
    expect(await readAttemptTimestampUtcMs(phone, "startedAt")).toBe(
      Date.parse("2026-12-05T10:00:00.000Z")
    );

    await cleanup(callSidOld, phone);
    await cleanup(callSidNew, phone);
  });
});