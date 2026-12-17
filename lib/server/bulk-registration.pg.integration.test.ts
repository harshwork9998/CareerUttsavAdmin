import { readFileSync } from "node:fs";
import path from "node:path";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

const sendStudentWelcomeEmail = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true, id: "test-email", durationMs: 1, outcome: "accepted" as const }))
);
const schedulePostRegistrationGrowthTriggers = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/server/student-registration-email", () => ({
  sendStudentWelcomeEmail,
}));
vi.mock("@/lib/server/whatsapp/whatsapp-post-registration-schedule", () => ({
  schedulePostRegistrationGrowthTriggers,
}));

import { bulkSeminarColumns, bulkTemplateHeaders } from "@/lib/bulk-registration/columns";
import { EMPTY_BULK_DEFAULTS } from "@/lib/bulk-registration/defaults";
import { buildBulkRegistrationTemplate } from "@/lib/bulk-registration/template";
import { MOCK_OTP_CODE } from "@/lib/otp/types";
import { sendOtp, verifyOtp } from "@/lib/otp/service";
import { prisma } from "@/lib/server/prisma";
import { checkInPrismaRegistration } from "@/lib/server/registration-prisma-store";
import { ensureWhatsAppRegistrationAttempt } from "@/lib/server/registration-attempt-store";
import { listEventsForApi } from "@/lib/server/event-service";
import {
  createRegistrationForApi,
  createStudentRegistration,
} from "@/lib/server/registration-service";
import {
  previewBulkRegistration,
  processBulkImportBatch,
  startBulkImport,
} from "@/lib/server/bulk-registration-service";
import type { BulkImportProgress } from "@/lib/bulk-registration/types";
import type { Event } from "@/types";

process.env.REGISTRATION_PERSISTENCE = "prisma";

const databaseUrl = process.env.DATABASE_URL ?? "";
const disposable =
  /career_uttsav_batch1_test/.test(databaseUrl) &&
  /(127\.0\.0\.1|localhost)/.test(databaseUrl);
const describePg = disposable ? describe : describe.skip;
const BULK_EVENT_ID = "evt-bulk-pg";

/** Keeps multi-thousand imports off evt-001, which other PostgreSQL tests reconcile in parallel. */
async function ensureIsolatedBulkEvent(): Promise<void> {
  const source = await prisma.event.findUnique({
    where: { id: "evt-001" },
    include: { seminars: { orderBy: { id: "asc" } } },
  });
  if (!source || source.seminars.length === 0) {
    throw new Error("Disposable database is missing evt-001 seminars.");
  }
  await prisma.event.upsert({
    where: { id: BULK_EVENT_ID },
    create: {
      id: BULK_EVENT_ID,
      title: `${source.title} bulk import`,
      slug: "bulk-pg-disposable",
      description: source.description,
      shortDescription: source.shortDescription,
      status: source.status,
      venue: source.venue,
      address: source.address,
      city: source.city,
      state: source.state,
      pincode: source.pincode,
      startDate: source.startDate,
      endDate: source.endDate,
      startTime: source.startTime,
      endTime: source.endTime,
      hallCount: source.hallCount,
      registrationDeadline: source.registrationDeadline,
      maxCapacity: Math.max(source.maxCapacity, 20000),
      registrationCount: 0,
      checkInCount: 0,
      bannerImage: source.bannerImage,
      isFeatured: false,
      tags: source.tags,
      createdBy: source.createdBy,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    update: { maxCapacity: Math.max(source.maxCapacity, 20000), updatedAt: new Date() },
  });
  const seminarCount = await prisma.seminar.count({ where: { eventId: BULK_EVENT_ID } });
  if (seminarCount > 0) return;
  await prisma.seminar.createMany({
    data: source.seminars.map((seminar, index) => ({
      id: `sem-bulk-pg-${index}`,
      eventId: BULK_EVENT_ID,
      title: seminar.title,
      date: seminar.date,
      startTime: seminar.startTime,
      endTime: seminar.endTime,
      panelistSlots: seminar.panelistSlots,
      hall: seminar.hall,
    })),
  });
}

function workbookFor(current: Event, rows: Array<Record<string, string>>): Promise<Buffer> {
  return buildBulkRegistrationTemplate(current).then((template) => {
    const book = XLSX.read(template, { type: "buffer" });
    const sheet = book.Sheets.Registrations!;
    const headers = bulkTemplateHeaders(current.seminars);
    rows.forEach((row, rowIndex) => {
      headers.forEach((header, columnIndex) => {
        sheet[XLSX.utils.encode_cell({ r: 2 + rowIndex, c: columnIndex })] = {
          t: "s",
          v: row[header] ?? "",
        };
      });
    });
    const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
    range.e.c = Math.max(range.e.c, headers.length - 1);
    range.e.r = Math.max(range.e.r, 1 + rows.length);
    sheet["!ref"] = XLSX.utils.encode_range(range);
    return Buffer.from(XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
  });
}

describePg("bulk student registration (PostgreSQL)", () => {
  const importIds: string[] = [];
  const phones: string[] = [];
  let event: Event;
  let adminId = "";
  let base = 0;
  let registrationCountBefore = 0;

  beforeAll(async () => {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const sql = readFileSync(
        path.join(process.cwd(), "prisma/migrations/20261216070000_bulk_registration_imports/migration.sql"),
        "utf8"
      );
      await client.query(sql);
    } finally {
      await client.end();
    }

    await ensureIsolatedBulkEvent();
    const events = await listEventsForApi();
    const found = events.find((item) => item.id === BULK_EVENT_ID && item.seminars.length > 0);
    if (!found) throw new Error("Disposable database has no isolated bulk-import event.");
    event = found;
    const admin = await prisma.adminUser.findFirst({
      where: { status: "Active", role: { in: ["user", "superuser"] } },
      select: { id: true },
    });
    if (!admin) throw new Error("Disposable database has no admin user.");
    adminId = admin.id;
    await prisma.registrationNumberCounter.upsert({
      where: { prefix: "CU-BLR-2026-" },
      update: {},
      create: { prefix: "CU-BLR-2026-", nextValue: 100000, updatedAt: new Date() },
    });
    base = 8200000000 + Math.floor(Math.random() * 10000);
    const current = await prisma.event.findUnique({
      where: { id: event.id },
      select: { registrationCount: true },
    });
    registrationCountBefore = current?.registrationCount ?? 0;
  }, 120000);

  afterAll(async () => {
    if (!event) return;
    const created = await prisma.registration.findMany({
      where: {
        eventId: event.id,
        kind: "student",
        OR: [{ bulkImportId: { in: importIds } }, { phoneLast10: { in: phones } }],
      },
      select: { id: true },
    });
    await prisma.registrationAttempt.deleteMany({
      where: { eventId: event.id, phoneLast10: { in: phones } },
    });
    if (created.length > 0) {
      await prisma.registration.deleteMany({ where: { id: { in: created.map((row) => row.id) } } });
      await prisma.event.update({
        where: { id: event.id },
        data: { registrationCount: { decrement: created.length } },
      });
    }
    if (importIds.length > 0) {
      await prisma.bulkRegistrationImport.deleteMany({ where: { id: { in: importIds } } });
    }
  }, 300000);

  function row(index: number, patch: Record<string, string> = {}): Record<string, string> {
    const columns = bulkSeminarColumns(event.seminars);
    const phone = String(base + index);
    phones.push(phone);
    const values: Record<string, string> = {
      "Student Name": `Bulk Student ${index}`,
      Mobile: phone,
      "School/College": "National Public School",
      Class: "Class 10",
      Stream: "Science",
      Email: "",
      Gender: "",
      Board: "",
      City: "",
    };
    for (const column of columns) values[column.header] = "No";
    values[columns[0]!.header] = "Yes";
    return { ...values, ...patch };
  }

  async function drainImport(progress: BulkImportProgress, label?: string) {
    const startedAt = Date.now();
    let current = progress;
    let batches = 0;
    let slowestBatchMs = 0;
    while (current.pendingCount > 0 && current.status !== "COMPLETED") {
      const batchStarted = Date.now();
      const next = await processBulkImportBatch(current.id);
      slowestBatchMs = Math.max(slowestBatchMs, Date.now() - batchStarted);
      expect(next.ok).toBe(true);
      if (!next.ok) throw new Error(next.error);
      expect(next.progress.successCount - current.successCount).toBeLessThanOrEqual(8);
      current = next.progress;
      batches += 1;
      if (batches > 8000) throw new Error("Import did not finish.");
    }
    if (label) {
      console.log(
        JSON.stringify({
          label,
          students: current.successCount,
          batches,
          totalMs: Date.now() - startedAt,
          slowestBatchMs,
        })
      );
    }
    return current;
  }

  async function importRows(rows: Array<Record<string, string>>, sendEmail = false) {
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-${base}-${rows.length}.xlsx`,
      bytes,
      defaults: null,
      sendEmail,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);
    return drainImport(started.progress);
  }

  it("previews without writing registrations", async () => {
    const before = await prisma.registration.count({ where: { eventId: event.id, kind: "student" } });
    const bytes = await workbookFor(event, [row(1)]);
    const preview = await previewBulkRegistration({
      eventId: event.id,
      fileName: "preview.xlsx",
      bytes,
      defaults: { college: "Batch School" },
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) expect(preview.preview.counts.validRows).toBe(1);
    const after = await prisma.registration.count({ where: { eventId: event.id, kind: "student" } });
    expect(after).toBe(before);
  });

  it("imports optional-blank students with pass ids, seminars and check-in", async () => {
    sendStudentWelcomeEmail.mockClear();
    schedulePostRegistrationGrowthTriggers.mockClear();
    const progress = await importRows([
      row(10),
      row(11),
      row(12, { Email: `bulk.${base}@example.com`, Gender: "Female", Board: "CBSE", City: "Bengaluru" }),
    ]);
    expect(progress.successCount).toBe(3);
    expect(sendStudentWelcomeEmail).not.toHaveBeenCalled();
    expect(schedulePostRegistrationGrowthTriggers).not.toHaveBeenCalled();

    const created = await prisma.registration.findMany({
      where: { bulkImportId: progress.id },
      include: { registrationSeminars: true },
    });
    expect(created).toHaveLength(3);
    const blank = created.find((item) => item.phoneLast10 === String(base + 10));
    expect(blank?.email).toBeNull();
    expect(blank?.gender).toBeNull();
    expect(blank?.board).toBeNull();
    expect(blank?.city).toBeNull();
    expect(blank?.status).toBe("Confirmed");
    expect(blank?.paymentStatus).toBe("Waived");
    expect(blank?.source).toBe("DIRECT_ENTRY");
    expect(blank?.registrationNumber.startsWith("CU-BLR-2026-")).toBe(true);
    expect(blank?.registrationSeminars[0]?.seminarId).toBe(
      bulkSeminarColumns(event.seminars)[0]?.id
    );

    const checked = await checkInPrismaRegistration({
      eventId: event.id,
      qrPayload: blank?.registrationNumber,
    });
    expect(checked.outcome).toBe("checked_in");

    const counted = await prisma.event.findUnique({
      where: { id: event.id },
      select: { registrationCount: true },
    });
    expect(counted?.registrationCount).toBeGreaterThanOrEqual(registrationCountBefore + 3);
  }, 60_000);

  it("sends email only for an explicit opt-in with an address", async () => {
    sendStudentWelcomeEmail.mockClear();
    const progress = await importRows(
      [row(20), row(21, { Email: `optin.${base}@example.com` })],
      true
    );
    expect(progress.successCount).toBe(2);
    expect(sendStudentWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(sendStudentWelcomeEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: `optin.${base}@example.com` })
    );
    const again = await processBulkImportBatch(progress.id);
    expect(again.ok).toBe(true);
    expect(sendStudentWelcomeEmail).toHaveBeenCalledTimes(1);
  }, 60_000);

  it("rejects an existing mobile and completes an open partial", async () => {
    const progress = await importRows([row(30)]);
    expect(progress.successCount).toBe(1);
    const duplicate = await importRows([row(30, { "Student Name": "Duplicate Student" })]);
    expect(duplicate.successCount).toBe(0);
    expect(duplicate.rejectedCount).toBe(1);
    const original = await prisma.registration.count({
      where: { eventId: event.id, kind: "student", phoneLast10: String(base + 30) },
    });
    expect(original).toBe(1);

    const partialPhone = String(base + 31);
    phones.push(partialPhone);
    const attempt = await ensureWhatsAppRegistrationAttempt({
      eventId: event.id,
      waId: partialPhone,
    });
    const completed = await importRows([row(31)]);
    expect(completed.successCount).toBe(1);
    const stored = await prisma.registrationAttempt.findUnique({ where: { id: attempt.id } });
    expect(stored?.status).toBe("COMPLETED");
    expect(stored?.completedRegistrationId).toBeTruthy();
  }, 60_000);

  it("imports 500 students in batches of 50 and can resume", async () => {
    const rows = Array.from({ length: 500 }, (_, index) => row(1000 + index));
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-500-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);
    expect(started.progress.successCount).toBe(0);
    expect(started.progress.pendingCount).toBe(500);
    expect(started.progress.validRows).toBe(500);

    const progress = await drainImport(started.progress, "500");
    expect(progress.status).toBe("COMPLETED");
    expect(progress.successCount).toBe(500);
    expect(await prisma.registration.count({ where: { bulkImportId: progress.id } })).toBe(500);

    const repeated = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-500-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(repeated.ok).toBe(false);
    if (!repeated.ok) expect(repeated.status).toBe(409);
  }, 300000);

  it("rejects a malformed spreadsheet before writing", async () => {
    const before = await prisma.bulkRegistrationImport.count();
    const result = await previewBulkRegistration({
      eventId: event.id,
      fileName: "students.xlsx",
      bytes: Buffer.from("not an excel file"),
      defaults: null,
    });
    expect(result.ok).toBe(false);
    expect(await prisma.bulkRegistrationImport.count()).toBe(before);
  });

  it("reapplying the bulk migration preserves existing records", async () => {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const tables = [
        "registrations",
        "registration_seminars",
        "registration_attendances",
        "registration_number_counters",
        "coupons",
        "coupon_redemptions",
        "coupon_delivery_attempts",
      ];
      const counts = async () => {
        const values: Record<string, string> = {};
        for (const table of tables) {
          const result = await client.query<{ count: string }>(
            `SELECT count(*)::text AS count FROM "${table}"`
          );
          values[table] = result.rows[0]?.count ?? "0";
        }
        return values;
      };
      const before = await counts();
      const sql = readFileSync(
        path.join(process.cwd(), "prisma/migrations/20261216070000_bulk_registration_imports/migration.sql"),
        "utf8"
      );
      await client.query(sql);
      expect(await counts()).toEqual(before);
    } finally {
      await client.end();
    }
  });

  it("adopts a student created before the import row was marked successful", async () => {
    const entry = row(42);
    const phone = entry.Mobile;
    const seminar = bulkSeminarColumns(event.seminars)[0];
    if (!seminar) throw new Error("event has no seminars");
    const importId = `bimp-crash-${base}-42`;
    importIds.push(importId);
    await prisma.bulkRegistrationImport.create({
      data: {
        id: importId,
        eventId: event.id,
        fileName: `crash-${base}.xlsx`,
        fileFingerprint: `crash-${base}-${phone}`,
        createdById: adminId,
        sendEmail: false,
        status: "IMPORTING",
        totalRows: 1,
        batchDefaults: { defaults: EMPTY_BULK_DEFAULTS, attribution: null },
      },
    });
    await prisma.bulkRegistrationImportRow.create({
      data: {
        id: `bimpr-crash-${base}-42`,
        importId,
        excelRowNumber: 3,
        status: "PROCESSING",
        phoneLast10: phone,
        originalCells: entry,
        updatedAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });
    const created = await createStudentRegistration(
      {
        kind: "student",
        eventId: event.id,
        studentName: entry["Student Name"] ?? "",
        email: "",
        phone,
        college: entry["School/College"] ?? "",
        classLabel: "Class 10",
        interestedStream: "Science",
        seminarInterests: [seminar.title],
        seminarIds: [seminar.id],
      },
      {
        isAdminRequest: true,
        bulkImport: { suppressEmail: true, attribution: null, bulkImportId: importId },
      }
    );
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    if (created.registration.kind !== "student") throw new Error("create");

    const resumed = await processBulkImportBatch(importId);
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) throw new Error(resumed.error);
    expect(resumed.progress.successCount).toBe(1);
    expect(resumed.progress.rejectedCount).toBe(0);

    const stored = await prisma.registration.findMany({
      where: { eventId: event.id, kind: "student", phoneLast10: phone },
      select: { id: true, registrationNumber: true },
    });
    expect(stored).toEqual([
      { id: created.registration.id, registrationNumber: created.registration.registrationNumber },
    ]);
    const outcome = await prisma.bulkRegistrationImportRow.findFirst({
      where: { importId },
      select: { status: true, registrationId: true, registrationNumber: true },
    });
    expect(outcome).toEqual({
      status: "IMPORTED",
      registrationId: created.registration.id,
      registrationNumber: created.registration.registrationNumber,
    });
  });

  it("lets a website registration and a bulk import race without a duplicate student", async () => {
    const previousOtp = process.env.OTP_PROVIDER;
    process.env.OTP_PROVIDER = "mock";
    const entry = row(60, {
      Email: `website-race-${base}@example.com`,
      Gender: "Male",
      Board: "CBSE",
      City: "Bengaluru",
    });
    const phone = entry.Mobile;
    try {
      const sent = await sendOtp({ phone, purpose: "student_registration" });
      expect(sent.ok).toBe(true);
      const verified = await verifyOtp({
        phone,
        purpose: "student_registration",
        code: MOCK_OTP_CODE,
      });
      expect(verified.ok).toBe(true);
      if (!verified.ok) throw new Error("otp");
      const bytes = await workbookFor(event, [entry]);
      const [, bulkResult] = await Promise.all([
        createRegistrationForApi(
          {
            kind: "student",
            eventId: event.id,
            studentName: entry["Student Name"],
            email: entry.Email,
            phone,
            college: entry["School/College"],
            classLabel: "Class 10",
            interestedStream: "Science",
            board: "CBSE",
            gender: "Male",
            city: "Bengaluru",
            seminarInterests: [event.seminars[0]?.title ?? ""],
            phoneVerificationToken: verified.verificationToken,
          },
          new Request("http://127.0.0.1/api/registrations"),
          { isAdminRequest: false }
        ),
        startBulkImport({
          eventId: event.id,
          fileName: `bulk-website-race-${base}.xlsx`,
          bytes,
          defaults: EMPTY_BULK_DEFAULTS,
          sendEmail: false,
          createdById: adminId,
        }),
      ]);
      if (bulkResult.ok) importIds.push(bulkResult.progress.id);
      const stored = await prisma.registration.findMany({
        where: { eventId: event.id, kind: "student", phoneLast10: phone },
        select: { id: true, registrationNumber: true },
      });
      expect(stored).toHaveLength(1);
      expect(stored[0]?.registrationNumber).toMatch(/^CU-BLR-2026-/);
    } finally {
      if (previousOtp === undefined) delete process.env.OTP_PROVIDER;
      else process.env.OTP_PROVIDER = previousOtp;
    }
  });

  it("creates website and WhatsApp students on the migrated database", async () => {
    const previousOtp = process.env.OTP_PROVIDER;
    process.env.OTP_PROVIDER = "mock";
    const websitePhone = String(base + 61);
    const whatsappPhone = String(base + 62);
    phones.push(websitePhone, whatsappPhone);
    const seminarTitle = event.seminars[0]?.title ?? "";
    try {
      const sent = await sendOtp({ phone: websitePhone, purpose: "student_registration" });
      expect(sent.ok).toBe(true);
      const verified = await verifyOtp({
        phone: websitePhone,
        purpose: "student_registration",
        code: MOCK_OTP_CODE,
      });
      expect(verified.ok).toBe(true);
      if (!verified.ok) throw new Error("otp");
      const website = await createRegistrationForApi(
        {
          kind: "student",
          eventId: event.id,
          studentName: "Website Student",
          email: `website-${base}@example.com`,
          phone: websitePhone,
          college: "Website College",
          classLabel: "Class 10",
          interestedStream: "Science",
          board: "CBSE",
          gender: "Female",
          city: "Bengaluru",
          seminarInterests: [seminarTitle],
          phoneVerificationToken: verified.verificationToken,
        },
        new Request("http://127.0.0.1/api/registrations"),
        { isAdminRequest: false }
      );
      expect(website.ok).toBe(true);
      if (!website.ok || website.registration.kind !== "student") throw new Error("website");
      expect(website.registration.source).toBe("WEBSITE");

      const whatsapp = await createStudentRegistration(
        {
          kind: "student",
          eventId: event.id,
          studentName: "WhatsApp Student",
          email: `whatsapp-${base}@example.com`,
          phone: whatsappPhone,
          college: "WhatsApp College",
          classLabel: "Class 11 (I PUC)",
          interestedStream: "Commerce",
          board: "State Board",
          gender: "Male",
          city: "Bengaluru",
          seminarInterests: [seminarTitle],
        },
        { trustedInternalRegistration: true }
      );
      expect(whatsapp.ok).toBe(true);
      if (!whatsapp.ok || whatsapp.registration.kind !== "student") throw new Error("whatsapp");
      expect(whatsapp.registration.source).toBe("WHATSAPP");

      const stored = await prisma.registration.findMany({
        where: { id: { in: [website.registration.id, whatsapp.registration.id] } },
        select: { id: true, source: true, bulkImportId: true, registrationNumber: true },
      });
      expect(stored).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: website.registration.id,
            source: "WEBSITE",
            bulkImportId: null,
            registrationNumber: website.registration.registrationNumber,
          }),
          expect.objectContaining({
            id: whatsapp.registration.id,
            source: "WHATSAPP",
            bulkImportId: null,
            registrationNumber: whatsapp.registration.registrationNumber,
          }),
        ])
      );
    } finally {
      if (previousOtp === undefined) delete process.env.OTP_PROVIDER;
      else process.env.OTP_PROVIDER = previousOtp;
    }
  });

  it("does not create a second registration when two batches resume together", async () => {
    const rows = Array.from({ length: 60 }, (_, index) => row(2000 + index));
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-concurrent-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);
    await Promise.all([
      processBulkImportBatch(started.progress.id),
      processBulkImportBatch(started.progress.id),
    ]);
    let pending = (
      await prisma.bulkRegistrationImportRow.count({
        where: { importId: started.progress.id, status: { in: ["PENDING", "PROCESSING"] } },
      })
    );
    let guard = 0;
    while (pending > 0 && guard < 40) {
      const next = await processBulkImportBatch(started.progress.id);
      if (!next.ok) throw new Error(next.error);
      pending = next.progress.pendingCount;
      guard += 1;
    }
    const count = await prisma.registration.count({ where: { bulkImportId: started.progress.id } });
    expect(count).toBe(60);
    const phonesForImport = await prisma.registration.findMany({
      where: { bulkImportId: started.progress.id },
      select: { phoneLast10: true },
    });
    expect(new Set(phonesForImport.map((item) => item.phoneLast10)).size).toBe(60);
  }, 180000);

  it("stops at the time budget and resumes without duplicating committed students", async () => {
    const rows = Array.from({ length: 12 }, (_, index) => row(4000 + index));
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-budget-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);

    const stopped = await processBulkImportBatch(started.progress.id, { budgetMs: 0 });
    expect(stopped.ok).toBe(true);
    if (!stopped.ok) throw new Error(stopped.error);
    expect(stopped.progress.successCount).toBe(0);
    expect(stopped.progress.pendingCount).toBe(12);

    const partial = await processBulkImportBatch(started.progress.id, { maxRows: 2, budgetMs: 60_000 });
    expect(partial.ok).toBe(true);
    if (!partial.ok) throw new Error(partial.error);
    expect(partial.progress.successCount).toBe(2);
    expect(partial.progress.pendingCount).toBe(10);

    const finished = await drainImport(partial.progress, "resume-after-timeout");
    expect(finished.successCount).toBe(12);
    expect(await prisma.registration.count({ where: { bulkImportId: started.progress.id } })).toBe(12);
  }, 180000);

  it("does not start a second batch while one continuation holds the import", async () => {
    const rows = Array.from({ length: 4 }, (_, index) => row(4100 + index));
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-lock-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${started.progress.id}))`;
      return processBulkImportBatch(started.progress.id, { maxRows: 1, budgetMs: 60_000 });
    }, { timeout: 20_000 });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error(outcome.error);
    expect(outcome.progress.busy).toBe(true);
    expect(outcome.progress.successCount).toBe(0);

    const finished = await drainImport(outcome.progress);
    expect(finished.successCount).toBe(4);
  }, 120000);

  it("imports large workbooks through bounded batches", async () => {
    const beforeEmails = sendStudentWelcomeEmail.mock.calls.length;
    for (const size of [100, 1000, 3000, 5000]) {
      const offset = 20000 + size * 10;
      const rows = Array.from({ length: size }, (_, index) => row(offset + index));
      const bytes = await workbookFor(event, rows);
      const started = await startBulkImport({
        eventId: event.id,
        fileName: `bulk-volume-${size}-${base}.xlsx`,
        bytes,
        defaults: null,
        sendEmail: false,
        createdById: adminId,
      });
      expect(started.ok).toBe(true);
      if (!started.ok) throw new Error(started.error);
      importIds.push(started.progress.id);
      const finished = await drainImport(started.progress, String(size));
      expect(finished.status).toBe("COMPLETED");
      expect(finished.successCount).toBe(size);
      expect(finished.pendingCount).toBe(0);
      expect(finished.percent).toBe(100);
      const registrations = await prisma.registration.count({
        where: { bulkImportId: started.progress.id },
      });
      expect(registrations).toBe(size);
      const seminars = await prisma.registrationSeminar.count({
        where: { registration: { bulkImportId: started.progress.id } },
      });
      expect(seminars).toBe(size);
    }
    expect(sendStudentWelcomeEmail.mock.calls.length).toBe(beforeEmails);
  }, 900000);

  it("keeps duplicate students out of a 100-row import", async () => {
    const existing = await importRows([row(5100)]);
    expect(existing.successCount).toBe(1);
    const duplicatePhone = String(base + 5100);
    const rows = [
      row(5100, { "Student Name": "Already Registered" }),
      ...Array.from({ length: 99 }, (_, index) => row(5200 + index)),
      row(5200, { "Student Name": "In File Duplicate" }),
    ];
    const bytes = await workbookFor(event, rows);
    const started = await startBulkImport({
      eventId: event.id,
      fileName: `bulk-duplicates-${base}.xlsx`,
      bytes,
      defaults: null,
      sendEmail: false,
      createdById: adminId,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) throw new Error(started.error);
    importIds.push(started.progress.id);
    expect(started.progress.validRows).toBe(98);
    expect(started.progress.rejectedCount).toBe(3);
    const finished = await drainImport(started.progress, "100-with-duplicates");
    expect(finished.successCount).toBe(98);
    expect(finished.failedCount).toBe(0);
    expect(
      await prisma.registration.count({
        where: { eventId: event.id, kind: "student", phoneLast10: duplicatePhone },
      })
    ).toBe(1);
  }, 180000);
});
