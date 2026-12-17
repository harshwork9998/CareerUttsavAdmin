import { createHash, randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";

import { analyzeBulkRows, type BulkRowDecision } from "@/lib/bulk-registration/analyze";
import {
  BULK_BATCH_SIZE,
  BULK_MSG,
  BULK_REQUEST_BUDGET_MS,
} from "@/lib/bulk-registration/constants";
import { bulkImportProgressView } from "@/lib/bulk-registration/progress";
import { bulkSeminarColumns } from "@/lib/bulk-registration/columns";
import {
  normalizeBulkDefaults,
  type BulkBatchDefaults,
} from "@/lib/bulk-registration/defaults";
import { assertBulkUpload, parseBulkWorkbook } from "@/lib/bulk-registration/parse-workbook";
import {
  buildBulkTableWorkbook,
  rejectedDownloadHeaders,
} from "@/lib/bulk-registration/result-workbook";
import { buildBulkRegistrationTemplate } from "@/lib/bulk-registration/template";
import type {
  BulkImportHistoryItem,
  BulkImportProgress,
  BulkPreview,
} from "@/lib/bulk-registration/types";
import type { RegistrationAttributionSnapshot } from "@/lib/lead-attribution/snapshot";
import { listEventsForApi } from "@/lib/server/event-service";
import { prisma } from "@/lib/server/prisma";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import { createStudentRegistration } from "@/lib/server/registration-service";
import type { Event } from "@/types";

type StoredDefaults = {
  defaults: BulkBatchDefaults;
  attribution: RegistrationAttributionSnapshot | null;
  validRows?: number;
};

type ServiceError = { ok: false; status: number; error: string };

function fingerprintOf(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function requireDatabase(): ServiceError | null {
  if (!isPrismaRegistrationPersistence()) {
    return {
      ok: false,
      status: 503,
      error: "Bulk registration import is available only when registration data is stored in the database.",
    };
  }
  return null;
}

async function loadEvent(eventId: string): Promise<Event | ServiceError> {
  const events = await listEventsForApi();
  const event = events.find((item) => item.id === eventId.trim());
  if (!event) return { ok: false, status: 400, error: "Selected event was not found." };
  if ((event.seminars ?? []).length === 0) {
    return { ok: false, status: 400, error: "This event has no active seminars." };
  }
  return event;
}

function isEvent(value: Event | ServiceError): value is Event {
  return !("ok" in value);
}

async function existingKeys(input: {
  eventId: string;
  importId?: string;
  phones: string[];
  emails: string[];
}): Promise<{ phones: Set<string>; emails: Set<string> }> {
  const phones = new Set<string>();
  const emails = new Set<string>();
  if (input.phones.length === 0 && input.emails.length === 0) {
    return { phones, emails };
  }
  const match: Prisma.RegistrationWhereInput[] = [];
  if (input.phones.length > 0) match.push({ phoneLast10: { in: input.phones } });
  if (input.emails.length > 0) match.push({ emailNormalized: { in: input.emails } });
  const records = await prisma.registration.findMany({
    where: {
      eventId: input.eventId,
      kind: "student",
      AND: [
        { OR: match },
        input.importId
          ? { OR: [{ bulkImportId: null }, { NOT: { bulkImportId: input.importId } }] }
          : {},
      ],
    },
    select: { phoneLast10: true, emailNormalized: true },
  });
  for (const record of records) {
    if (record.phoneLast10) phones.add(record.phoneLast10);
    if (record.emailNormalized) emails.add(record.emailNormalized);
  }
  return { phones, emails };
}

async function decisionsFor(
  event: Event,
  bytes: Buffer,
  defaults: BulkBatchDefaults,
  importId?: string
): Promise<{ ok: true; decisions: BulkRowDecision[]; preview: BulkPreview } | ServiceError> {
  const parsed = parseBulkWorkbook(bytes, event);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
  const phones = new Set<string>();
  const emails = new Set<string>();
  const preliminary = analyzeBulkRows({
    event,
    rows: parsed.rows,
    defaults,
    existingPhones: phones,
    existingEmails: emails,
  });
  const phoneList = preliminary.decisions
    .map((row) => row.phoneLast10)
    .filter((value): value is string => Boolean(value));
  const emailList = preliminary.decisions
    .map((row) => row.emailNormalized)
    .filter((value): value is string => Boolean(value));
  const existing = await existingKeys({
    eventId: event.id,
    importId,
    phones: phoneList,
    emails: emailList,
  });
  const analyzed = analyzeBulkRows({
    event,
    rows: parsed.rows,
    defaults,
    existingPhones: existing.phones,
    existingEmails: existing.emails,
  });
  return { ok: true, decisions: analyzed.decisions, preview: analyzed.preview };
}

export async function buildBulkTemplateDownload(
  eventId: string
): Promise<{ ok: true; fileName: string; bytes: Buffer } | ServiceError> {
  const unavailable = requireDatabase();
  if (unavailable) return unavailable;
  const event = await loadEvent(eventId);
  if (!isEvent(event)) return event;
  const bytes = await buildBulkRegistrationTemplate(event);
  const safeName = event.title.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "event";
  return { ok: true, fileName: `${safeName}-student-registration-template.xlsx`, bytes };
}

export async function previewBulkRegistration(input: {
  eventId: string;
  fileName: string;
  bytes: Buffer;
  defaults: Partial<BulkBatchDefaults> | null;
}): Promise<{ ok: true; preview: BulkPreview } | ServiceError> {
  const unavailable = requireDatabase();
  if (unavailable) return unavailable;
  const fileError = assertBulkUpload(input.fileName, input.bytes);
  if (fileError) return { ok: false, status: 400, error: fileError };
  const event = await loadEvent(input.eventId);
  if (!isEvent(event)) return event;
  const normalized = normalizeBulkDefaults(input.defaults);
  if (!normalized.ok) return { ok: false, status: 400, error: normalized.error };
  const analyzed = await decisionsFor(event, input.bytes, normalized.defaults);
  if (!analyzed.ok) return analyzed;
  return { ok: true, preview: analyzed.preview };
}

export async function rejectedPreviewWorkbook(input: {
  eventId: string;
  fileName: string;
  bytes: Buffer;
  defaults: Partial<BulkBatchDefaults> | null;
}): Promise<{ ok: true; bytes: Buffer } | ServiceError> {
  const preview = await previewBulkRegistration(input);
  if (!preview.ok) return preview;
  const event = await loadEvent(input.eventId);
  if (!isEvent(event)) return event;
  const seminars = bulkSeminarColumns(event.seminars ?? []);
  const headers = rejectedDownloadHeaders(seminars.map((column) => column.header));
  const rows = preview.preview.rejected.map((row) => [
    row.excelRowNumber,
    row.reasons.join(" "),
    ...headers.slice(2).map((header) => row.cells[header] ?? ""),
  ]);
  return { ok: true, bytes: buildBulkTableWorkbook(headers, rows) };
}

function progressFrom(
  record: {
    id: string;
    status: "IMPORTING" | "COMPLETED" | "FAILED";
    totalRows: number;
    successCount: number;
    rejectedCount: number;
    lastError: string | null;
    batchDefaults: unknown;
  },
  pendingCount: number,
  busy = false
): BulkImportProgress {
  const stored = record.batchDefaults as StoredDefaults | null;
  return bulkImportProgressView({
    id: record.id,
    status: record.status,
    totalRows: record.totalRows,
    successCount: record.successCount,
    rejectedCount: record.rejectedCount,
    pendingCount,
    lastError: record.lastError,
    validRows: stored?.validRows,
    busy,
  });
}

async function readProgress(importId: string, busy = false): Promise<BulkImportProgress | null> {
  const record = await prisma.bulkRegistrationImport.findUnique({ where: { id: importId } });
  if (!record) return null;
  const groups = await prisma.bulkRegistrationImportRow.groupBy({
    by: ["status"],
    where: { importId },
    _count: { _all: true },
  });
  const count = (status: "PENDING" | "PROCESSING" | "IMPORTED" | "REJECTED") =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  return progressFrom(
    {
      ...record,
      successCount: count("IMPORTED"),
      rejectedCount: count("REJECTED"),
    },
    count("PENDING") + count("PROCESSING"),
    busy
  );
}

export async function startBulkImport(input: {
  eventId: string;
  fileName: string;
  bytes: Buffer;
  defaults: Partial<BulkBatchDefaults> | null;
  sendEmail: boolean;
  createdById: string;
}): Promise<{ ok: true; progress: BulkImportProgress } | ServiceError> {
  const unavailable = requireDatabase();
  if (unavailable) return unavailable;
  const fileError = assertBulkUpload(input.fileName, input.bytes);
  if (fileError) return { ok: false, status: 400, error: fileError };
  const event = await loadEvent(input.eventId);
  if (!isEvent(event)) return event;
  const normalized = normalizeBulkDefaults(input.defaults);
  if (!normalized.ok) return { ok: false, status: 400, error: normalized.error };

  const fingerprint = fingerprintOf(input.bytes);
  const existing = await prisma.bulkRegistrationImport.findUnique({
    where: { eventId_fileFingerprint: { eventId: event.id, fileFingerprint: fingerprint } },
  });
  if (existing?.status === "COMPLETED") {
    return { ok: false, status: 409, error: BULK_MSG.alreadyImported };
  }
  if (existing) {
    const progress = await readProgress(existing.id);
    return progress
      ? { ok: true, progress }
      : { ok: false, status: 404, error: "Import was not found." };
  }

  const analyzed = await decisionsFor(event, input.bytes, normalized.defaults);
  if (!analyzed.ok) return analyzed;
  const importId = `bimp-${randomUUID()}`;
  const validRows = analyzed.decisions.filter((row) => row.reasons.length === 0).length;
  const stored: StoredDefaults = {
    defaults: normalized.defaults,
    attribution: normalized.attribution,
    validRows,
  };

  try {
    await prisma.$transaction(
    async (tx) => {
      await tx.bulkRegistrationImport.create({
        data: {
          id: importId,
          eventId: event.id,
          fileName: input.fileName.slice(0, 255),
          fileFingerprint: fingerprint,
          createdById: input.createdById,
          sendEmail: input.sendEmail,
          status: validRows === 0 ? "COMPLETED" : "IMPORTING",
          totalRows: analyzed.decisions.length,
          successCount: 0,
          rejectedCount: analyzed.decisions.length - validRows,
          completedAt: validRows === 0 ? new Date() : null,
          batchDefaults: stored as unknown as Prisma.InputJsonValue,
        },
      });
      const payload = analyzed.decisions.map((row) => ({
        importId,
        excelRowNumber: row.excelRowNumber,
        status: row.reasons.length > 0 ? ("REJECTED" as const) : ("PENDING" as const),
        rejectionCode: row.codes[0] ?? null,
        rejectionReason: row.reasons.join(" ") || null,
        phoneLast10: row.phoneLast10,
        emailNormalized: row.emailNormalized,
        originalCells:
          row.reasons.length > 0 || row.data
            ? (row.cells as Prisma.InputJsonValue)
            : (row.cells as Prisma.InputJsonValue),
      }));
      for (let index = 0; index < payload.length; index += 200) {
        await tx.bulkRegistrationImportRow.createMany({ data: payload.slice(index, index + 200) });
      }
    },
    { timeout: 60_000 }
  );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const raced = await prisma.bulkRegistrationImport.findUnique({
        where: { eventId_fileFingerprint: { eventId: event.id, fileFingerprint: fingerprint } },
      });
      if (!raced || raced.status === "COMPLETED") {
        return { ok: false, status: 409, error: BULK_MSG.alreadyImported };
      }
      const progress = await readProgress(raced.id);
      return progress
        ? { ok: true, progress }
        : { ok: false, status: 404, error: "Import was not found." };
    }
    throw error;
  }

  const progress = await readProgress(importId);
  return progress
    ? { ok: true, progress }
    : { ok: false, status: 404, error: "Import was not found." };
}

type BulkTx = Prisma.TransactionClient;

function isImportLockBusy(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && (error as { code?: string }).code === "55P03") return true;
  const meta = "meta" in error ? (error as { meta?: { code?: string } }).meta : undefined;
  if (meta?.code === "55P03") return true;
  const message = "message" in error ? String((error as { message?: string }).message) : "";
  return message.includes("55P03") || message.includes("could not obtain lock");
}

export async function getBulkImportProgress(
  importId: string
): Promise<{ ok: true; progress: BulkImportProgress } | ServiceError> {
  const unavailable = requireDatabase();
  if (unavailable) return unavailable;
  const progress = await readProgress(importId);
  return progress
    ? { ok: true, progress }
    : { ok: false, status: 404, error: "Import was not found." };
}

export async function processBulkImportBatch(
  importId: string,
  options?: { budgetMs?: number; maxRows?: number }
): Promise<{ ok: true; progress: BulkImportProgress } | ServiceError> {
  const unavailable = requireDatabase();
  if (unavailable) return unavailable;
  const record = await prisma.bulkRegistrationImport.findUnique({ where: { id: importId } });
  if (!record) return { ok: false, status: 404, error: "Import was not found." };
  if (record.status === "COMPLETED") return getBulkImportProgress(importId);

  const event = await loadEvent(record.eventId);
  if (!isEvent(event)) return event;
  const stored = record.batchDefaults as StoredDefaults;
  const budgetMs = options?.budgetMs ?? BULK_REQUEST_BUDGET_MS;
  const maxRows = options?.maxRows ?? BULK_BATCH_SIZE;
  const started = Date.now();

  try {
    await prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(hashtext(${importId})) AS locked
        `;
        if (!locked[0]?.locked) {
          throw Object.assign(new Error("could not obtain lock"), { code: "55P03" });
        }

        await tx.bulkRegistrationImportRow.updateMany({
          where: { importId, status: "PROCESSING" },
          data: { status: "PENDING" },
        });

        let processed = 0;
        while (processed < maxRows && Date.now() - started < budgetMs) {
          const claimed = await tx.$queryRaw<
            Array<{
              id: string;
              excelRowNumber: number;
              originalCells: Prisma.JsonValue;
              phoneLast10: string | null;
            }>
          >`
            SELECT "id", "excelRowNumber", "originalCells", "phoneLast10"
            FROM "bulk_registration_import_rows"
            WHERE "importId" = ${importId}
              AND "status" = 'PENDING'::"BulkRegistrationImportRowStatus"
            ORDER BY "excelRowNumber" ASC
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `;
          const row = claimed[0];
          if (!row) break;
          await importClaimedRow({
            tx,
            row,
            importId,
            event,
            defaults: stored.defaults,
            attribution: stored.attribution,
            sendEmail: record.sendEmail,
          });
          processed += 1;
        }

        await refreshCounts(tx, importId);
      },
      { maxWait: 2_000, timeout: Math.max(budgetMs + 15_000, 20_000) }
    );
  } catch (error) {
    if (isImportLockBusy(error)) {
      const progress = await readProgress(importId);
      if (!progress) return { ok: false, status: 404, error: "Import was not found." };
      return { ok: true, progress: { ...progress, busy: true } };
    }
    throw error;
  }

  return getBulkImportProgress(importId);
}

async function importClaimedRow(input: {
  tx: BulkTx;
  row: {
    id: string;
    excelRowNumber: number;
    originalCells: Prisma.JsonValue;
    phoneLast10: string | null;
  };
  importId: string;
  event: Event;
  defaults: BulkBatchDefaults;
  attribution: RegistrationAttributionSnapshot | null;
  sendEmail: boolean;
}): Promise<void> {
  const cells =
    input.row.originalCells &&
    typeof input.row.originalCells === "object" &&
    !Array.isArray(input.row.originalCells)
      ? (input.row.originalCells as Record<string, string>)
      : {};

  try {
    const analyzed = analyzeBulkRows({
      event: input.event,
      rows: [{ excelRowNumber: input.row.excelRowNumber, cells }],
      defaults: input.defaults,
      existingPhones: new Set(),
      existingEmails: new Set(),
    });
    const decision = analyzed.decisions[0];
    if (!decision || decision.reasons.length > 0 || !decision.data || !decision.phoneLast10) {
      await markRejected(
        input.tx,
        input.row.id,
        decision?.codes[0] ?? "INVALID_FIELD",
        decision?.reasons.join(" ") || "This row could not be imported."
      );
      return;
    }

    const adopted = await findImportedByThisBatch(input.importId, decision.phoneLast10);
    if (adopted) {
      await markImported(input.tx, input.row.id, adopted);
      return;
    }

    const created = await createStudentRegistration(decision.data, {
      isAdminRequest: true,
      bulkImport: {
        suppressEmail: !input.sendEmail,
        attribution: input.attribution,
        bulkImportId: input.importId,
        catalogEvent: input.event,
      },
    });
    if (!created.ok) {
      if (created.error.status === 409) {
        const recovered = await findImportedByThisBatch(input.importId, decision.phoneLast10);
        if (recovered) {
          await markImported(input.tx, input.row.id, recovered);
          return;
        }
      }
      const failure =
        typeof created.error.body.error === "string"
          ? created.error.body.error
          : "This row could not be imported.";
      await markRejected(
        input.tx,
        input.row.id,
        created.error.status === 409 ? "EXISTING_MOBILE" : "INVALID_FIELD",
        created.error.status === 409
          ? "This mobile number or email is already registered for this event."
          : failure
      );
      return;
    }

    await markImported(input.tx, input.row.id, {
      id: created.registration.id,
      registrationNumber: created.registration.registrationNumber,
    });
  } catch (error) {
    const recovered = input.row.phoneLast10
      ? await findImportedByThisBatch(input.importId, input.row.phoneLast10)
      : null;
    if (recovered) {
      await markImported(input.tx, input.row.id, recovered);
      return;
    }
    await markRejected(
      input.tx,
      input.row.id,
      "INVALID_FIELD",
      error instanceof Error ? error.message : "This row could not be imported."
    );
  }
}

async function findImportedByThisBatch(importId: string, phoneLast10: string) {
  return prisma.registration.findFirst({
    where: { bulkImportId: importId, kind: "student", phoneLast10 },
    select: { id: true, registrationNumber: true },
  });
}

async function markImported(
  tx: BulkTx,
  rowId: string,
  registration: { id: string; registrationNumber: string }
): Promise<void> {
  await tx.bulkRegistrationImportRow.update({
    where: { id: rowId },
    data: {
      status: "IMPORTED",
      registrationId: registration.id,
      registrationNumber: registration.registrationNumber,
      rejectionCode: null,
      rejectionReason: null,
      originalCells: Prisma.DbNull,
    },
  });
}

async function markRejected(
  tx: BulkTx,
  rowId: string,
  code: string,
  reason: string
): Promise<void> {
  await tx.bulkRegistrationImportRow.update({
    where: { id: rowId },
    data: {
      status: "REJECTED",
      rejectionCode: code,
      rejectionReason: reason,
    },
  });
}

async function refreshCounts(tx: BulkTx, importId: string): Promise<void> {
  const groups = await tx.bulkRegistrationImportRow.groupBy({
    by: ["status"],
    where: { importId },
    _count: { _all: true },
  });
  const count = (status: "PENDING" | "PROCESSING" | "IMPORTED" | "REJECTED") =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  const pending = count("PENDING") + count("PROCESSING");
  await tx.bulkRegistrationImport.update({
    where: { id: importId },
    data: {
      successCount: count("IMPORTED"),
      rejectedCount: count("REJECTED"),
      status: pending === 0 ? "COMPLETED" : "IMPORTING",
      completedAt: pending === 0 ? new Date() : null,
      lastError: null,
    },
  });
}

export async function listBulkImportHistory(eventId?: string): Promise<BulkImportHistoryItem[]> {
  if (!isPrismaRegistrationPersistence()) return [];
  const records = await prisma.bulkRegistrationImport.findMany({
    where: eventId ? { eventId } : undefined,
    include: { event: { select: { title: true } }, createdBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const ids = records.map((record) => record.id);
  const openRows =
    ids.length === 0
      ? []
      : await prisma.bulkRegistrationImportRow.groupBy({
          by: ["importId"],
          where: { importId: { in: ids }, status: { in: ["PENDING", "PROCESSING"] } },
          _count: { _all: true },
        });
  const pendingByImport = new Map(openRows.map((row) => [row.importId, row._count._all]));
  return records.map((record) => {
    const stored = record.batchDefaults as StoredDefaults;
    const pendingCount = pendingByImport.get(record.id) ?? 0;
    const validRows =
      typeof stored?.validRows === "number"
        ? stored.validRows
        : record.successCount + pendingCount;
    return {
      id: record.id,
      eventId: record.eventId,
      eventTitle: record.event.title,
      fileName: record.fileName,
      status: record.status,
      totalRows: record.totalRows,
      validRows,
      successCount: record.successCount,
      rejectedCount: record.rejectedCount,
      pendingCount,
      sendEmail: record.sendEmail,
      createdAt: record.createdAt.toISOString(),
      completedAt: record.completedAt?.toISOString() ?? null,
      createdByName: record.createdBy.name,
    };
  });
}

export async function bulkRejectedWorkbook(
  importId: string
): Promise<{ ok: true; bytes: Buffer } | ServiceError> {
  const record = await prisma.bulkRegistrationImport.findUnique({
    where: { id: importId },
    include: { rows: { where: { status: "REJECTED" }, orderBy: { excelRowNumber: "asc" } } },
  });
  if (!record) return { ok: false, status: 404, error: "Import was not found." };
  const event = await loadEvent(record.eventId);
  if (!isEvent(event)) return event;
  const seminars = bulkSeminarColumns(event.seminars ?? []);
  const headers = rejectedDownloadHeaders(seminars.map((column) => column.header));
  const rows = record.rows.map((row) => {
    const cells =
      row.originalCells && typeof row.originalCells === "object" && !Array.isArray(row.originalCells)
        ? (row.originalCells as Record<string, string>)
        : {};
    return [
      row.excelRowNumber,
      row.rejectionReason ?? "",
      ...headers.slice(2).map((header) => cells[header] ?? ""),
    ];
  });
  return { ok: true, bytes: buildBulkTableWorkbook(headers, rows) };
}

export async function bulkImportedWorkbook(
  importId: string
): Promise<{ ok: true; bytes: Buffer } | ServiceError> {
  const rows = await prisma.bulkRegistrationImportRow.findMany({
    where: { importId, status: "IMPORTED" },
    orderBy: { excelRowNumber: "asc" },
  });
  const ids = rows.map((row) => row.registrationId).filter((id): id is string => Boolean(id));
  const registrations = await prisma.registration.findMany({
    where: { id: { in: ids } },
    include: { registrationSeminars: true },
  });
  const byId = new Map(registrations.map((registration) => [registration.id, registration]));
  const headers = [
    "Excel Row",
    "Pass ID",
    "Student Name",
    "Mobile",
    "Email",
    "School/College",
    "Class",
    "Stream",
    "Seminars",
  ];
  const table = rows.map((row) => {
    const registration = row.registrationId ? byId.get(row.registrationId) : undefined;
    return [
      row.excelRowNumber,
      registration?.registrationNumber ?? row.registrationNumber ?? "",
      registration?.studentName ?? "",
      registration?.phone ?? "",
      registration?.email ?? "",
      registration?.college ?? "",
      registration?.classLabel ?? "",
      registration?.interestedStream ?? "",
      registration?.registrationSeminars.map((seminar) => seminar.seminarTitle).join(" | ") ?? "",
    ];
  });
  return { ok: true, bytes: buildBulkTableWorkbook(headers, table) };
}
