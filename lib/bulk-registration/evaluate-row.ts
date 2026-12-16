import { normalizeRegistrationEmail } from "@/lib/registration-duplicates";
import {
  canonicalizeClassLabel,
  isValidEmail,
  MAX_SEMINAR_INTERESTS,
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
  validateSeminarIdsAgainstInterests,
  type CreateStudentRegistrationInput,
} from "@/lib/registration-validation";
import type { Event } from "@/types";
import { BULK_MSG } from "@/lib/bulk-registration/constants";
import { readBulkMobileCell } from "@/lib/bulk-registration/mobile-cell";

export type BulkFieldCode =
  | "MISSING_MANDATORY"
  | "INVALID_MOBILE"
  | "INVALID_EMAIL"
  | "INVALID_FIELD"
  | "NO_SEMINAR"
  | "TOO_MANY_SEMINARS"
  | "INVALID_SEMINAR_VALUE";

export type BulkStudentDraft = {
  eventId: string;
  studentName: string;
  email: string;
  phone: string;
  college: string;
  classLabel: string;
  interestedStream: string;
  board: string;
  gender: string;
  city: string;
  seminarInterests: string[];
  seminarIds: string[];
};

export type BulkRowEvaluation = {
  errors: string[];
  codes: BulkFieldCode[];
  data: CreateStudentRegistrationInput | null;
  phoneLast10: string | null;
  emailNormalized: string | null;
};

function matchOption<T extends string>(value: string, options: readonly T[]): T | null {
  const found = options.find((option) => option.toLowerCase() === value.trim().toLowerCase());
  return found ?? null;
}

export function evaluateBulkStudentRow(
  draft: BulkStudentDraft,
  event: Event,
  options?: { skipSeminarRules?: boolean }
): BulkRowEvaluation {
  const errors: string[] = [];
  const codes: BulkFieldCode[] = [];

  const studentName = draft.studentName.trim();
  if (studentName.length < 2) {
    errors.push(BULK_MSG.nameRequired);
    codes.push("MISSING_MANDATORY");
  }

  let phone = "";
  let phoneLast10: string | null = null;
  const mobile = readBulkMobileCell(draft.phone);
  if (!mobile.ok) {
    errors.push(mobile.message);
    codes.push(mobile.message === BULK_MSG.mobileRequired ? "MISSING_MANDATORY" : "INVALID_MOBILE");
  } else {
    phone = mobile.mobile;
    phoneLast10 = mobile.mobile;
  }

  const college = draft.college.trim();
  if (college.length < 2) {
    errors.push(BULK_MSG.collegeRequired);
    codes.push("MISSING_MANDATORY");
  }

  const classLabel = matchOption(
    canonicalizeClassLabel(draft.classLabel),
    REGISTRATION_CLASS_OPTIONS
  );
  if (!draft.classLabel.trim()) {
    errors.push(BULK_MSG.classRequired);
    codes.push("MISSING_MANDATORY");
  } else if (!classLabel) {
    errors.push(BULK_MSG.classInvalid);
    codes.push("INVALID_FIELD");
  }

  const interestedStream = matchOption(draft.interestedStream, REGISTRATION_STREAM_OPTIONS);
  if (!draft.interestedStream.trim()) {
    errors.push(BULK_MSG.streamRequired);
    codes.push("MISSING_MANDATORY");
  } else if (!interestedStream) {
    errors.push(BULK_MSG.streamInvalid);
    codes.push("INVALID_FIELD");
  }

  const email = draft.email.trim();
  let emailNormalized: string | null = null;
  if (email) {
    if (!isValidEmail(email)) {
      errors.push(BULK_MSG.emailInvalid);
      codes.push("INVALID_EMAIL");
    } else {
      emailNormalized = normalizeRegistrationEmail(email);
    }
  }

  let gender: CreateStudentRegistrationInput["gender"];
  if (draft.gender.trim()) {
    const canonical = matchOption(draft.gender, REGISTRATION_GENDER_OPTIONS);
    if (!canonical) {
      errors.push(BULK_MSG.genderInvalid);
      codes.push("INVALID_FIELD");
    } else {
      gender = canonical;
    }
  }

  const boardInput = draft.board.trim();
  let board = "";
  if (boardInput) {
    const canonical = matchOption(boardInput, REGISTRATION_BOARD_OPTIONS);
    if (!canonical) {
      errors.push(BULK_MSG.boardInvalid);
      codes.push("INVALID_FIELD");
    } else {
      board = canonical;
    }
  }

  const cityInput = draft.city.trim();
  let city = "";
  if (cityInput) {
    if (cityInput.length < 2) {
      errors.push(BULK_MSG.cityInvalid);
      codes.push("INVALID_FIELD");
    } else {
      city = cityInput;
    }
  }

  const seminarIds = draft.seminarIds.map((id) => id.trim()).filter(Boolean);
  const seminarInterests = draft.seminarInterests.map((title) => title.trim()).filter(Boolean);
  if (!options?.skipSeminarRules) {
    if (seminarIds.length === 0) {
      errors.push(BULK_MSG.noSeminar);
      codes.push("NO_SEMINAR");
    } else if (seminarIds.length > MAX_SEMINAR_INTERESTS) {
      errors.push(BULK_MSG.tooManySeminars);
      codes.push("TOO_MANY_SEMINARS");
    } else {
      const seminarCheck = validateSeminarIdsAgainstInterests({
        seminarIds,
        seminarInterests,
        eventSeminars: event.seminars ?? [],
      });
      if (!seminarCheck.ok) {
        errors.push(seminarCheck.error);
        codes.push("INVALID_FIELD");
      }
    }
  }

  if (errors.length > 0 || !classLabel || !interestedStream || !phone) {
    return { errors, codes, data: null, phoneLast10, emailNormalized };
  }

  return {
    errors,
    codes,
    phoneLast10,
    emailNormalized,
    data: {
      kind: "student",
      eventId: event.id,
      studentName,
      email,
      phone,
      college,
      classLabel,
      interestedStream,
      board,
      gender,
      city,
      seminarInterests: seminarInterests.length > 0 ? seminarInterests : undefined,
      seminarIds,
    },
  };
}
