import { describe, expect, it } from "vitest";

import {
  attendanceDateKey,
  eventDayAttendance,
  istCalendarDate,
} from "@/lib/registration-attendance";

describe("IST registration attendance dates", () => {
  it("changes date at midnight Asia/Kolkata", () => {
    expect(istCalendarDate(new Date("2026-12-18T18:29:59.000Z"))).toBe("2026-12-18");
    expect(istCalendarDate(new Date("2026-12-18T18:30:00.000Z"))).toBe("2026-12-19");
    expect(istCalendarDate(new Date("2026-12-19T18:29:59.000Z"))).toBe("2026-12-19");
    expect(istCalendarDate(new Date("2026-12-19T18:30:00.000Z"))).toBe("2026-12-20");
  });

  it("reads a stored DATE column as its calendar day", () => {
    expect(attendanceDateKey(new Date("2026-12-19T00:00:00.000Z"))).toBe("2026-12-19");
  });

  it("classifies day 1, day 2, both, neither, and dates outside the event", () => {
    expect(eventDayAttendance([])).toEqual({ day1: false, day2: false });
    expect(eventDayAttendance(["2026-12-19"])).toEqual({ day1: true, day2: false });
    expect(eventDayAttendance(["2026-12-20"])).toEqual({ day1: false, day2: true });
    expect(eventDayAttendance(["2026-12-19", "2026-12-20"])).toEqual({
      day1: true,
      day2: true,
    });
    expect(eventDayAttendance(["2026-12-18", "2026-12-21"])).toEqual({
      day1: false,
      day2: false,
    });
  });
});
