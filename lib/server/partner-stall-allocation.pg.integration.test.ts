/**
 * Requires:
 * - CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL -> loopback disposable career_uttsav_batch1_test
 * - PARTNER_PERSISTENCE=prisma (via run-with-pg-test-env.mjs / .env.pg.test.local)
 * - REGISTRATION_PERSISTENCE=prisma (via run-with-pg-test-env.mjs)
 * - Migration 20261207183000_partner_event_stall_allocation applied
 */
import { randomUUID } from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";

import { isPrismaPartnerPersistence } from "@/lib/server/partner-persistence-mode";
import {
  createPartnerForApi,
  deletePartnerForApi,
  getPartnerByIdForApi,
  updatePartnerForApi,
} from "@/lib/server/partner-service";
import type { Partner, PartnerEventPartnership } from "@/types";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function partnershipWithStalls(
  stallRows: Array<{ identifier: string; stallSizeOption?: string }>
): PartnerEventPartnership {
  return {
    eventId: "evt-001",
    deliverables: [
      {
        id: "d1",
        key: "stallSize",
        label: "Stall",
        included: true,
        option: "6 (3x2)",
      },
    ],
    seminarSlotCount: 0,
    stallAllocations:
      stallRows.length > 0
        ? stallRows.map((row, index) => ({
            identifier: row.identifier,
            identifierKey: row.identifier.trim().toLowerCase(),
            stallSizeOption: row.stallSizeOption,
            sortOrder: index,
          }))
        : undefined,
  };
}

function basePartner(id: string, stallId: string, eventId = "evt-001"): Partner {
  const suffix = randomUUID().slice(0, 8);
  return {
    id,
    name: `Stall PG ${stallId}`,
    city: "Bangalore",
    state: "Karnataka",
    primaryContact: {
      name: "T",
      designation: "",
      phone: "9000000000",
      email: `stall-${suffix}@pg-test.in`,
    },
    secondaryContact: {
      name: "",
      designation: "",
      phone: "",
      email: "",
    },
    eventIds: [eventId],
    relationshipOwner: {
      organization: "K2",
      managerName: "",
      managerPhone: "",
      managerEmail: "",
    },
    stage: "Confirmed",
    stageRemarks: [],
    eventPartnerships: [partnershipWithStalls([{ identifier: stallId }])].map(
      (row) => ({ ...row, eventId })
    ),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe.skipIf(!testUrl || !isPrismaPartnerPersistence())(
  "partner stall allocation PostgreSQL",
  () => {
    const pool = new Pool({ connectionString: testUrl });
    const createdIds: string[] = [];

    beforeAll(async () => {
      const db = await pool.query<{ db: string }>("SELECT current_database() AS db");
      expect(db.rows[0]?.db).toBe("career_uttsav_batch1_test");
      const host = await pool.query<{ addr: string }>(
        "SELECT inet_server_addr()::text AS addr"
      );
      const addr = host.rows[0]?.addr?.split("/")[0];
      if (addr && addr !== "127.0.0.1" && addr !== "::1") {
        throw new Error(`Refusing non-loopback PG host: ${addr}`);
      }
      const table = await pool.query<{ reg: string | null }>(
        `SELECT to_regclass('public.partner_event_stall_allocations')::text AS reg`
      );
      expect(table.rows[0]?.reg).toBe("partner_event_stall_allocations");
    });

    afterAll(async () => {
      for (const id of [...createdIds].reverse()) {
        await deletePartnerForApi(id);
      }
      await pool.end();
    });

    it("persists single and multiple stall identifiers", async () => {
      const id = `partner-stall-${randomUUID()}`;
      createdIds.push(id);
      const partner: Partner = {
        ...basePartner(id, "KP-G1"),
        eventPartnerships: [
          partnershipWithStalls([{ identifier: "KP-G1" }, { identifier: "KP-G2" }]),
        ],
      };
      const result = await createPartnerForApi(partner);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const loaded = await getPartnerByIdForApi(id);
      expect(loaded?.eventPartnerships?.[0].stallAllocations?.map((r) => r.identifier)).toEqual(
        ["KP-G1", "KP-G2"]
      );
    });

    it("enforces case-normalized cross-partner uniqueness", async () => {
      const stall = `PG-${randomUUID().slice(0, 8)}`;
      const firstId = `partner-stall-${randomUUID()}`;
      const secondId = `partner-stall-${randomUUID()}`;
      createdIds.push(firstId, secondId);

      expect((await createPartnerForApi(basePartner(firstId, stall))).ok).toBe(true);
      const conflict = await createPartnerForApi(
        basePartner(secondId, stall.toLowerCase())
      );
      expect(conflict.ok).toBe(false);
      if (!conflict.ok) expect(conflict.error).toMatch(/already allocated/i);
    });

    it("rejects duplicate identifiers within one partner save", async () => {
      const id = `partner-stall-${randomUUID()}`;
      createdIds.push(id);
      const partner: Partner = {
        ...basePartner(id, "A1"),
        eventPartnerships: [
          partnershipWithStalls([
            { identifier: "EP5" },
            { identifier: "ep5" },
          ]),
        ],
      };
      const result = await createPartnerForApi(partner);
      expect(result.ok).toBe(false);
    });

    it("replaces and removes allocations on update", async () => {
      const id = `partner-stall-${randomUUID()}`;
      createdIds.push(id);
      const created = await createPartnerForApi(basePartner(id, "EDIT-1"));
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const updated = await updatePartnerForApi(id, {
        eventPartnerships: [
          partnershipWithStalls([{ identifier: "EDIT-2" }, { identifier: "EDIT-3" }]),
        ],
      });
      expect(updated.ok).toBe(true);
      if (!updated.ok) return;
      expect(
        updated.partner.eventPartnerships?.[0].stallAllocations?.map((r) => r.identifier)
      ).toEqual(["EDIT-2", "EDIT-3"]);

      const cleared = await updatePartnerForApi(id, {
        eventPartnerships: [
          {
            ...partnershipWithStalls([]),
            stallAllocations: [],
          },
        ],
      });
      expect(cleared.ok).toBe(true);
      if (!cleared.ok) return;
      expect(cleared.partner.eventPartnerships?.[0].stallAllocations ?? []).toHaveLength(0);
    });

    it("stores individual stall dimension overrides", async () => {
      const id = `partner-stall-${randomUUID()}`;
      createdIds.push(id);
      const partner: Partner = {
        ...basePartner(id, "MULTI-A"),
        eventPartnerships: [
          partnershipWithStalls([
            { identifier: "MULTI-A", stallSizeOption: "6 (3x2)" },
            { identifier: "MULTI-B", stallSizeOption: "24 (6x4)" },
          ]),
        ],
      };
      const created = await createPartnerForApi(partner);
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const b = created.partner.eventPartnerships?.[0].stallAllocations?.find(
        (row) => row.identifier === "MULTI-B"
      );
      expect(b?.fabrication?.stallSizeOption).toBe("24 (6x4)");
      expect(b?.fabrication?.sideWall.quantity).toBe(2);
    });

    it("handles concurrent conflicting allocation requests", async () => {
      const stall = `RACE-${randomUUID().slice(0, 8)}`;
      const firstId = `partner-stall-${randomUUID()}`;
      const secondId = `partner-stall-${randomUUID()}`;
      createdIds.push(firstId, secondId);

      const [a, b] = await Promise.all([
        createPartnerForApi(basePartner(firstId, stall)),
        createPartnerForApi(basePartner(secondId, stall)),
      ]);
      const successes = [a, b].filter((row) => row.ok);
      const failures = [a, b].filter((row) => !row.ok);
      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
    });

    it("scopes uniqueness per event", async () => {
      const stall = `EVT-${randomUUID().slice(0, 8)}`;
      const firstId = `partner-stall-${randomUUID()}`;
      const secondId = `partner-stall-${randomUUID()}`;
      createdIds.push(firstId, secondId);

      const evt2 = await pool.query<{ id: string }>(
        `SELECT id FROM events WHERE id <> 'evt-001' LIMIT 1`
      );
      if (!evt2.rows[0]?.id) return;

      expect((await createPartnerForApi(basePartner(firstId, stall, "evt-001"))).ok).toBe(
        true
      );
      const otherEvent = await createPartnerForApi(
        basePartner(secondId, stall, evt2.rows[0].id)
      );
      expect(otherEvent.ok).toBe(true);
    });
  }
);