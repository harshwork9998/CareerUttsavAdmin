import { describe, expect, it } from "vitest";

import { validateOnSpotStudent, type OnSpotSeminar } from "@/lib/on-spot/validation";

const day1 = "2026-12-19";
const day2 = "2026-12-20";
const now = new Date("2026-12-19T04:30:00.000Z");

const seminars: OnSpotSeminar[] = [
  { id: "sem-2026-01", eventId: "evt-001", title: "Do What You Love", date: day1, startTime: "10:00", endTime: "11:00", hall: 1 },
  { id: "sem-2026-02", eventId: "evt-001", title: "Engineering Next", date: day1, startTime: "11:00", endTime: "12:00", hall: 2 },
  { id: "sem-2026-03", eventId: "evt-001", title: "Design", date: day1, startTime: "12:00", endTime: "13:00", hall: 3 },
  { id: "sem-2026-04", eventId: "evt-001", title: "Management", date: day1, startTime: "13:00", endTime: "14:00", hall: 4 },
  { id: "sem-2026-08", eventId: "evt-001", title: "Medicine", date: day2, startTime: "10:00", endTime: "11:00", hall: 1 },
  { id: "sem-other", eventId: "evt-other", title: "Other event", date: day1, startTime: "10:00", endTime: "11:00", hall: 1 },
];

function input(overrides: Partial<Parameters<typeof validateOnSpotStudent>[0]> = {}) {
  return {
    eventId: "evt-001",
    studentName: "Meera Iyer",
    phone: "+91 98765-43210",
    college: "River College",
    classLabel: "Class 10",
    interestedStream: "Science",
    board: "CBSE",
    gender: "Female",
    city: "Bengaluru",
    seminarIds: [] as string[],
    selectedDate: day1,
    seminars,
    now,
    ...overrides,
  };
}

describe("on-spot validation", () => {
  it("accepts a registration without an email and normalizes the mobile number", () => {
    const result = validateOnSpotStudent(input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.email).toBe("");
    expect(result.data.phone).toBe("9876543210");
  });

  it("rejects an invalid optional email and accepts a valid one", () => {
    expect(validateOnSpotStudent(input({ email: "not-an-email" })).ok).toBe(false);
    const valid = validateOnSpotStudent(input({ email: "meera@example.com" }));
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.data.email).toBe("meera@example.com");
  });

  it("requires the standard student fields", () => {
    expect(validateOnSpotStudent(input({ studentName: "A" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ college: "" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ classLabel: "" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ interestedStream: "" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ board: "" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ gender: "" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ city: "B" })).ok).toBe(false);
    expect(validateOnSpotStudent(input({ phone: "12345" })).ok).toBe(false);
  });

  it("allows up to three seminars on the selected date and rejects the fourth, another date, or another event", () => {
    const three = validateOnSpotStudent(
      input({ seminarIds: ["sem-2026-01", "sem-2026-02", "sem-2026-03"] })
    );
    expect(three.ok).toBe(true);
    const four = validateOnSpotStudent(
      input({ seminarIds: ["sem-2026-01", "sem-2026-02", "sem-2026-03", "sem-2026-04"] })
    );
    expect(four.ok).toBe(false);
    if (!four.ok) expect(four.code).toBe("too_many_seminars");
    const otherDate = validateOnSpotStudent(input({ seminarIds: ["sem-2026-08"] }));
    expect(otherDate.ok).toBe(false);
    if (!otherDate.ok) expect(otherDate.code).toBe("seminar_date");
    const otherEvent = validateOnSpotStudent(input({ seminarIds: ["sem-other"] }));
    expect(otherEvent.ok).toBe(false);
    const unknown = validateOnSpotStudent(input({ seminarIds: ["missing"] }));
    expect(unknown.ok).toBe(false);
  });

  it("refuses future and past attendance dates", () => {
    const future = validateOnSpotStudent(input({ selectedDate: day2 }));
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.code).toBe("date_unavailable");
    const past = validateOnSpotStudent({
      ...input({ selectedDate: day1 }),
      now: new Date("2026-12-20T04:30:00.000Z"),
    });
    expect(past.ok).toBe(false);
    const outside = validateOnSpotStudent(input({ selectedDate: "2026-12-18" }));
    expect(outside.ok).toBe(false);
    if (!outside.ok) expect(outside.code).toBe("invalid_event_date");
  });
});
