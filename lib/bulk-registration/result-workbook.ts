import * as XLSX from "xlsx";

import { BULK_STUDENT_COLUMNS } from "@/lib/bulk-registration/constants";

export function protectSpreadsheetText(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function buildBulkTableWorkbook(
  headers: string[],
  rows: Array<Array<unknown>>
): Buffer {
  const safeRows = rows.map((row) => row.map((cell) => protectSpreadsheetText(cell)));
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...safeRows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Results");
  return Buffer.from(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
}

export function rejectedDownloadHeaders(seminarHeaders: string[]): string[] {
  return [
    "Excel Row",
    "Rejection Reasons",
    ...BULK_STUDENT_COLUMNS.map((column) => column.header),
    ...seminarHeaders,
  ];
}
