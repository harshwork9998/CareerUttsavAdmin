/** Asia/Kolkata calendar date for one registration check-in. */
export const ATTENDANCE_TIME_ZONE = "Asia/Kolkata";

export const EVENT_ATTENDANCE_DAY_1 = "2026-12-19";
export const EVENT_ATTENDANCE_DAY_2 = "2026-12-20";

export function istCalendarDate(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ATTENDANCE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("Unable to resolve the IST calendar date");
  }
  return `${year}-${month}-${day}`;
}

/** UTC midnight Date for a YYYY-MM-DD value stored in a PostgreSQL DATE column. */
export function attendanceDateForStorage(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error("Attendance date must be YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

export function attendanceDateKey(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatAttendanceDateLabel(isoDate: string): string {
  const stored = attendanceDateForStorage(isoDate);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(stored);
}

export function eventDayAttendance(dates: readonly string[]): {
  day1: boolean;
  day2: boolean;
} {
  return {
    day1: dates.includes(EVENT_ATTENDANCE_DAY_1),
    day2: dates.includes(EVENT_ATTENDANCE_DAY_2),
  };
}
