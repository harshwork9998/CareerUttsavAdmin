import type { Prisma, PrismaClient } from "@/lib/generated/prisma/client";

import { orderOperationsForApply } from "./collisions";
import type { PlanOperation, ReconciliationManifest, PreferenceRowSnapshot } from "./types";

const DEFAULT_LOCK_TIMEOUT_MS = 8_000;
const DEFAULT_STATEMENT_TIMEOUT_MS = 120_000;

export async function applyReconciliationOperations(
  tx: Prisma.TransactionClient,
  operations: PlanOperation[]
): Promise<void> {
  const ordered = orderOperationsForApply(operations);
  const deletes = ordered.filter((op) => op.type === "delete");
  const updates = ordered.filter((op) => op.type === "update");
  const inserts = ordered.filter((op) => op.type === "insert");

  for (const op of deletes) {
    const current = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (!current) continue;
    if (
      current.seminarId !== op.before.seminarId ||
      current.seminarTitle !== op.before.seminarTitle
    ) {
      throw new Error(
        `Concurrent change detected on row ${op.rowId} before delete (expected before-state mismatch)`
      );
    }
    await tx.registrationSeminar.delete({ where: { id: op.rowId } });
  }

  for (const op of updates) {
    const current = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (!current) {
      throw new Error(`Update target missing: ${op.rowId}`);
    }
    if (
      current.seminarId !== op.before.seminarId ||
      current.seminarTitle !== op.before.seminarTitle
    ) {
      throw new Error(
        `Concurrent change detected on row ${op.rowId} before update (expected before-state mismatch)`
      );
    }
    await tx.registrationSeminar.update({
      where: { id: op.rowId },
      data: {
        seminarId: op.after.seminarId,
        seminarTitle: op.after.seminarTitle,
      },
    });
  }

  for (const op of inserts) {
    const exists = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (exists) {
      throw new Error(`Insert would duplicate row id ${op.rowId}`);
    }
    await tx.registrationSeminar.create({
      data: {
        id: op.rowId,
        registrationId: op.registrationId,
        seminarId: op.after.seminarId,
        seminarTitle: op.after.seminarTitle,
      },
    });
  }
}

function assertCurrentRowsMatchManifestAfter(
  manifestAfterById: Map<string, PreferenceRowSnapshot>,
  row: { id: string; seminarId: string | null; seminarTitle: string }
): void {
  const expected = manifestAfterById.get(row.id);
  if (!expected) return;
  if (
    row.seminarId !== expected.seminarId ||
    row.seminarTitle !== expected.seminarTitle
  ) {
    throw new Error(
      `Rollback blocked: row ${row.id} changed after apply and no longer matches the committed manifest`
    );
  }
}

export async function rollbackFromManifest(
  tx: Prisma.TransactionClient,
  manifest: ReconciliationManifest
): Promise<void> {
  const manifestAfterById = new Map(manifest.afterRows.map((row) => [row.id, row]));
  const touchedRowIds = new Set(manifest.operations.map((op) => op.rowId));

  for (const rowId of touchedRowIds) {
    const current = await tx.registrationSeminar.findUnique({ where: { id: rowId } });
    if (!current) {
      const wasInserted = manifest.operations.some(
        (op) => op.type === "insert" && op.rowId === rowId
      );
      if (wasInserted) continue;
      throw new Error(`Rollback missing row ${rowId}`);
    }
    assertCurrentRowsMatchManifestAfter(manifestAfterById, current);
  }

  const inserted = manifest.operations.filter((op) => op.type === "insert");
  const deleted = manifest.operations.filter((op) => op.type === "delete");
  const updated = manifest.operations.filter((op) => op.type === "update");

  for (const op of inserted) {
    const row = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (!row) continue;
    if (
      row.seminarId !== op.after.seminarId ||
      row.seminarTitle !== op.after.seminarTitle
    ) {
      throw new Error(`Rollback conflict on inserted row ${op.rowId}`);
    }
    await tx.registrationSeminar.delete({ where: { id: op.rowId } });
  }

  for (const op of deleted) {
    const exists = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (exists) {
      throw new Error(`Rollback cannot recreate deleted row ${op.rowId} — row already exists`);
    }
    await tx.registrationSeminar.create({
      data: {
        id: op.rowId,
        registrationId: op.registrationId,
        seminarId: op.before.seminarId,
        seminarTitle: op.before.seminarTitle,
      },
    });
  }

  for (const op of updated) {
    const current = await tx.registrationSeminar.findUnique({ where: { id: op.rowId } });
    if (!current) {
      throw new Error(`Rollback missing updated row ${op.rowId}`);
    }
    if (
      current.seminarId !== op.after.seminarId ||
      current.seminarTitle !== op.after.seminarTitle
    ) {
      throw new Error(`Rollback conflict on updated row ${op.rowId}`);
    }
    await tx.registrationSeminar.update({
      where: { id: op.rowId },
      data: {
        seminarId: op.before.seminarId,
        seminarTitle: op.before.seminarTitle,
      },
    });
  }
}

export type ApplyOptions = {
  lockTimeoutMs?: number;
  statementTimeoutMs?: number;
};

export async function withReadOnlyReconciliationTransaction<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      return fn(tx);
    },
    { isolationLevel: "RepeatableRead" }
  );
}

export async function withReconciliationTransaction<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: ApplyOptions
): Promise<T> {
  const lockTimeoutMs = options?.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const statementTimeoutMs = options?.statementTimeoutMs ?? DEFAULT_STATEMENT_TIMEOUT_MS;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${lockTimeoutMs}ms'`);
      await tx.$executeRawUnsafe(
        `SET LOCAL statement_timeout = '${statementTimeoutMs}ms'`
      );
      return fn(tx);
    },
    {
      isolationLevel: "Serializable",
      maxWait: lockTimeoutMs,
      timeout: statementTimeoutMs,
    }
  );
}