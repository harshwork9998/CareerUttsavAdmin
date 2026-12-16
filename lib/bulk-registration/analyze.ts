import type { Event } from "@/types";
import { BULK_MSG, BULK_STUDENT_COLUMNS } from "@/lib/bulk-registration/constants";
import { bulkSeminarColumns } from "@/lib/bulk-registration/columns";
import { applyBulkDefault, type BulkBatchDefaults } from "@/lib/bulk-registration/defaults";
import {
  evaluateBulkStudentRow,
  type BulkFieldCode,
} from "@/lib/bulk-registration/evaluate-row";
import type { ParsedBulkRow } from "@/lib/bulk-registration/parse-workbook";
import type { BulkPreview, BulkPreviewCounts } from "@/lib/bulk-registration/types";
import type { CreateStudentRegistrationInput } from "@/lib/registration-validation";

export type BulkDecisionCode =
  | BulkFieldCode
  | "EXISTING_MOBILE"
  | "EXISTING_EMAIL"
  | "IN_FILE_MOBILE"
  | "IN_FILE_EMAIL";

export type BulkRowDecision = {
  excelRowNumber: number;
  cells: Record<string, string>;
  reasons: string[];
  codes: BulkDecisionCode[];
  data: CreateStudentRegistrationInput | null;
  phoneLast10: string | null;
  emailNormalized: string | null;
};

const NAMED_CODES = new Set<BulkDecisionCode>([
  "EXISTING_MOBILE",
  "EXISTING_EMAIL",
  "IN_FILE_MOBILE",
  "IN_FILE_EMAIL",
  "INVALID_MOBILE",
  "MISSING_MANDATORY",
  "NO_SEMINAR",
  "TOO_MANY_SEMINARS",
  "INVALID_SEMINAR_VALUE",
]);

function countCode(rows: BulkRowDecision[], code: BulkDecisionCode): number {
  return rows.filter((row) => row.codes.includes(code)).length;
}

export function analyzeBulkRows(input: {
  event: Event;
  rows: ParsedBulkRow[];
  defaults: BulkBatchDefaults;
  existingPhones: Set<string>;
  existingEmails: Set<string>;
}): { decisions: BulkRowDecision[]; preview: BulkPreview } {
  const seminars = bulkSeminarColumns(input.event.seminars ?? []);
  const header = (key: (typeof BULK_STUDENT_COLUMNS)[number]["key"]) =>
    BULK_STUDENT_COLUMNS.find((column) => column.key === key)!.header;

  const decisions: BulkRowDecision[] = input.rows.map((row) => {
    const seminarIds: string[] = [];
    const seminarTitles: string[] = [];
    let invalidSeminar = false;
    for (const column of seminars) {
      const raw = (row.cells[column.header] ?? "").trim().toLowerCase();
      if (!raw || raw === "no") continue;
      if (raw === "yes") {
        seminarIds.push(column.id);
        seminarTitles.push(column.title);
        continue;
      }
      invalidSeminar = true;
    }

    const evaluation = evaluateBulkStudentRow(
      {
        eventId: input.event.id,
        studentName: applyBulkDefault(row.cells[header("studentName")] ?? "", ""),
        phone: row.cells[header("mobile")] ?? "",
        college: applyBulkDefault(row.cells[header("college")] ?? "", input.defaults.college),
        classLabel: applyBulkDefault(
          row.cells[header("classLabel")] ?? "",
          input.defaults.classLabel
        ),
        interestedStream: applyBulkDefault(
          row.cells[header("interestedStream")] ?? "",
          input.defaults.interestedStream
        ),
        email: row.cells[header("email")] ?? "",
        gender: applyBulkDefault(row.cells[header("gender")] ?? "", input.defaults.gender),
        board: applyBulkDefault(row.cells[header("board")] ?? "", input.defaults.board),
        city: applyBulkDefault(row.cells[header("city")] ?? "", input.defaults.city),
        seminarInterests: invalidSeminar ? [] : seminarTitles,
        seminarIds: invalidSeminar ? [] : seminarIds,
      },
      input.event,
      { skipSeminarRules: invalidSeminar }
    );

    const reasons = [...evaluation.errors];
    const codes: BulkDecisionCode[] = [...evaluation.codes];
    if (invalidSeminar) {
      reasons.unshift(BULK_MSG.invalidSeminar);
      codes.unshift("INVALID_SEMINAR_VALUE");
    }

    return {
      excelRowNumber: row.excelRowNumber,
      cells: row.cells,
      reasons,
      codes,
      data: evaluation.data,
      phoneLast10: evaluation.phoneLast10,
      emailNormalized: evaluation.emailNormalized,
    };
  });

  markDuplicates(decisions, input.existingPhones, input.existingEmails);

  const rejected = decisions.filter((row) => row.reasons.length > 0);
  const valid = decisions.filter((row) => row.reasons.length === 0);
  const counts: BulkPreviewCounts = {
    totalRows: decisions.length,
    validRows: valid.length,
    rejectedRows: rejected.length,
    existingMobileDuplicates: countCode(decisions, "EXISTING_MOBILE"),
    existingEmailDuplicates: countCode(decisions, "EXISTING_EMAIL"),
    inFileMobileDuplicates: countCode(decisions, "IN_FILE_MOBILE"),
    inFileEmailDuplicates: countCode(decisions, "IN_FILE_EMAIL"),
    invalidMobiles: countCode(decisions, "INVALID_MOBILE"),
    missingMandatory: countCode(decisions, "MISSING_MANDATORY"),
    missingSeminars: countCode(decisions, "NO_SEMINAR"),
    tooManySeminars: countCode(decisions, "TOO_MANY_SEMINARS"),
    invalidSeminarValues: countCode(decisions, "INVALID_SEMINAR_VALUE"),
    otherFailures: decisions.filter((row) =>
      row.codes.some((code) => !NAMED_CODES.has(code))
    ).length,
  };

  return {
    decisions,
    preview: {
      counts,
      rejected: rejected.map((row) => ({
        excelRowNumber: row.excelRowNumber,
        reasons: row.reasons,
        cells: row.cells,
      })),
      validSample: valid.slice(0, 20).map((row) => ({
        excelRowNumber: row.excelRowNumber,
        studentName: row.data?.studentName ?? "",
        mobile: row.data?.phone ?? "",
      })),
    },
  };
}

function markDuplicates(
  decisions: BulkRowDecision[],
  existingPhones: Set<string>,
  existingEmails: Set<string>
): void {
  const phones = new Map<string, BulkRowDecision[]>();
  const emails = new Map<string, BulkRowDecision[]>();
  for (const row of decisions) {
    if (row.phoneLast10) {
      const group = phones.get(row.phoneLast10) ?? [];
      group.push(row);
      phones.set(row.phoneLast10, group);
    }
    if (row.emailNormalized) {
      const group = emails.get(row.emailNormalized) ?? [];
      group.push(row);
      emails.set(row.emailNormalized, group);
    }
  }

  for (const group of phones.values()) {
    if (group.length < 2) continue;
    for (const row of group) addReason(row, "IN_FILE_MOBILE", BULK_MSG.inFileMobile);
  }
  for (const group of emails.values()) {
    if (group.length < 2) continue;
    for (const row of group) addReason(row, "IN_FILE_EMAIL", BULK_MSG.inFileEmail);
  }
  for (const row of decisions) {
    if (row.phoneLast10 && existingPhones.has(row.phoneLast10)) {
      addReason(row, "EXISTING_MOBILE", BULK_MSG.existingMobile);
    }
    if (row.emailNormalized && existingEmails.has(row.emailNormalized)) {
      addReason(row, "EXISTING_EMAIL", BULK_MSG.existingEmail);
    }
    if (row.reasons.length > 0) row.data = null;
  }
}

function addReason(row: BulkRowDecision, code: BulkDecisionCode, message: string): void {
  if (row.codes.includes(code)) return;
  row.codes.push(code);
  row.reasons.push(message);
}
