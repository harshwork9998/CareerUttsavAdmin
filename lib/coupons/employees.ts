import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import * as XLSX from "xlsx";

export type EmployeeInput = {
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
};

export type ValidEmployee = {
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
};

export type ImportRejection = {
  row: number;
  reason: string;
};

const HEADER_ALIASES: Record<string, keyof EmployeeInput> = {
  name: "name",
  designation: "designation",
  institution: "institution",
  mobilenumber: "mobileNumber",
  mobile: "mobileNumber",
  phone: "mobileNumber",
};

export function validateEmployeeInput(
  input: Partial<EmployeeInput>
): { ok: true; value: ValidEmployee } | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  const designation = input.designation?.trim() ?? "";
  const institution = input.institution?.trim() ?? "";
  const mobileNumber = input.mobileNumber?.trim() ?? "";
  if (!name) return { ok: false, error: "Name is required" };
  if (!designation) return { ok: false, error: "Designation is required" };
  if (!institution) return { ok: false, error: "Institution is required" };
  const mobileLast10 = normalizeIndianMobileInput(mobileNumber);
  if (!mobileLast10) {
    return { ok: false, error: "Mobile number must be a valid Indian mobile" };
  }
  return {
    ok: true,
    value: { name, designation, institution, mobileNumber: mobileLast10, mobileLast10 },
  };
}

function headerKey(value: unknown): keyof EmployeeInput | null {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return HEADER_ALIASES[normalized] ?? null;
}

export function parseEmployeeSpreadsheet(buffer: Buffer): {
  accepted: { row: number; value: ValidEmployee }[];
  rejected: ImportRejection[];
} {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { accepted: [], rejected: [{ row: 1, reason: "The file has no sheet" }] };
  }
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  if (matrix.length === 0) {
    return { accepted: [], rejected: [{ row: 1, reason: "The file is empty" }] };
  }

  const header = matrix[0] ?? [];
  const columns = new Map<keyof EmployeeInput, number>();
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    if (key && !columns.has(key)) columns.set(key, index);
  });
  const missing = (["name", "designation", "institution", "mobileNumber"] as const).filter(
    (key) => !columns.has(key)
  );
  if (missing.length > 0) {
    return {
      accepted: [],
      rejected: [
        {
          row: 1,
          reason: `Missing columns: ${missing.join(", ")}. Use Name, Designation, Institution, and Mobile Number.`,
        },
      ],
    };
  }

  const accepted: { row: number; value: ValidEmployee }[] = [];
  const rejected: ImportRejection[] = [];
  const seen = new Map<string, number>();

  for (let index = 1; index < matrix.length; index += 1) {
    const line = matrix[index] ?? [];
    const blank = line.every((cell) => String(cell ?? "").trim() === "");
    if (blank) continue;
    const rowNumber = index + 1;
    const draft: Partial<EmployeeInput> = {
      name: String(line[columns.get("name")!] ?? ""),
      designation: String(line[columns.get("designation")!] ?? ""),
      institution: String(line[columns.get("institution")!] ?? ""),
      mobileNumber: String(line[columns.get("mobileNumber")!] ?? ""),
    };
    const validated = validateEmployeeInput(draft);
    if (!validated.ok) {
      rejected.push({ row: rowNumber, reason: validated.error });
      continue;
    }
    const previous = seen.get(validated.value.mobileLast10);
    if (previous) {
      rejected.push({
        row: rowNumber,
        reason: `Duplicate mobile number in this file (also on row ${previous}). Existing employee details were not changed.`,
      });
      const earlier = accepted.findIndex((item) => item.row === previous);
      if (earlier >= 0) {
        accepted.splice(earlier, 1);
        rejected.push({
          row: previous,
          reason:
            "Duplicate mobile number in this file. Neither row was saved, and existing employee details were not changed.",
        });
      }
      continue;
    }
    seen.set(validated.value.mobileLast10, rowNumber);
    accepted.push({ row: rowNumber, value: validated.value });
  }

  if (accepted.length === 0 && rejected.length === 0) {
    rejected.push({ row: 1, reason: "The file has no employee rows" });
  }
  return { accepted, rejected };
}

export function employeeImportTemplateBuffer(): Buffer {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Name", "Designation", "Institution", "Mobile Number"],
  ]);
  sheet["!cols"] = [{ wch: 28 }, { wch: 24 }, { wch: 36 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Employees");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function employeeExportBuffer(
  rows: Array<{ name: string; designation: string; institution: string; mobileNumber: string }>
): Buffer {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Name", "Designation", "Institution", "Mobile Number"],
    ...rows.map((row) => [row.name, row.designation, row.institution, row.mobileNumber]),
  ]);
  sheet["!cols"] = [{ wch: 28 }, { wch: 24 }, { wch: 36 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Employees");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
