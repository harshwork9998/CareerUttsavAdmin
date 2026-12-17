import { readFileSync } from "node:fs";

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { buildCareerUttsav2026EventSeminarFixture } from "@/lib/career-uttsav-2026-seminar-catalogue";
import { analyzeBulkRows } from "@/lib/bulk-registration/analyze";
import { bulkSeminarColumns, bulkTemplateHeaders } from "@/lib/bulk-registration/columns";
import { BULK_BATCH_SIZE, BULK_MAX_ROWS, BULK_MSG, BULK_REQUEST_BUDGET_MS } from "@/lib/bulk-registration/constants";
import { bulkImportProgressView } from "@/lib/bulk-registration/progress";
import { normalizeBulkDefaults } from "@/lib/bulk-registration/defaults";
import { readBulkMobileCell } from "@/lib/bulk-registration/mobile-cell";
import { parseBulkWorkbook } from "@/lib/bulk-registration/parse-workbook";
import { protectSpreadsheetText } from "@/lib/bulk-registration/result-workbook";
import { buildBulkRegistrationTemplate } from "@/lib/bulk-registration/template";
import { validateRegistrationCreate } from "@/lib/registration-validation";
import type { Event } from "@/types";

const seminars = buildCareerUttsav2026EventSeminarFixture();
const columns = bulkSeminarColumns(seminars);

function event(): Event {
  return {
    id: "evt-001",
    title: "Career Uttsav Bengaluru 2026",
    slug: "bengaluru-2026",
    description: "",
    status: "Published",
    venue: "",
    address: "",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "",
    startDate: "2026-07-25",
    endDate: "2026-07-26",
    startTime: "09:00",
    endTime: "18:00",
    hallCount: 2,
    seminars,
    registrationDeadline: "2026-07-24",
    maxCapacity: 20000,
    registrationCount: 0,
    checkInCount: 0,
    isFeatured: true,
    tags: [],
    createdBy: "test",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function student(patch: Record<string, string> = {}): Record<string, string> {
  const row: Record<string, string> = {
    "Student Name": "Anita Rao",
    Mobile: "9876543210",
    "School/College": "National Public School",
    Class: "Class 12 (II PUC)",
    Stream: "Science",
    Email: "",
    Gender: "",
    Board: "",
    City: "",
  };
  for (const column of columns) row[column.header] = "No";
  row[columns[0]!.header] = "Yes";
  return { ...row, ...patch };
}

async function workbook(rows: Array<Record<string, string>>): Promise<Buffer> {
  const template = await buildBulkRegistrationTemplate(event());
  const book = XLSX.read(template, { type: "buffer" });
  const sheet = book.Sheets.Registrations!;
  const headers = bulkTemplateHeaders(seminars);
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
}

async function decisions(
  rows: Array<Record<string, string>>,
  options?: { phones?: string[]; emails?: string[]; defaults?: Parameters<typeof normalizeBulkDefaults>[0] }
) {
  const parsed = parseBulkWorkbook(await workbook(rows), event());
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) throw new Error(parsed.error);
  const normalized = normalizeBulkDefaults(options?.defaults);
  expect(normalized.ok).toBe(true);
  if (!normalized.ok) throw new Error(normalized.error);
  return analyzeBulkRows({
    event: event(),
    rows: parsed.rows,
    defaults: normalized.defaults,
    existingPhones: new Set(options?.phones ?? []),
    existingEmails: new Set(options?.emails ?? []),
  });
}

describe("bulk student registration workbook", () => {
  it("builds a template for all 14 Bengaluru seminars", async () => {
    const bytes = await buildBulkRegistrationTemplate(event());
    const book = XLSX.read(bytes, { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Registrations!, { header: 1 });
    expect(rows[0]).toEqual(bulkTemplateHeaders(seminars));
    expect(rows[1]?.[0]).toBe("Mandatory");
    expect(rows[1]?.[5]).toBe("Optional");
    expect(columns.map((column) => column.header)).toEqual([
      "Do What You Love",
      "Engineering Next",
      "Design & Architecture",
      "Management Reimagined",
      "Liberal Arts",
      "Commerce & Finance",
      "Study Abroad",
      "Medicine & Health Sciences",
      "Building a Career in Law",
      "Entrepreneurship & Leadership",
      "Serving the Nation in Uniform",
      "Engineering in the Age of AI",
      "Beyond the Usual",
      "The Art & Science of Acing Board Exams",
    ]);
    expect(columns.map((column) => column.id)).toEqual(seminars.map((seminar) => seminar.id));
    const instructions = XLSX.utils.sheet_to_csv(book.Sheets.Instructions!);
    expect(instructions).toContain("Mandatory fields");
    expect(instructions).toContain("Optional fields");
    expect(instructions).toContain("sem-2026-01");
    expect(instructions).toContain("sem-2026-14");
    const zip = await JSZip.loadAsync(bytes);
    const xml = (
      await Promise.all(
        Object.keys(zip.files)
          .filter((name) => name.endsWith(".xml"))
          .map(async (name) => zip.file(name)?.async("string") ?? "")
      )
    ).join("\n");
    expect(xml).toContain("dataValidations");
    expect(xml).toContain("numFmt");
    const registrations = await zip.file("xl/worksheets/sheet1.xml")?.async("string");
    expect(registrations).toBeTruthy();
    const validationAt = registrations?.indexOf("<dataValidations") ?? -1;
    const marginsAt = registrations?.indexOf("<pageMargins") ?? -1;
    expect(validationAt).toBeGreaterThan(0);
    expect(marginsAt).toBeGreaterThan(validationAt);
  });

  it("accepts one, two and three seminars, including overlaps and case", async () => {
    const result = await decisions([
      student({ [columns[1]!.header]: "YES" }),
      student({
        Mobile: "9876543211",
        [columns[2]!.header]: "yes",
        [columns[3]!.header]: "Yes",
      }),
      student({
        Mobile: "9876543212",
        [columns[0]!.header]: "No",
        [columns[4]!.header]: "yes",
        [columns[5]!.header]: "YES",
        [columns[6]!.header]: "Yes",
      }),
    ]);
    expect(result.preview.counts.validRows).toBe(3);
    expect(result.decisions[0]?.data?.seminarIds).toEqual([columns[0]!.id, columns[1]!.id]);
    expect(result.decisions[1]?.data?.seminarIds).toEqual([
      columns[0]!.id,
      columns[2]!.id,
      columns[3]!.id,
    ]);
    expect(result.decisions[2]?.data?.seminarIds).toEqual([
      columns[4]!.id,
      columns[5]!.id,
      columns[6]!.id,
    ]);
  });

  it("maps each canonical seminar when it is the only selection", async () => {
    const rows = columns.map((column, index) =>
      student({
        Mobile: `98765000${String(index).padStart(2, "0")}`,
        [columns[0]!.header]: "No",
        [column.header]: "Yes",
      })
    );
    const result = await decisions(rows);
    expect(result.preview.counts.validRows).toBe(14);
    result.decisions.forEach((decision, index) => {
      expect(decision.data?.seminarIds).toEqual([columns[index]!.id]);
      expect(decision.data?.seminarInterests).toEqual([columns[index]!.title]);
    });
  });

  it("rejects missing, excessive and invalid seminar selections", async () => {
    const result = await decisions([
      student({ [columns[0]!.header]: "No" }),
      student({ Mobile: "9876543211", [columns[0]!.header]: "" }),
      student({
        Mobile: "9876543212",
        [columns[1]!.header]: "Yes",
        [columns[2]!.header]: "Yes",
        [columns[3]!.header]: "Yes",
      }),
      student({ Mobile: "9876543213", [columns[0]!.header]: "Maybe" }),
    ]);
    expect(result.decisions[0]?.reasons).toContain(BULK_MSG.noSeminar);
    expect(result.decisions[1]?.reasons).toContain(BULK_MSG.noSeminar);
    expect(result.decisions[2]?.reasons).toContain(BULK_MSG.tooManySeminars);
    expect(result.decisions[3]?.reasons).toContain(BULK_MSG.invalidSeminar);
    expect(result.preview.counts.missingSeminars).toBe(2);
    expect(result.preview.counts.tooManySeminars).toBe(1);
    expect(result.preview.counts.invalidSeminarValues).toBe(1);
    expect(result.preview.counts.validRows).toBe(0);
  });

  it("allows blank optional fields and rejects invalid supplied values", async () => {
    const result = await decisions([
      student(),
      student({ Mobile: "9876543211" }),
      student({ Mobile: "9876543212", Email: "not-an-email" }),
      student({ Mobile: "9876543213", Email: "Anita@Example.com" }),
      student({ Mobile: "9876543214", Email: "anita@example.com" }),
      student({ Mobile: "9876543215", Gender: "Robot", Board: "GCSE" }),
    ]);
    expect(result.decisions[0]?.data?.email).toBe("");
    expect(result.decisions[0]?.data?.gender).toBeUndefined();
    expect(result.decisions[0]?.emailNormalized).toBeNull();
    expect(result.decisions[1]?.reasons).not.toContain(BULK_MSG.inFileEmail);
    expect(result.decisions[2]?.reasons).toContain(BULK_MSG.emailInvalid);
    expect(result.decisions[3]?.codes).toContain("IN_FILE_EMAIL");
    expect(result.decisions[4]?.codes).toContain("IN_FILE_EMAIL");
    expect(result.decisions[5]?.reasons).toEqual(
      expect.arrayContaining([BULK_MSG.genderInvalid, BULK_MSG.boardInvalid])
    );
  });

  it("normalises mobiles and rejects every in-file or existing duplicate", async () => {
    expect(readBulkMobileCell("98765 43210").ok && readBulkMobileCell("98765 43210")).toMatchObject({
      mobile: "9876543210",
    });
    expect(readBulkMobileCell("+91-98765-43210")).toMatchObject({ ok: true, mobile: "9876543210" });
    expect(readBulkMobileCell("919876543210")).toMatchObject({ ok: true, mobile: "9876543210" });
    expect(readBulkMobileCell("09876543210")).toMatchObject({ ok: true, mobile: "9876543210" });
    expect(readBulkMobileCell(9876543210)).toMatchObject({ ok: true, mobile: "9876543210" });
    expect(readBulkMobileCell("9.87654321e9")).toMatchObject({ ok: true, mobile: "9876543210" });
    expect(readBulkMobileCell("9876543210.4").ok).toBe(false);
    expect(readBulkMobileCell("12345").ok).toBe(false);

    const result = await decisions(
      [
        student({ Mobile: "+91 98765-43210" }),
        student({ Mobile: "09876543210" }),
        student({ Mobile: "9123456780", Email: "used@example.com" }),
      ],
      { phones: ["9876543210"], emails: ["used@example.com"] }
    );
    expect(result.decisions[0]?.codes).toContain("IN_FILE_MOBILE");
    expect(result.decisions[0]?.codes).toContain("EXISTING_MOBILE");
    expect(result.decisions[1]?.codes).toContain("IN_FILE_MOBILE");
    expect(result.decisions[2]?.codes).toContain("EXISTING_EMAIL");
    expect(result.preview.counts.validRows).toBe(0);
  });

  it("applies batch defaults only to empty cells", async () => {
    const result = await decisions(
      [student({ "School/College": "", Class: "" }), student({ Mobile: "9876543211" })],
      {
        defaults: {
          college: "Delhi Public School",
          classLabel: "class 10",
          leadSource: "Social Media",
        },
      }
    );
    expect(result.decisions[0]?.data?.college).toBe("Delhi Public School");
    expect(result.decisions[0]?.data?.classLabel).toBe("Class 10");
    expect(result.decisions[1]?.data?.college).toBe("National Public School");
    expect(normalizeBulkDefaults({ leadSource: "Social Media", leadSubSource: "Extra" }).ok).toBe(false);
  });

  it("rejects unknown columns, duplicate columns, formulas and too many rows", async () => {
    const unknown = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(unknown, XLSX.utils.aoa_to_sheet([["Student Name", "Notes"], ["A", "B"]]), "Registrations");
    const unknownResult = parseBulkWorkbook(Buffer.from(XLSX.write(unknown, { type: "buffer", bookType: "xlsx" })), event());
    expect(unknownResult.ok).toBe(false);

    const duplicate = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      duplicate,
      XLSX.utils.aoa_to_sheet([["Student Name", "Student Name"], ["A", "B"]]),
      "Registrations"
    );
    const duplicateResult = parseBulkWorkbook(
      Buffer.from(XLSX.write(duplicate, { type: "buffer", bookType: "xlsx" })),
      event()
    );
    expect(duplicateResult.ok).toBe(false);
    if (!duplicateResult.ok) expect(duplicateResult.error).toContain("duplicate column");

    const formulaBook = XLSX.read(await workbook([student()]), { type: "buffer" });
    formulaBook.Sheets.Registrations!.A3 = { t: "s", v: "Anita", f: "A1" };
    const formulaResult = parseBulkWorkbook(
      Buffer.from(XLSX.write(formulaBook, { type: "buffer", bookType: "xlsx" })),
      event()
    );
    expect(formulaResult.ok).toBe(false);

    const tooMany = await workbook(
      Array.from({ length: BULK_MAX_ROWS + 1 }, (_, index) =>
        student({ Mobile: String(7000000000 + index) })
      )
    );
    const tooManyResult = parseBulkWorkbook(tooMany, event());
    expect(tooManyResult.ok).toBe(false);
  });

  it("parses a 500-row file and protects exported text", async () => {
    const parsed = parseBulkWorkbook(
      await workbook(
        Array.from({ length: 500 }, (_, index) =>
          student({
            "Student Name": `Student ${index}`,
            Mobile: String(8000000000 + index),
          })
        )
      ),
      event()
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.rows).toHaveLength(500);
    expect(protectSpreadsheetText("=cmd|'/C calc'!A0")).toMatch(/^'/);
    expect(protectSpreadsheetText("Anita")).toBe("Anita");
  });

  it("keeps website and individual registration requirements unchanged", () => {
    const current = event();
    const missingEmail = validateRegistrationCreate(
      {
        kind: "student",
        eventId: current.id,
        studentName: "Anita Rao",
        phone: "9876543210",
        college: "National Public School",
        classLabel: "Class 10",
        interestedStream: "Science",
        board: "CBSE",
        gender: "Female",
        city: "Bengaluru",
        email: "",
      },
      [current]
    );
    expect(missingEmail.ok).toBe(false);

    const manySeminars = validateRegistrationCreate(
      {
        kind: "student",
        eventId: current.id,
        studentName: "Anita Rao",
        email: "anita@example.com",
        phone: "9876543210",
        college: "National Public School",
        classLabel: "Class 10",
        interestedStream: "Science",
        board: "CBSE",
        gender: "Female",
        city: "Bengaluru",
        seminarInterests: current.seminars.slice(0, 4).map((seminar) => seminar.title),
      },
      [current]
    );
    expect(manySeminars.ok).toBe(true);

    const source = readFileSync("lib/server/bulk-registration-service.ts", "utf8");
    expect(source).not.toContain("schedulePostRegistrationGrowthTriggers");
    expect(source).not.toContain("whatsapp");
  });

  it("reports persisted import progress and keeps each continuation short", () => {
    expect(BULK_BATCH_SIZE).toBeLessThanOrEqual(8);
    expect(BULK_REQUEST_BUDGET_MS).toBeLessThanOrEqual(15_000);
    const progress = bulkImportProgressView({
      id: "bimp-1",
      status: "IMPORTING",
      totalRows: 501,
      successCount: 60,
      rejectedCount: 110,
      pendingCount: 331,
      lastError: null,
      validRows: 391,
    });
    expect(progress).toMatchObject({
      validRows: 391,
      failedCount: 0,
      pendingCount: 331,
      percent: 15.3,
    });
    expect(progress.successCount + progress.pendingCount + progress.failedCount).toBe(391);

    const legacy = bulkImportProgressView({
      id: "bimp-legacy",
      status: "IMPORTING",
      totalRows: 501,
      successCount: 60,
      rejectedCount: 110,
      pendingCount: 331,
      lastError: null,
    });
    expect(legacy.validRows).toBe(391);
    expect(legacy.failedCount).toBe(0);

    const dialog = readFileSync("features/registrations/bulk-registration-dialog.tsx", "utf8");
    expect(dialog).toContain("Import interrupted. Your completed registrations have been saved. Attempting to resume.");
    expect(dialog).toContain("Resume to continue importing the remaining students.");
    expect(dialog).toContain("Importing students...");
    expect(dialog).toContain("Resume Import");
    expect(dialog).toContain('message === "interrupted"');
  });
});
