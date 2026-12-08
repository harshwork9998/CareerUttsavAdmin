import type { PrismaClient } from "@/lib/generated/prisma/client";

import { EXPECTED_SEMINAR_IDS, normalizeTitleKey, TARGET_EVENT_ID } from "./aliases";
import {
  type DatabaseDestinationExpectation,
  verifyDatabaseDestination,
} from "./database-destination";
import { loadConfirmedStudentPreferences } from "./load";
import type { ReconciliationPlanReport, PreferenceRowSnapshot } from "./types";

export async function assertDatabaseDestination(
  prisma: PrismaClient,
  connectionString: string,
  expected: DatabaseDestinationExpectation = {}
): Promise<void> {
  await verifyDatabaseDestination(
    async () => {
      const rows = await prisma.$queryRaw<Array<{ current_database: string }>>`
        SELECT current_database()
      `;
      return rows[0]?.current_database ?? "";
    },
    async () => {
      const rows = await prisma.$queryRaw<Array<{ server_port: number | null }>>`
        SELECT inet_server_port() AS server_port
      `;
      return rows[0]?.server_port ?? null;
    },
    connectionString,
    expected
  );
}

function snapshotKey(row: PreferenceRowSnapshot): string {
  return [
    row.id,
    row.registrationId,
    row.registrationNumber,
    row.seminarId ?? "",
    normalizeTitleKey(row.seminarTitle),
  ].join("|");
}

function multisetEqual(
  projected: PreferenceRowSnapshot[],
  actual: PreferenceRowSnapshot[]
): string[] {
  const errors: string[] = [];
  const projectedKeys = projected.map(snapshotKey).sort();
  const actualKeys = actual.map(snapshotKey).sort();
  if (projectedKeys.length !== actualKeys.length) {
    errors.push(
      `Preference row count mismatch: projected ${projectedKeys.length}, actual ${actualKeys.length}`
    );
  }
  for (let i = 0; i < Math.max(projectedKeys.length, actualKeys.length); i += 1) {
    if (projectedKeys[i] !== actualKeys[i]) {
      errors.push("Preference multiset mismatch against approved projected after set");
      break;
    }
  }
  return errors;
}

export async function validatePostApplyFromDatabase(
  prisma: PrismaClient,
  eventId: string,
  projectedAfterRows: PreferenceRowSnapshot[]
): Promise<string[]> {
  const actualRows = await loadConfirmedStudentPreferences(prisma, eventId);
  return multisetEqual(projectedAfterRows, actualRows);
}

export function validatePostApplyInMemory(
  report: ReconciliationPlanReport,
  seminars: Array<{ id: string; title: string }>
): string[] {
  const errors: string[] = [];
  const seminarIds = new Set(seminars.map((s) => s.id));

  const byReg = new Map<string, typeof report.manifestAfterRows>();
  for (const row of report.manifestAfterRows) {
    const list = byReg.get(row.registrationId) ?? [];
    list.push(row);
    byReg.set(row.registrationId, list);
  }

  for (const [, rows] of byReg) {
    const activeIds = rows.map((r) => r.seminarId).filter(Boolean) as string[];
    const unique = new Set(activeIds);
    if (unique.size !== activeIds.length) {
      errors.push(`Duplicate active seminarId for registration ${rows[0]?.registrationId}`);
    }
  }

  for (const row of report.manifestAfterRows) {
    if (row.seminarId && !seminarIds.has(row.seminarId)) {
      errors.push(`Row ${row.id} has invalid seminarId ${row.seminarId}`);
    }
  }

  if (report.eventId !== TARGET_EVENT_ID) {
    errors.push("Event scope lost after apply");
  }

  for (const expected of EXPECTED_SEMINAR_IDS) {
    if (!seminarIds.has(expected)) {
      errors.push(`Missing seminar master ${expected} in validation set`);
    }
  }

  return errors;
}

export function assertNoOperationsWhenIdempotent(
  first: ReconciliationPlanReport,
  second: ReconciliationPlanReport
): void {
  const total =
    second.proposedUpdates.length +
    second.proposedInserts.length +
    second.proposedDeletes.length;
  if (total > 0) {
    throw new Error(
      `Idempotency failed: second plan proposed ${total} operation(s)`
    );
  }
  if (first.fingerprint !== second.fingerprint) {
    throw new Error("Idempotency failed: fingerprint drift on second plan");
  }
}