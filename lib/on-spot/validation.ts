import { istCalendarDate } from "@/lib/registration-attendance";
import {
  isValidEmail,
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
  canonicalizeClassLabel,
  type CreateStudentRegistrationInput,
} from "@/lib/registration-validation";
import {
  INDIAN_MOBILE_ERROR,
  requireIndianMobile,
  normalizeIndianMobileInput,
} from "@/lib/indian-mobile";

export const ON_SPOT_LEAD_SOURCE = "On-Spot Registration";
export const ON_SPOT_MAX_SEMINARS = 3;
export const ON_SPOT_DATE_UNAVAILABLE =
  "On-Spot Registration is not currently available for the selected date.";

export type OnSpotSeminar = {
  id: string;
  eventId: string;
  title: string;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  hall: number | null;
};

const OPERATION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isOnSpotOperationId(value: string): boolean {
  return OPERATION_ID.test(value.trim());
}

export function onSpotEventDates(seminars: readonly { date: string | null }[]): string[] {
  return [...new Set(seminars.map((seminar) => seminar.date).filter((date): date is string => Boolean(date)))].sort();
}

export function seminarsForOnSpotDate(
  seminars: readonly OnSpotSeminar[],
  eventId: string,
  date: string
): OnSpotSeminar[] {
  return seminars
    .filter((seminar) => seminar.eventId === eventId && seminar.date === date)
    .sort((left, right) => {
      const time = (left.startTime ?? "").localeCompare(right.startTime ?? "");
      if (time !== 0) return time;
      return left.title.localeCompare(right.title);
    });
}

export function validateOnSpotStudent(input: {
  eventId: string;
  studentName: string;
  email?: string;
  phone: string;
  college: string;
  classLabel?: string;
  interestedStream?: string;
  board?: string;
  gender?: string;
  city: string;
  parentPhone?: string;
  seminarIds: string[];
  selectedDate: string;
  seminars: readonly OnSpotSeminar[];
  now: Date;
}):
  | { ok: true; data: CreateStudentRegistrationInput }
  | { ok: false; status: number; error: string; code: string } {
  const eventId = input.eventId.trim();
  if (!eventId) {
    return { ok: false, status: 400, error: "Event is required", code: "event_required" };
  }
  const dates = onSpotEventDates(input.seminars.filter((seminar) => seminar.eventId === eventId));
  const selectedDate = input.selectedDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate) || !dates.includes(selectedDate)) {
    return {
      ok: false,
      status: 400,
      error: "Select a valid event date.",
      code: "invalid_event_date",
    };
  }
  if (istCalendarDate(input.now) !== selectedDate) {
    return {
      ok: false,
      status: 409,
      error: ON_SPOT_DATE_UNAVAILABLE,
      code: "date_unavailable",
    };
  }

  const studentName = input.studentName.trim();
  if (studentName.length < 2) {
    return { ok: false, status: 400, error: "Student name is required", code: "invalid_field" };
  }
  const email = input.email?.trim() ?? "";
  if (email && !isValidEmail(email)) {
    return { ok: false, status: 400, error: "A valid email address is required", code: "invalid_email" };
  }
  const phoneResult = requireIndianMobile(input.phone, "Student mobile number");
  if (!phoneResult.ok) {
    return { ok: false, status: 400, error: phoneResult.error, code: "invalid_phone" };
  }
  const college = input.college.trim();
  if (college.length < 2) {
    return { ok: false, status: 400, error: "School/college is required", code: "invalid_field" };
  }
  const classLabel = canonicalizeClassLabel(input.classLabel);
  if (!REGISTRATION_CLASS_OPTIONS.includes(classLabel as (typeof REGISTRATION_CLASS_OPTIONS)[number])) {
    return { ok: false, status: 400, error: "Class is required", code: "invalid_field" };
  }
  const interestedStream = input.interestedStream?.trim() ?? "";
  if (!REGISTRATION_STREAM_OPTIONS.includes(interestedStream as (typeof REGISTRATION_STREAM_OPTIONS)[number])) {
    return { ok: false, status: 400, error: "Stream is required", code: "invalid_field" };
  }
  const board = input.board?.trim() ?? "";
  if (!REGISTRATION_BOARD_OPTIONS.includes(board as (typeof REGISTRATION_BOARD_OPTIONS)[number])) {
    return { ok: false, status: 400, error: "Board is required", code: "invalid_field" };
  }
  const gender = input.gender;
  if (!gender || !REGISTRATION_GENDER_OPTIONS.includes(gender as (typeof REGISTRATION_GENDER_OPTIONS)[number])) {
    return { ok: false, status: 400, error: "Gender is required", code: "invalid_field" };
  }
  const city = input.city.trim();
  if (city.length < 2) {
    return { ok: false, status: 400, error: "City is required", code: "invalid_field" };
  }
  let parentPhone: string | undefined;
  const parentRaw = input.parentPhone?.trim() ?? "";
  if (parentRaw) {
    const parent = normalizeIndianMobileInput(parentRaw);
    if (!parent) {
      return {
        ok: false,
        status: 400,
        error: `Parent mobile number: ${INDIAN_MOBILE_ERROR}`,
        code: "invalid_phone",
      };
    }
    parentPhone = parent;
  }

  const seminarIds = input.seminarIds.map((id) => id.trim()).filter(Boolean);
  if (seminarIds.length > ON_SPOT_MAX_SEMINARS) {
    return {
      ok: false,
      status: 400,
      error: "Select up to three seminars.",
      code: "too_many_seminars",
    };
  }
  const allowed = new Set(
    seminarsForOnSpotDate(input.seminars, eventId, selectedDate).map((seminar) => seminar.id)
  );
  if (new Set(seminarIds).size !== seminarIds.length || seminarIds.some((id) => !allowed.has(id))) {
    return {
      ok: false,
      status: 400,
      error: "One or more seminars are not scheduled on the selected date.",
      code: "seminar_date",
    };
  }

  return {
    ok: true,
    data: {
      kind: "student",
      eventId,
      studentName,
      email,
      phone: phoneResult.mobile,
      parentPhone,
      college,
      classLabel,
      interestedStream,
      board,
      gender: gender as (typeof REGISTRATION_GENDER_OPTIONS)[number],
      city,
    },
  };
}
