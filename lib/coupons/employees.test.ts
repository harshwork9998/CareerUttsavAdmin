import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import {
  employeeImportTemplateBuffer,
  parseEmployeeSpreadsheet,
  validateEmployeeInput,
} from "@/lib/coupons/employees";

function sheetBuffer(rows: (string | number)[][], bookType: "xlsx" | "csv"): Buffer {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, "Employees");
  return XLSX.write(workbook, { type: "buffer", bookType }) as Buffer;
}

const header = ["Name", "Designation", "Institution", "Mobile Number"];

describe("employee coupon records", () => {
  it("requires an institution and normalizes Indian mobile formats", () => {
    expect(
      validateEmployeeInput({
        name: "Meera",
        designation: "Officer",
        institution: "",
        mobileNumber: "9876543210",
      }).ok
    ).toBe(false);
    const formatted = validateEmployeeInput({
      name: "Meera",
      designation: "Officer",
      institution: "North College",
      mobileNumber: "+91-98765-43210",
    });
    const local = validateEmployeeInput({
      name: "Meera",
      designation: "Officer",
      institution: "North College",
      mobileNumber: "09876543210",
    });
    expect(formatted.ok && formatted.value.mobileLast10).toBe("9876543210");
    expect(local.ok && local.value.mobileLast10).toBe("9876543210");
  });

  it("accepts a valid Excel row and reports an invalid row", () => {
    const parsed = parseEmployeeSpreadsheet(
      sheetBuffer(
        [header, ["Meera", "Officer", "North College", "9876543210"], ["", "Officer", "North College", "9123456780"]],
        "xlsx"
      )
    );
    expect(parsed.accepted.map((row) => row.value.name)).toEqual(["Meera"]);
    expect(parsed.rejected).toEqual([{ row: 3, reason: "Name is required" }]);
  });

  it("accepts CSV and rejects a duplicate mobile without keeping either copy", () => {
    const csv = sheetBuffer(
      [
        header,
        ["Meera", "Officer", "North College", "+91 9876543210"],
        ["Asha", "Dean", "South College", "9876543210"],
      ],
      "csv"
    );
    const parsed = parseEmployeeSpreadsheet(csv);
    expect(parsed.accepted).toEqual([]);
    expect(parsed.rejected.map((row) => row.row).sort()).toEqual([2, 3]);
    expect(parsed.rejected.every((row) => row.reason.includes("not changed"))).toBe(true);
  });

  it("builds an Excel template with the four required columns", () => {
    const parsed = parseEmployeeSpreadsheet(employeeImportTemplateBuffer());
    expect(parsed.rejected[0]?.reason).toMatch(/no employee rows/i);
  });
});
