/**
 * PostgreSQL integration tests for Batch 1 category-phone triggers.
 * Not mocked — requires a disposable database with this migration applied.
 *
 * Set REGISTRATION_CATEGORY_PHONE_PG_TEST_URL (never use production).
 * Each test rolls back; no persistent writes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const testUrl = process.env.REGISTRATION_CATEGORY_PHONE_PG_TEST_URL?.trim();
const describePg = testUrl ? describe : describe.skip;

describePg("registration category phone triggers (PostgreSQL)", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: testUrl });
    await client.connect();
    const { rows } = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM pg_proc
        WHERE proname = 'enforce_registration_category_phone_capacity'
      ) AS exists`
    );
    if (!rows[0]?.exists) {
      throw new Error(
        "REGISTRATION_CATEGORY_PHONE_PG_TEST_URL is set but Batch 1 trigger functions are missing — apply migrations on a disposable database first."
      );
    }
  });

  afterAll(async () => {
    await client?.end();
  });

  it("allows unrelated field updates on a legacy-group row without clearing the group", async () => {
    const event = await client.query<{ id: string }>(
      `SELECT id FROM events ORDER BY id LIMIT 1`
    );
    if (!event.rows[0]) return;

    const eventId = event.rows[0].id;
    const phone = `98765${String(Date.now()).slice(-5)}`;
    const last10 = phone.slice(-10);
    const id = `test-legacy-unrelated-${Date.now()}`;
    const groupId = `legacy:partner_registration:${eventId}:${last10}`;

    await client.query("BEGIN");
    try {
      await client.query(
        `INSERT INTO "registration_category_phone_duplicate_allowances" (
          "eventId", "kind", "phoneLast10", "maxRows", "updatedAt"
        ) VALUES ($1, 'partner_registration', $2, 2, NOW())`,
        [eventId, last10]
      );
      await client.query(
        `INSERT INTO registrations (
          id, "registrationNumber", kind, source, "eventId", "eventTitle",
          status, "paymentStatus", "registeredAt", "updatedAt",
          "partnerRegContactNumber", "partnerRegContactPhoneLast10",
          "legacyCategoryPhoneDuplicateGroupId"
        ) VALUES (
          $1, $2, 'partner_registration', 'UNKNOWN', $3, 'Test',
          'Confirmed', 'Waived', NOW(), NOW(),
          $4, $5, $6
        )`,
        [id, `CU-TST-${id}`, eventId, phone, last10, groupId]
      );
      const before = await client.query<{ legacy: string | null }>(
        `SELECT "legacyCategoryPhoneDuplicateGroupId" AS legacy FROM registrations WHERE id = $1`,
        [id]
      );
      await client.query(
        `UPDATE registrations SET "partnerRegInstitutionName" = $2 WHERE id = $1`,
        [id, "Updated institution"]
      );
      const after = await client.query<{ legacy: string | null }>(
        `SELECT "legacyCategoryPhoneDuplicateGroupId" AS legacy FROM registrations WHERE id = $1`,
        [id]
      );
      expect(after.rows[0]?.legacy).toBe(before.rows[0]?.legacy);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("serializes concurrent first-row inserts on the same category phone key", async () => {
    const event = await client.query<{ id: string }>(
      `SELECT id FROM events ORDER BY id LIMIT 1`
    );
    if (!event.rows[0]) return;

    const eventId = event.rows[0].id;
    const phone = `98760${String(Date.now()).slice(-5)}`;
    const last10 = phone.slice(-10);

    const clientA = new Client({ connectionString: testUrl });
    const clientB = new Client({ connectionString: testUrl });
    await clientA.connect();
    await clientB.connect();

    const insertOne = async (client: Client, suffix: string) => {
      const stamp = Date.now();
      const id = `test-concurrent-${suffix}-${stamp}`;
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO registrations (
            id, "registrationNumber", kind, source, "eventId", "eventTitle",
            status, "paymentStatus", "registeredAt", "updatedAt",
            "partnerRegContactNumber", "partnerRegContactPhoneLast10"
          ) VALUES (
            $1, $2, 'partner_registration', 'UNKNOWN', $3, 'Test',
            'Confirmed', 'Waived', NOW(), NOW(), $4, $5
          )`,
          [id, `CU-TST-${suffix}-${stamp}`, eventId, phone, last10]
        );
        await new Promise((resolve) => setTimeout(resolve, 150));
        await client.query("COMMIT");
        return { ok: true as const };
      } catch (error) {
        await client.query("ROLLBACK");
        const message = error instanceof Error ? error.message : "";
        return { ok: false as const, message };
      }
    };

    try {
      const [outA, outB] = await Promise.all([
        insertOne(clientA, "a"),
        insertOne(clientB, "b"),
      ]);
      const successes = [outA, outB].filter((row) => row.ok).length;
      const failures = [outA, outB].filter((row) => !row.ok).length;
      expect(successes).toBe(1);
      expect(failures).toBe(1);
      const failed = [outA, outB].find((row) => !row.ok);
      expect(failed?.message).toMatch(/duplicate_category_phone|unique/i);
    } finally {
      await clientA.query("ROLLBACK").catch(() => undefined);
      await clientB.query("ROLLBACK").catch(() => undefined);
      await clientA.end();
      await clientB.end();
    }
  });

  it("clears legacy group id when normalized phone changes", async () => {
    const event = await client.query<{ id: string }>(
      `SELECT id FROM events ORDER BY id LIMIT 1`
    );
    if (!event.rows[0]) return;

    const eventId = event.rows[0].id;
    const phoneA = `98761${String(Date.now()).slice(-5)}`;
    const phoneB = `98762${String(Date.now()).slice(-5)}`;
    const last10A = phoneA.slice(-10);
    const id = `test-legacy-phone-${Date.now()}`;
    const groupId = `legacy:partner_registration:${eventId}:${last10A}`;

    await client.query("BEGIN");
    try {
      await client.query(
        `INSERT INTO "registration_category_phone_duplicate_allowances" (
          "eventId", "kind", "phoneLast10", "maxRows", "updatedAt"
        ) VALUES ($1, 'partner_registration', $2, 2, NOW())`,
        [eventId, last10A]
      );
      await client.query(
        `INSERT INTO registrations (
          id, "registrationNumber", kind, source, "eventId", "eventTitle",
          status, "paymentStatus", "registeredAt", "updatedAt",
          "partnerRegContactNumber", "partnerRegContactPhoneLast10",
          "legacyCategoryPhoneDuplicateGroupId"
        ) VALUES (
          $1, $2, 'partner_registration', 'UNKNOWN', $3, 'Test',
          'Confirmed', 'Waived', NOW(), NOW(),
          $4, $5, $6
        )`,
        [id, `CU-TST-${id}`, eventId, phoneA, last10A, groupId]
      );
      await client.query(
        `UPDATE registrations
         SET "partnerRegContactNumber" = $2,
             "partnerRegContactPhoneLast10" = $3
         WHERE id = $1`,
        [id, phoneB, phoneB.slice(-10)]
      );
      const { rows } = await client.query<{ legacy: string | null }>(
        `SELECT "legacyCategoryPhoneDuplicateGroupId" AS legacy FROM registrations WHERE id = $1`,
        [id]
      );
      expect(rows[0]?.legacy).toBeNull();
    } finally {
      await client.query("ROLLBACK");
    }
  });
});