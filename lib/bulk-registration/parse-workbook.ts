import * as XLSX from "xlsx";

import type { Event } from "@/types";
import {
  BULK_MAX_BYTES,
  BULK_MAX_ROWS,
  BULK_REGISTRATIONS_SHEET,
  BULK_SEMINAR_MAP_SHEET,
  BULK_STUDENT_COLUMNS,
} from "@/lib/bulk-registration/constants";
import { bulkSeminarColumns, bulkTemplateHeaders } from "@/lib/bulk-registration/columns";

export type ParsedBulkRow = {
  excelRowNumber: number;
  cells: Record<string, string>;
};

export function assertBulkUpload(fileName: string, bytes: Buffer): string | null {
  if (!fileName.toLowerCase().endsWith(".xlsx")) {
    return "Upload an .xlsx file.";
  }
  if (bytes.length > BULK_MAX_BYTES) {
    return "The file is larger than 8 MB.";
  }
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return "The file is not a valid Excel workbook.";
  }
  return null;
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") {
    if (Number.isSafeInteger(value)) return String(value);
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function sheetHasFormula(sheet: XLSX.WorkSheet): boolean {
  for (const key of Object.keys(sheet)) {
    if (key.startsWith("!")) continue;
    const cell = sheet[key] as { f?: string } | undefined;
    if (cell?.f) return true;
  }
  return false;
}

function headerList(sheet: XLSX.WorkSheet): string[] {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const headers: string[] = [];
  for (let column = range.s.c; column <= range.e.c; column += 1) {
    const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c: column })] as
      | { v?: unknown }
      | undefined;
    headers.push(cellText(cell?.v));
  }
  while (headers.length > 0 && headers[headers.length - 1] === "") {
    headers.pop();
  }
  return headers;
}

function readMap(sheet: XLSX.WorkSheet | undefined): Array<{ header: string; id: string }> | null {
  if (!sheet) return null;
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
  });
  const mapped: Array<{ header: string; id: string }> = [];
  for (const row of rows.slice(1)) {
    const header = cellText(row?.[0]);
    const id = cellText(row?.[1]);
    if (!header && !id) continue;
    mapped.push({ header, id });
  }
  return mapped;
}

export function parseBulkWorkbook(
  bytes: Buffer,
  event: Event
): { ok: true; rows: ParsedBulkRow[] } | { ok: false; error: string } {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, {
      type: "buffer",
      cellFormula: true,
      cellDates: true,
      raw: true,
    });
  } catch {
    return { ok: false, error: "The workbook could not be read." };
  }

  const sheet = workbook.Sheets[BULK_REGISTRATIONS_SHEET];
  if (!sheet) {
    return { ok: false, error: "The workbook is missing the Registrations sheet." };
  }
  if (sheetHasFormula(sheet) || sheetHasFormula(workbook.Sheets[BULK_SEMINAR_MAP_SHEET] ?? {})) {
    return { ok: false, error: "Spreadsheet formulas are not allowed." };
  }

  const seminars = bulkSeminarColumns(event.seminars ?? []);
  const expected = bulkTemplateHeaders(event.seminars ?? []);
  const headers = headerList(sheet);
  const duplicate = headers.find((header, index) => header && headers.indexOf(header) !== index);
  if (duplicate) {
    return { ok: false, error: `The workbook has a duplicate column: ${duplicate}.` };
  }
  if (headers.some((header) => !header)) {
    return { ok: false, error: "The workbook has a blank column header." };
  }
  const unknown = headers.find((header) => !expected.includes(header));
  if (unknown) {
    return { ok: false, error: `The workbook has an unknown column: ${unknown}.` };
  }
  const missing = expected.find((header) => !headers.includes(header));
  if (missing) {
    return { ok: false, error: `The workbook is missing the column: ${missing}.` };
  }
  if (headers.join("\n") !== expected.join("\n")) {
    return { ok: false, error: "The workbook columns are not in the template order." };
  }

  const mapRows = readMap(workbook.Sheets[BULK_SEMINAR_MAP_SHEET]);
  if (!mapRows) {
    return {
      ok: false,
      error: "This workbook is missing the SeminarMap sheet. Download a new template.",
    };
  }
  if (mapRows.length !== seminars.length) {
    return { ok: false, error: "This template does not match the selected event." };
  }
  for (let index = 0; index < seminars.length; index += 1) {
    const column = seminars[index]!;
    const mapped = mapRows[index]!;
    if (mapped.header !== column.header || mapped.id !== column.id) {
      return { ok: false, error: "This template does not match the selected event." };
    }
  }

  const ref = sheet["!ref"];
  if (!ref) {
    return { ok: false, error: "The workbook has no student rows." };
  }
  const range = XLSX.utils.decode_range(ref);
  const rows: ParsedBulkRow[] = [];
  for (let rowIndex = range.s.r + 1; rowIndex <= range.e.r; rowIndex += 1) {
    const cells: Record<string, string> = {};
    headers.forEach((header, columnIndex) => {
      const cell = sheet[XLSX.utils.encode_cell({ r: rowIndex, c: range.s.c + columnIndex })] as
        | { v?: unknown }
        | undefined;
      cells[header] = cellText(cell?.v);
    });
    const excelRowNumber = rowIndex + 1;
    if (
      excelRowNumber === 2 &&
      cells["Student Name"] === "Mandatory" &&
      cells["Email"] === "Optional"
    ) {
      continue;
    }
    const hasValue = BULK_STUDENT_COLUMNS.some((column) => cells[column.header]) ||
      seminars.some((column) => cells[column.header]);
    if (!hasValue) continue;
    rows.push({ excelRowNumber, cells });
    if (rows.length > BULK_MAX_ROWS) {
      return {
        ok: false,
        error: `This workbook has more than ${BULK_MAX_ROWS} student rows.`,
      };
    }
  }

  if (rows.length === 0) {
    return { ok: false, error: "The workbook has no student rows." };
  }
  return { ok: true, rows };
}
