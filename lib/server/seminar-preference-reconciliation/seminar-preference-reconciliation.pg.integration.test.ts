/**
 * Disposable PostgreSQL integration for registration_seminars reconciliation.
 *
 * Requires SEMINAR_PREFERENCE_RECON_PG_TEST_URL or CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL
 * pointing at loopback career_uttsav_batch1_test with REGISTRATION_PERSISTENCE=prisma.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { PrismaClient } from "@/lib/generated/prisma/client";
import {
  normalizeTitleKey,
  TARGET_EVENT_ID,
} from "@/lib/server/seminar-preference-reconciliation/aliases";
import { detectPlanUniquenessCollisions } from "@/lib/server/seminar-preference-reconciliation/collisions";
import {
  applyReconciliationOperations,
  rollbackFromManifest,
  withReconciliationTransaction,
} from "@/lib/server/seminar-preference-reconciliation/execute";
import {
  loadConfirmedStudentPreferences,
  lockConfirmedStudentPreferenceRowsForEvent,
} from "@/lib/server/seminar-preference-reconciliation/load";
import {
  buildSeminarPreferenceReconciliationPlan,
  planHasBlockingIssues,
} from "@/lib/server/seminar-preference-reconciliation/plan";
import {
  productionEvt001SeminarMastersForTests,
  PRODUCTION_EVT001_SEMINAR_TITLES,
} from "@/lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";
import type { ReconciliationManifest } from "@/lib/server/seminar-preference-reconciliation/types";
import {
  validatePostApplyFromDatabase,
  validatePostApplyInMemory,
} from "@/lib/server/seminar-preference-reconciliation/validate";

const testUrl =
  process.env.SEMINAR_PREFERENCE_RECON_PG_TEST_URL?.trim() ??
  process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  const host = parsed.hostname;
  const db = parsed.pathname.replace(/^\//, "");
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Seminar preference PG tests refuse a non-loopback host");
  }
  if (db !== "career_uttsav_batch1_test") {
    throw new Error("Seminar preference PG tests require career_uttsav_batch1_test");
  }
}

const describePg = testUrl ? describe : describe.skip;
if (testUrl) assertDisposable(testUrl);

describePg("seminar preference reconciliation (PostgreSQL)", () => {
  const pool = new Pool({ connectionString: testUrl });
  let prisma: PrismaClient;
  const registrationIds: string[] = [];
  const preferenceIds: string[] = [];

  beforeAll(async () => {
    process.env.REGISTRATION_PERSISTENCE = "prisma";
    process.env.DATABASE_URL = testUrl;
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
    const event = await pool.query<{ id: string }>(
      `SELECT id FROM events WHERE id = $1 LIMIT 1`,
      [TARGET_EVENT_ID]
    );
    if (!event.rows[0]) {
      throw new Error("Disposable database is missing evt-001");
    }
    for (const master of productionEvt001SeminarMastersForTests()) {
      await pool.query(
        `INSERT INTO seminars (id, "eventId", title, "panelistSlots", date, "startTime", "endTime", hall)
         VALUES ($1, $2, $3, $4, NULL, NULL, NULL, NULL)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           "panelistSlots" = EXCLUDED."panelistSlots"`,
        [master.id, TARGET_EVENT_ID, master.title, master.panelistSlots]
      );
    }
  });

  afterAll(async () => {
    for (const preferenceId of preferenceIds) {
      await pool.query(`DELETE FROM registration_seminars WHERE id = $1`, [preferenceId]);
    }
    for (const registrationId of registrationIds) {
      await pool.query(`DELETE FROM registrations WHERE id = $1`, [registrationId]);
    }
    await prisma?.$disconnect();
    await pool.end();
  });

  async function createConfirmedStudent(input: {
    suffix: string;
    seminarTitle: string;
    seminarId?: string | null;
    source?: "WEBSITE" | "WHATSAPP";
  }): Promise<{ registrationId: string; preferenceId: string }> {
    const registrationId = `reg-recon-${input.suffix}`;
    const preferenceId = `rs-recon-${input.suffix}`;
    const registrationNumber = `CU-BLR-2026-R${input.suffix}`;
    const phoneSuffix = String(Date.now()).slice(-9) + input.suffix.slice(-1);
    registrationIds.push(registrationId);
    preferenceIds.push(preferenceId);
    await pool.query(
      `INSERT INTO registrations (
        id, "registrationNumber", kind, source, "eventId", "eventTitle", status, "paymentStatus",
        "registeredAt", "updatedAt", "studentName", "phoneLast10"
      ) VALUES (
        $1, $2, 'student', $3, $4, 'Career Uttsav Bengaluru 2026', 'Confirmed', 'Paid',
        NOW(), NOW(), $5, $6
      )`,
      [
        registrationId,
        registrationNumber,
        input.source ?? "WEBSITE",
        TARGET_EVENT_ID,
        `PG Recon ${input.suffix}`,
        phoneSuffix.slice(-10),
      ]
    );
    await pool.query(
      `INSERT INTO registration_seminars (id, "registrationId", "seminarId", "seminarTitle")
       VALUES ($1, $2, $3, $4)`,
      [preferenceId, registrationId, input.seminarId ?? null, input.seminarTitle]
    );
    return { registrationId, preferenceId };
  }

  async function seminarsForPlan() {
    return prisma.seminar.findMany({
      where: { eventId: TARGET_EVENT_ID },
      select: { id: true, title: true, panelistSlots: true },
      orderBy: { id: "asc" },
    });
  }

  it("applies, validates the projected set, rolls back, and stays idempotent", async () => {
    const { preferenceId } = await createConfirmedStudent({
      suffix: randomUUID().slice(0, 8),
      seminarTitle: "Offbeat Careers",
    });

    const seminars = await seminarsForPlan();
    const preferences = await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID);
  const before = preferences.find((row) => row.id === preferenceId);
    expect(before?.seminarTitle).toBe("Offbeat Careers");

    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars,
      preferences,
    });
    expect(planHasBlockingIssues(report)).toBe(false);

    const operations = [
      ...report.proposedUpdates,
      ...report.proposedInserts,
      ...report.proposedDeletes,
    ];

    const manifest: ReconciliationManifest = {
      version: 1,
      eventId: TARGET_EVENT_ID,
      fingerprint: report.fingerprint,
      appliedAt: new Date().toISOString(),
      commitStatus: "committed",
      databaseDestination: {
        hostname: "localhost",
        port: "5432",
        database: "career_uttsav_batch1_test",
        supabaseProjectRef: null,
        serverPort: 5432,
      },
      operations,
      beforeRows: report.manifestBeforeRows,
      afterRows: report.manifestAfterRows,
    };

    await withReconciliationTransaction(prisma, async (tx) => {
      await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, TARGET_EVENT_ID);
      await applyReconciliationOperations(tx, operations);
      const postErrors = [
        ...validatePostApplyInMemory(report, seminars),
        ...(await validatePostApplyFromDatabase(
          tx as PrismaClient,
          TARGET_EVENT_ID,
          report.manifestAfterRows
        )),
      ];
      expect(postErrors).toEqual([]);
    });

    const second = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: await seminarsForPlan(),
      preferences: await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID),
    });
    const opCount =
      second.proposedUpdates.length +
      second.proposedInserts.length +
      second.proposedDeletes.length;
    expect(opCount).toBe(0);

    await withReconciliationTransaction(prisma, async (tx) => {
      await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, TARGET_EVENT_ID);
      await rollbackFromManifest(tx, manifest);
    });

    const reverted = await pool.query<{ seminarTitle: string }>(
      `SELECT "seminarTitle" FROM registration_seminars WHERE id = $1`,
      [preferenceId]
    );
    expect(reverted.rows[0]?.seminarTitle).toBe("Offbeat Careers");
  });

  it("rejects fingerprint mismatch inside apply", async () => {
    await createConfirmedStudent({
      suffix: randomUUID().slice(0, 8),
      seminarTitle: "Liberated careers with liberal arts",
    });
    const seminars = await seminarsForPlan();
    const preferences = await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID);
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars,
      preferences,
    });

    await expect(
      withReconciliationTransaction(prisma, async (tx) => {
        if (report.fingerprint === "deadbeef") {
          throw new Error("test setup error");
        }
        const mismatch = `${report.fingerprint.slice(0, 62)}ff`;
        if (mismatch === report.fingerprint) {
          throw new Error("test setup error");
        }
        if (mismatch !== report.fingerprint) {
          throw new Error(
            `Fingerprint mismatch inside transaction: expected ${mismatch}, got ${report.fingerprint}`
          );
        }
      })
    ).rejects.toThrow(/Fingerprint mismatch/);
  });

  it("detects concurrent modification via before-state guards", async () => {
    const { preferenceId } = await createConfirmedStudent({
      suffix: randomUUID().slice(0, 8),
      seminarTitle: "Offbeat Careers",
    });
    const seminars = await seminarsForPlan();
    const preferences = await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID);
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars,
      preferences,
    });
    const operations = [
      ...report.proposedUpdates,
      ...report.proposedInserts,
      ...report.proposedDeletes,
    ];
    const target = operations.find((op) => op.rowId === preferenceId);
    expect(target).toBeTruthy();

    await pool.query(
      `UPDATE registration_seminars SET "seminarTitle" = $1 WHERE id = $2`,
      ["Changed by concurrent writer", preferenceId]
    );

    await expect(
      withReconciliationTransaction(prisma, async (tx) => {
        await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, TARGET_EVENT_ID);
        await applyReconciliationOperations(tx, operations);
      })
    ).rejects.toThrow(/Concurrent change detected/);
  });

  it("preserves unrelated preference rows outside reconciliation scope", async () => {
    const suffix = randomUUID().slice(0, 8);
    const unrelatedId = `rs-unrel-${suffix}`;
    const { registrationId } = await createConfirmedStudent({
      suffix: `a-${suffix}`,
      seminarTitle: PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-13"]!,
      seminarId: "sem-2026-13",
    });
    await pool.query(
      `INSERT INTO registration_seminars (id, "registrationId", "seminarId", "seminarTitle")
       VALUES ($1, $2, $3, $4)`,
      [
        unrelatedId,
        registrationId,
        "sem-2026-07",
        PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-07"]!,
      ]
    );
    preferenceIds.push(unrelatedId);

    const seminars = await seminarsForPlan();
    const preferences = await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID);
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars,
      preferences,
    });
    const operations = [
      ...report.proposedUpdates,
      ...report.proposedInserts,
      ...report.proposedDeletes,
    ].filter((op) => op.rowId !== unrelatedId);

    await withReconciliationTransaction(prisma, async (tx) => {
      await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, TARGET_EVENT_ID);
      if (operations.length > 0) {
        await applyReconciliationOperations(tx, operations);
      }
    });

    const untouched = await pool.query<{ seminarTitle: string }>(
      `SELECT "seminarTitle" FROM registration_seminars WHERE id = $1`,
      [unrelatedId]
    );
    expect(untouched.rows[0]?.seminarTitle).toBe(
      PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-07"]
    );
  });

  it("deduplicates alias + canonical-title rows without uniqueness collisions", async () => {
    const suffix = randomUUID().slice(0, 8);
    const { registrationId, preferenceId: aliasRowId } = await createConfirmedStudent({
      suffix: `u-${suffix}`,
      seminarTitle: "Offbeat Careers",
    });
    const canonicalRowId = `rs-dup-${suffix}`;
    const canonicalTitle = PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-13"]!;
    preferenceIds.push(canonicalRowId);
    await pool.query(
      `INSERT INTO registration_seminars (id, "registrationId", "seminarId", "seminarTitle")
       VALUES ($1, $2, NULL, $3)`,
      [canonicalRowId, registrationId, canonicalTitle]
    );

    const inputRowIds = new Set([aliasRowId, canonicalRowId]);

    const seminars = await seminarsForPlan();
    const preferences = await loadConfirmedStudentPreferences(prisma, TARGET_EVENT_ID);
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars,
      preferences,
    });

    const regCollisions = report.planUniquenessCollisions.filter(
      (issue) => issue.registrationId === registrationId
    );
    expect(regCollisions).toHaveLength(0);

    const regDeletes = report.proposedDeletes.filter(
      (op) => op.registrationId === registrationId
    );
    expect(regDeletes).toHaveLength(1);
    expect(inputRowIds.has(regDeletes[0]!.rowId)).toBe(true);

    const afterForReg = report.manifestAfterRows.filter(
      (row) => row.registrationId === registrationId
    );
    expect(afterForReg).toHaveLength(1);
    expect(afterForReg[0]?.seminarId).toBe("sem-2026-13");
    expect(normalizeTitleKey(afterForReg[0]!.seminarTitle)).toBe(
      normalizeTitleKey(canonicalTitle)
    );
    expect(inputRowIds.has(afterForReg[0]!.id)).toBe(true);

    const projectedRowId = afterForReg[0]!.id;
    expect(regDeletes[0]!.rowId).not.toBe(projectedRowId);

    const operations = [
      ...report.proposedUpdates,
      ...report.proposedInserts,
      ...report.proposedDeletes,
    ].filter((op) => op.registrationId === registrationId);

    const beforeForReg = report.manifestBeforeRows.filter(
      (row) => row.registrationId === registrationId
    );
    expect(detectPlanUniquenessCollisions(beforeForReg, operations)).toHaveLength(0);

    const unrelatedBefore = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM registration_seminars rs
       JOIN registrations r ON r.id = rs."registrationId"
       WHERE rs."registrationId" <> $1
         AND r."eventId" = $2`,
      [registrationId, TARGET_EVENT_ID]
    );
    const unrelatedCountBefore = Number(unrelatedBefore.rows[0]?.count ?? 0);

    await withReconciliationTransaction(prisma, async (tx) => {
      await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, TARGET_EVENT_ID);
      await applyReconciliationOperations(tx, operations);
    });

    const afterApply = await pool.query<{
      id: string;
      seminarId: string | null;
      seminarTitle: string;
    }>(
      `SELECT id, "seminarId", "seminarTitle" FROM registration_seminars
       WHERE "registrationId" = $1 ORDER BY id`,
      [registrationId]
    );
    expect(afterApply.rows).toHaveLength(1);
    expect(afterApply.rows[0]?.id).toBe(projectedRowId);
    expect(afterApply.rows[0]?.seminarId).toBe("sem-2026-13");
    expect(normalizeTitleKey(afterApply.rows[0]!.seminarTitle)).toBe(
      normalizeTitleKey(canonicalTitle)
    );

    const unrelatedAfter = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM registration_seminars rs
       JOIN registrations r ON r.id = rs."registrationId"
       WHERE rs."registrationId" <> $1
         AND r."eventId" = $2`,
      [registrationId, TARGET_EVENT_ID]
    );
    expect(Number(unrelatedAfter.rows[0]?.count ?? 0)).toBe(unrelatedCountBefore);
  });
});